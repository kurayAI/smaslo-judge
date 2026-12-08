/**
 * スマスロ設定判別 リアルタイム設定推測エンジン（ベイズ推定・対数尤度モデル）
 * - 二項分布モデルの対数尤度 + Log-Sum-Exp正規化によりアンダーフローを防止
 * - 確定/否定系アイテムで該当設定を厳密に 0% にマスクし残存設定で 100% 再正規化
 * - 示唆系カウントは回数に応じた尤度倍率の累乗（対数空間で count * log(w)）を反映
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SmasloEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NUM_SETTINGS = 6;

  /**
   * 事前確率プリセット（設定1〜6の配列、合計1.0）
   */
  const PRIOR_PRESETS = Object.freeze({
    even: {
      id: 'even',
      label: '均等',
      description: '設定1〜6をすべて均等（各16.7%）として推測',
      weights: [1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6]
    },
    normal: {
      id: 'normal',
      label: '通常日',
      description: '通常営業を想定した低設定寄りの事前分布',
      weights: [0.35, 0.30, 0.15, 0.10, 0.06, 0.04]
    },
    event: {
      id: 'event',
      label: '特定日',
      description: 'イベント・特定日を想定した高設定寄りの事前分布',
      weights: [0.10, 0.12, 0.14, 0.22, 0.22, 0.20]
    }
  });

  /**
   * 確率値を表示用フォーマットへ整形
   * @param {number} prob 0〜1の確率
   * @param {'fraction'|'percent'} format
   * @returns {string}
   */
  function formatProbability(prob, format) {
    if (!Number.isFinite(prob) || prob <= 0) {
      return format === 'percent' ? '0.0%' : '-';
    }
    if (format === 'percent') {
      return (prob * 100).toFixed(1) + '%';
    }
    return '1/' + (1 / prob).toFixed(1);
  }

  /**
   * 実戦値（hits / trials）を表示用文字列へ整形
   * @param {number} hits
   * @param {number} trials
   * @param {'fraction'|'percent'} format
   * @returns {string}
   */
  function formatObservedRate(hits, trials, format) {
    if (!Number.isFinite(trials) || trials <= 0) {
      return '-';
    }
    if (!Number.isFinite(hits) || hits <= 0) {
      return format === 'percent' ? '0.0%' : '0/' + trials;
    }
    if (hits > trials) {
      return format === 'percent'
        ? ((hits / trials) * 100).toFixed(1) + '%'
        : hits + '/' + trials;
    }
    const rate = hits / trials;
    if (format === 'percent') {
      return (rate * 100).toFixed(1) + '%';
    }
    return '1/' + (trials / hits).toFixed(1);
  }

  /**
   * ベイズ設定推測を実行する
   * @param {Object} machine 機種JSONオブジェクト
   * @param {Object} state ユーザー入力状態
   *   - baseTrials: { [trialId]: number }
   *   - counters: { [counterId]: number }
   *   - counterTrials: { [counterId]: number } (denominatorType === 'selfTrials' 用)
   *   - confirmations: { [confId]: boolean }
   *   - hints: { [hintId]: number }
   * @param {string} priorMode 'even' | 'normal' | 'event'
   * @returns {Object} 推測結果オブジェクト
   */
  function calculatePosterior(machine, state, priorMode) {
    const preset = PRIOR_PRESETS[priorMode] || PRIOR_PRESETS.even;
    const prior = preset.weights;

    const safeState = state || {};
    const baseTrials = safeState.baseTrials || {};
    const counters = safeState.counters || {};
    const counterTrials = safeState.counterTrials || {};
    const confirmations = safeState.confirmations || {};
    const hints = safeState.hints || {};

    // 1. 機種固有の非搭載設定（例：設定3不採用）＋確定・否定系による設定除外マスクを作成
    const excluded = [false, false, false, false, false, false];
    let activeConfirmationsCount = 0;

    if (machine && Array.isArray(machine.disabledSettings)) {
      for (let d = 0; d < machine.disabledSettings.length; d++) {
        const ds = machine.disabledSettings[d];
        if (ds >= 1 && ds <= NUM_SETTINGS) {
          excluded[ds - 1] = true;
        }
      }
    }

    if (machine && Array.isArray(machine.confirmations)) {
      for (let i = 0; i < machine.confirmations.length; i++) {
        const conf = machine.confirmations[i];
        if (confirmations[conf.id]) {
          activeConfirmationsCount += 1;
          if (Array.isArray(conf.excludedSettings)) {
            for (let j = 0; j < conf.excludedSettings.length; j++) {
              const s = conf.excludedSettings[j];
              if (s >= 1 && s <= NUM_SETTINGS) {
                excluded[s - 1] = true;
              }
            }
          }
        }
      }
    }

    const survivingIndices = [];
    for (let i = 0; i < NUM_SETTINGS; i++) {
      if (!excluded[i]) {
        survivingIndices.push(i);
      }
    }

    const warnings = [];

    // 確定・否定系の組み合わせ矛盾（全設定が除外された場合）
    if (survivingIndices.length === 0) {
      warnings.push({
        type: 'confirmation_conflict',
        message: '確定・否定系の組み合わせに矛盾があり、成立する設定がありません。チェック内容を確認してください。'
      });
      return {
        probabilities: [0, 0, 0, 0, 0, 0],
        excluded: excluded,
        topSettings: [],
        topSetting: null,
        evenOdd: { odd: 0, even: 0 },
        highSettingProb: 0,
        setting56Prob: 0,
        warnings: warnings,
        conflict: true,
        hasObservedData: true,
        priorMode: preset.id
      };
    }

    // 2. 事前分布の対数で初期化
    const logLikelihoods = new Array(NUM_SETTINGS).fill(-Infinity);
    for (let idx = 0; idx < survivingIndices.length; idx++) {
      const i = survivingIndices[idx];
      logLikelihoods[i] = prior[i] > 0 ? Math.log(prior[i]) : -Infinity;
    }

    let hasObservedData = activeConfirmationsCount > 0;

    // 3. カウンター項目（二項分布モデルの対数尤度）
    // ln P(k | n, p) = ln(nCk) + k*ln(p) + (n-k)*ln(1-p)
    // ※ ln(nCk) は全設定共通の定数のため正規化時に相殺される（省略して数値安定性を確保）
    if (machine && Array.isArray(machine.counters)) {
      for (let cIdx = 0; cIdx < machine.counters.length; cIdx++) {
        const counter = machine.counters[cIdx];
        const k = Math.max(0, Math.floor(Number(counters[counter.id]) || 0));
        const n = counter.denominatorType === 'selfTrials'
          ? Math.max(0, Math.floor(Number(counterTrials[counter.id]) || 0))
          : Math.max(0, Math.floor(Number(baseTrials[counter.denominatorType]) || 0));

        if (n === 0) {
          if (k > 0) {
            warnings.push({
              type: 'missing_denominator',
              counterId: counter.id,
              message: `「${counter.label}」は分母（回転数/試行数）が0のため推測計算に未反映です。`
            });
          }
          continue;
        }

        if (k > n) {
          warnings.push({
            type: 'exceeds_denominator',
            counterId: counter.id,
            message: `「${counter.label}」の回数(${k})が分母(${n})を超えているため計算から除外しました。`
          });
          continue;
        }

        hasObservedData = true;
        const failures = n - k;

        for (let idx = 0; idx < survivingIndices.length; idx++) {
          const i = survivingIndices[idx];
          const p = Number(counter.probs[i]);
          if (!Number.isFinite(p) || p < 0 || p > 1) {
            continue;
          }
          if (k > 0) {
            if (p <= 0) {
              logLikelihoods[i] = -Infinity;
              continue;
            }
            logLikelihoods[i] += k * Math.log(p);
          }
          if (failures > 0) {
            if (p >= 1) {
              logLikelihoods[i] = -Infinity;
              continue;
            }
            logLikelihoods[i] += failures * Math.log(1 - p);
          }
        }
      }
    }

    // 4. 示唆系カウント項目（weights[i]^count -> 対数空間で count * ln(weights[i])）
    if (machine && Array.isArray(machine.hints)) {
      for (let hIdx = 0; hIdx < machine.hints.length; hIdx++) {
        const hint = machine.hints[hIdx];
        const count = Math.max(0, Math.floor(Number(hints[hint.id]) || 0));
        if (count === 0) {
          continue;
        }
        hasObservedData = true;
        for (let idx = 0; idx < survivingIndices.length; idx++) {
          const i = survivingIndices[idx];
          const w = Number(hint.weights[i]);
          if (!Number.isFinite(w) || w <= 0) {
            logLikelihoods[i] = -Infinity;
          } else {
            logLikelihoods[i] += count * Math.log(w);
          }
        }
      }
    }

    // 5. Log-Sum-Exp によるアンダーフロー防止付き正規化
    let maxLogL = -Infinity;
    for (let idx = 0; idx < survivingIndices.length; idx++) {
      const i = survivingIndices[idx];
      if (logLikelihoods[i] > maxLogL) {
        maxLogL = logLikelihoods[i];
      }
    }

    const probabilities = [0, 0, 0, 0, 0, 0];

    if (!Number.isFinite(maxLogL)) {
      // すべての残存設定の尤度が0になった極端なケースでは残存設定の事前分布でフォールバック
      let priorSum = 0;
      for (let idx = 0; idx < survivingIndices.length; idx++) {
        priorSum += prior[survivingIndices[idx]];
      }
      for (let idx = 0; idx < survivingIndices.length; idx++) {
        const i = survivingIndices[idx];
        probabilities[i] = priorSum > 0
          ? (prior[i] / priorSum) * 100
          : 100 / survivingIndices.length;
      }
    } else {
      const expVals = [0, 0, 0, 0, 0, 0];
      let expSum = 0;
      for (let idx = 0; idx < survivingIndices.length; idx++) {
        const i = survivingIndices[idx];
        if (Number.isFinite(logLikelihoods[i])) {
          const val = Math.exp(logLikelihoods[i] - maxLogL);
          expVals[i] = val;
          expSum += val;
        }
      }

      for (let i = 0; i < NUM_SETTINGS; i++) {
        if (excluded[i]) {
          probabilities[i] = 0; // 確定・否定除外は厳密に 0
        } else {
          probabilities[i] = expSum > 0 ? (expVals[i] / expSum) * 100 : 0;
        }
      }
    }

    // 6. 最高期待度設定とサマリー指標の算出
    let maxProb = -1;
    for (let i = 0; i < NUM_SETTINGS; i++) {
      if (!excluded[i] && probabilities[i] > maxProb) {
        maxProb = probabilities[i];
      }
    }

    const topSettings = [];
    for (let i = 0; i < NUM_SETTINGS; i++) {
      if (!excluded[i] && Math.abs(probabilities[i] - maxProb) < 1e-6) {
        topSettings.push(i + 1);
      }
    }

    const oddProb = probabilities[0] + probabilities[2] + probabilities[4];
    const evenProb = probabilities[1] + probabilities[3] + probabilities[5];
    const highSettingProb = probabilities[3] + probabilities[4] + probabilities[5];
    const setting56Prob = probabilities[4] + probabilities[5];

    return {
      probabilities: probabilities,
      excluded: excluded,
      topSettings: topSettings,
      topSetting: topSettings.length > 0 ? topSettings[0] : null,
      evenOdd: { odd: oddProb, even: evenProb },
      highSettingProb: highSettingProb,
      setting56Prob: setting56Prob,
      warnings: warnings,
      conflict: false,
      hasObservedData: hasObservedData,
      priorMode: preset.id
    };
  }

  return {
    NUM_SETTINGS: NUM_SETTINGS,
    PRIOR_PRESETS: PRIOR_PRESETS,
    calculatePosterior: calculatePosterior,
    formatProbability: formatProbability,
    formatObservedRate: formatObservedRate
  };
}));
