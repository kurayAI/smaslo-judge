/**
 * スマスロ設定判別Webアプリ メインUIコントローラ
 * - 一般公開・収益化基盤（無料版 / Pro版2段階制御、SEO/OGP、キャッシュバスター、FAQ、拡散導線）
 * - 外部JSON（data/machines.json + data/machines/*.json）およびオフライン埋め込みJSON両対応
 * - 機種別の入力状態・Pro認証状態を localStorage へ自動永続化
 */

// ===== 公開・Pro認証・収益化設定 =====
const REQUIRE_PASSCODE = false;              // 入り口の強制ロック（一般公開時は false）
const ACCESS_PASSCODE = '2026';              // 全体ロック用（REQUIRE_PASSCODE = true 時のみ使用）
const FORCE_PRO_UNLOCKED = false;            // オフライン自分用ビルド時に build_mobile.js が true へ置換
const PRO_PASSCODE = '2026';                 // Pro版パスコード（note / BOOTH で購入者へ案内）
const PRO_GUIDE_URL = '#note-url';           // note攻略記事・BOOTH案内URL（公開時に実URLへ差し替え）
const DATA_CACHE_VERSION = '20261216-2';     // JSONキャッシュ回避クエリ用バージョン（更新時に変更）
const STORAGE_UNLOCK_KEY = 'smaslo_judge_v1_unlocked';
const STORAGE_PRO_KEY = 'smaslo_judge_pro_unlocked';

(function () {
  'use strict';

  const STORAGE_PREFS_KEY = 'smaslo_judge_v1_prefs';
  const STORAGE_STATE_PREFIX = 'smaslo_judge_v1_state_';
  const QUICK_DELTAS = [-10, 10, 50, 100];

  const Engine = window.SmasloEngine;

  // アプリ状態
  const appState = {
    indexData: null,
    indexList: [],
    changelogData: null,
    machineCache: {},
    currentMachine: null,
    currentState: null,
    priorMode: 'even',
    activeMode: 'judge',
    activeCategory: 'すべて',
    lastResult: null,
    lastShareText: '',
    pendingProMachineId: null,
    toastTimer: null
  };

  // DOM参照
  const els = {
    machineSelect: document.getElementById('machine-select'),
    referenceBar: document.getElementById('reference-bar'),
    referenceLink: document.getElementById('reference-link'),
    officialLink: document.getElementById('official-link'),
    modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
    priorControls: document.getElementById('prior-controls'),
    judgeView: document.getElementById('judge-view'),
    usefulNotesView: document.getElementById('useful-notes-view'),
    usefulNotesUpdated: document.getElementById('useful-notes-updated'),
    usefulNotesMachine: document.getElementById('useful-notes-machine'),
    usefulNotesList: document.getElementById('useful-notes-list'),
    changelogView: document.getElementById('changelog-view'),
    changelogVersionBadge: document.getElementById('changelog-version-badge'),
    changelogReleases: document.getElementById('changelog-releases'),
    changelogStatusList: document.getElementById('changelog-status-list'),
    changelogDevMemos: document.getElementById('changelog-dev-memos'),
    footerChangelogBtn: document.getElementById('footer-changelog-btn'),
    priorBtns: Array.from(document.querySelectorAll('.prior-btn')),
    faqBtn: document.getElementById('faq-btn'),
    proStatusBtn: document.getElementById('pro-status-btn'),
    resetBtn: document.getElementById('reset-btn'),
    dashboard: document.getElementById('dashboard'),
    dashboardBars: document.getElementById('dashboard-bars'),
    topSettingBadge: document.getElementById('top-setting-badge'),
    highSettingBadge: document.getElementById('high-setting-badge'),
    evenOddBadge: document.getElementById('even-odd-badge'),
    copyResultBtn: document.getElementById('copy-result-btn'),
    toggleDashboardBtn: document.getElementById('toggle-dashboard-btn'),
    warningBanner: document.getElementById('warning-banner'),
    statusMessage: document.getElementById('status-message'),
    baseTrialsContainer: document.getElementById('base-trials-container'),
    categoryTabs: document.getElementById('category-tabs'),
    countersContainer: document.getElementById('counters-container'),
    confirmationsContainer: document.getElementById('confirmations-container'),
    hintsContainer: document.getElementById('hints-container'),
    machineMeta: document.getElementById('machine-meta'),
    machineNotes: document.getElementById('machine-notes'),
    monetizationSlot: document.getElementById('monetization-slot'),
    monetizationLink: document.getElementById('monetization-link'),
    monetizationUnlockBtn: document.getElementById('monetization-unlock-btn'),
    dataUpdatedText: document.getElementById('data-updated-text'),
    proModal: document.getElementById('pro-modal'),
    proModalDesc: document.getElementById('pro-modal-desc'),
    proForm: document.getElementById('pro-form'),
    proPasscodeInput: document.getElementById('pro-passcode-input'),
    proPasscodeError: document.getElementById('pro-passcode-error'),
    proGuideLink: document.getElementById('pro-guide-link'),
    proCancelBtn: document.getElementById('pro-cancel-btn'),
    faqModal: document.getElementById('faq-modal'),
    faqCloseX: document.getElementById('faq-close-x'),
    faqCloseBtn: document.getElementById('faq-close-btn'),
    resetModal: document.getElementById('reset-modal'),
    resetCancelBtn: document.getElementById('reset-cancel-btn'),
    resetConfirmBtn: document.getElementById('reset-confirm-btn'),
    toast: document.getElementById('toast'),
    passcodeOverlay: document.getElementById('passcode-overlay'),
    passcodeForm: document.getElementById('passcode-form'),
    passcodeInput: document.getElementById('passcode-input'),
    passcodeError: document.getElementById('passcode-error')
  };

  /* ===== 全体アクセスロックゲート（REQUIRE_PASSCODE = true 時のみ） ===== */
  function isPasscodeUnlocked() {
    if (!REQUIRE_PASSCODE) return true;
    try {
      return localStorage.getItem(STORAGE_UNLOCK_KEY) === 'ok:' + ACCESS_PASSCODE;
    } catch (_) {
      return false;
    }
  }

  function unlockPasscodeGate(persist) {
    if (persist) {
      try {
        localStorage.setItem(STORAGE_UNLOCK_KEY, 'ok:' + ACCESS_PASSCODE);
      } catch (_) {}
    }
    document.body.classList.remove('is-locked');
    if (els.passcodeOverlay) {
      els.passcodeOverlay.classList.add('hidden');
    }
  }

  function setupPasscodeGate() {
    if (isPasscodeUnlocked()) {
      unlockPasscodeGate(false);
      return;
    }

    document.body.classList.add('is-locked');
    if (els.passcodeOverlay) {
      els.passcodeOverlay.classList.remove('hidden');
    }

    function attemptUnlock() {
      const value = (els.passcodeInput.value || '').trim();
      if (value === ACCESS_PASSCODE) {
        els.passcodeInput.classList.remove('is-error');
        els.passcodeError.classList.add('hidden');
        els.passcodeError.textContent = '';
        unlockPasscodeGate(true);
        showToast('ロックを解除しました');
        return true;
      }
      els.passcodeInput.classList.add('is-error');
      els.passcodeError.textContent = 'パスコードが正しくありません（4桁の数字を入力してください）';
      els.passcodeError.classList.remove('hidden');
      els.passcodeInput.value = '';
      els.passcodeInput.focus();
      return false;
    }

    if (els.passcodeForm) {
      els.passcodeForm.addEventListener('submit', function (e) {
        e.preventDefault();
        attemptUnlock();
      });
    }

    if (els.passcodeInput) {
      els.passcodeInput.addEventListener('input', function () {
        const digits = els.passcodeInput.value.replace(/[^0-9]/g, '').slice(0, 4);
        if (els.passcodeInput.value !== digits) {
          els.passcodeInput.value = digits;
        }
        if (digits.length > 0) {
          els.passcodeInput.classList.remove('is-error');
          els.passcodeError.classList.add('hidden');
        }
        if (digits.length === 4) {
          attemptUnlock();
        }
      });
      setTimeout(function () {
        els.passcodeInput.focus();
      }, 50);
    }
  }

  /* ===== 無料版 / Pro版 認証・UI制御 ===== */
  function isProUnlocked() {
    if (FORCE_PRO_UNLOCKED) return true;
    try {
      const saved = localStorage.getItem(STORAGE_PRO_KEY);
      return saved === 'true' || saved === 'ok:' + PRO_PASSCODE;
    } catch (_) {
      return false;
    }
  }

  function persistProUnlocked() {
    try {
      localStorage.setItem(STORAGE_PRO_KEY, 'ok:' + PRO_PASSCODE);
    } catch (_) {}
  }

  function isMachineLocked(entry) {
    return Boolean(entry && entry.tier === 'pro' && !isProUnlocked());
  }

  function applyProUiState() {
    const unlocked = isProUnlocked();

    if (els.proStatusBtn) {
      els.proStatusBtn.classList.toggle('is-pro', unlocked);
      els.proStatusBtn.classList.toggle('is-free', !unlocked);
      els.proStatusBtn.textContent = unlocked ? 'PRO版 認証済' : 'FREE版 / Pro解放';
    }

    if (els.monetizationSlot) {
      els.monetizationSlot.classList.toggle('hidden', unlocked);
    }

    renderMachineSelectOptions();
  }

  function renderMachineSelectOptions() {
    if (!els.machineSelect || !appState.indexList.length) return;
    const currentId = appState.currentMachine ? appState.currentMachine.id : els.machineSelect.value;
    els.machineSelect.innerHTML = '';

    appState.indexList.forEach(function (m) {
      const opt = document.createElement('option');
      opt.value = m.id;
      if (isMachineLocked(m)) {
        opt.textContent = '🔒 [PRO] ' + m.name;
      } else {
        opt.textContent = (m.badge ? '[' + m.badge + '] ' : '') + m.name;
      }
      els.machineSelect.appendChild(opt);
    });

    if (currentId && appState.indexList.some(function (m) { return m.id === currentId; })) {
      els.machineSelect.value = currentId;
    }
  }

  function openProModal(targetEntry) {
    appState.pendingProMachineId = targetEntry ? targetEntry.id : null;

    if (els.proModalDesc) {
      if (targetEntry) {
        els.proModalDesc.textContent =
          '「' + targetEntry.name + '」はPro版対象機種です。note / BOOTH で公開中のProパスコードを入力すると全8機種（設定判別＋有益情報メモ）が解放され、広告・案内枠も非表示になります。';
      } else {
        els.proModalDesc.textContent =
          'note / BOOTH で公開中のProパスコードを入力すると、全8機種（設定判別＋有益情報メモ）が解放され画面下部の広告・案内枠が非表示になります。';
      }
    }

    if (els.proPasscodeInput) {
      els.proPasscodeInput.value = '';
      els.proPasscodeInput.classList.remove('is-error');
    }
    if (els.proPasscodeError) {
      els.proPasscodeError.textContent = '';
      els.proPasscodeError.classList.add('hidden');
    }
    if (els.proModal) {
      els.proModal.classList.remove('hidden');
      setTimeout(function () {
        if (els.proPasscodeInput) els.proPasscodeInput.focus();
      }, 40);
    }
  }

  function closeProModal() {
    appState.pendingProMachineId = null;
    if (els.proModal) {
      els.proModal.classList.add('hidden');
    }
  }

  function attemptProUnlock() {
    const value = (els.proPasscodeInput.value || '').trim();
    if (value === PRO_PASSCODE) {
      const targetId = appState.pendingProMachineId;
      persistProUnlocked();
      applyProUiState();
      closeProModal();
      showToast('Pro版を解放しました（全機種利用可能・広告非表示）');
      if (targetId) {
        loadMachine(targetId);
      }
      return true;
    }
    els.proPasscodeInput.classList.add('is-error');
    els.proPasscodeError.textContent = 'Proパスコードが一致しません。4桁の数字をご確認ください。';
    els.proPasscodeError.classList.remove('hidden');
    els.proPasscodeInput.value = '';
    els.proPasscodeInput.focus();
    return false;
  }

  function configureGuideLinks() {
    const links = [els.monetizationLink, els.proGuideLink].filter(Boolean);
    const isExternal = /^https?:\/\//i.test(PRO_GUIDE_URL);
    links.forEach(function (anchor) {
      anchor.setAttribute('href', PRO_GUIDE_URL);
      if (isExternal) {
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer');
      } else {
        anchor.removeAttribute('target');
        anchor.removeAttribute('rel');
        anchor.addEventListener('click', function (e) {
          e.preventDefault();
          showToast('note / BOOTH 案内URLは公開設定後に反映されます');
        });
      }
    });
  }

  /* ===== ストレージユーティリティ ===== */
  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_PREFS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function savePrefs() {
    try {
      const payload = {
        lastMachineId: appState.currentMachine ? appState.currentMachine.id : null,
        priorMode: appState.priorMode
      };
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function createEmptyMachineState(machine) {
    const state = {
      baseTrials: {},
      counters: {},
      counterTrials: {},
      confirmations: {},
      hints: {}
    };
    (machine.baseTrials || []).forEach(function (t) {
      state.baseTrials[t.id] = 0;
    });
    (machine.counters || []).forEach(function (c) {
      state.counters[c.id] = 0;
      if (c.denominatorType === 'selfTrials') {
        state.counterTrials[c.id] = 0;
      }
    });
    (machine.confirmations || []).forEach(function (cf) {
      state.confirmations[cf.id] = false;
    });
    (machine.hints || []).forEach(function (h) {
      state.hints[h.id] = 0;
    });
    return state;
  }

  function loadMachineState(machine) {
    const fresh = createEmptyMachineState(machine);
    try {
      const raw = localStorage.getItem(STORAGE_STATE_PREFIX + machine.id);
      if (!raw) return fresh;
      const saved = JSON.parse(raw);
      Object.keys(fresh.baseTrials).forEach(function (k) {
        if (saved.baseTrials && Number.isFinite(Number(saved.baseTrials[k]))) {
          fresh.baseTrials[k] = Math.max(0, Math.floor(Number(saved.baseTrials[k])));
        }
      });
      Object.keys(fresh.counters).forEach(function (k) {
        if (saved.counters && Number.isFinite(Number(saved.counters[k]))) {
          fresh.counters[k] = Math.max(0, Math.floor(Number(saved.counters[k])));
        }
      });
      Object.keys(fresh.counterTrials).forEach(function (k) {
        if (saved.counterTrials && Number.isFinite(Number(saved.counterTrials[k]))) {
          fresh.counterTrials[k] = Math.max(0, Math.floor(Number(saved.counterTrials[k])));
        }
      });
      Object.keys(fresh.confirmations).forEach(function (k) {
        if (saved.confirmations && typeof saved.confirmations[k] === 'boolean') {
          fresh.confirmations[k] = saved.confirmations[k];
        }
      });
      Object.keys(fresh.hints).forEach(function (k) {
        if (saved.hints && Number.isFinite(Number(saved.hints[k]))) {
          fresh.hints[k] = Math.max(0, Math.floor(Number(saved.hints[k])));
        }
      });
      return fresh;
    } catch (_) {
      return fresh;
    }
  }

  function saveMachineState() {
    if (!appState.currentMachine || !appState.currentState) return;
    try {
      localStorage.setItem(
        STORAGE_STATE_PREFIX + appState.currentMachine.id,
        JSON.stringify(appState.currentState)
      );
    } catch (_) {}
  }

  /* ===== トースト ===== */
  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.remove('hidden');
    if (appState.toastTimer) {
      clearTimeout(appState.toastTimer);
    }
    appState.toastTimer = setTimeout(function () {
      els.toast.classList.add('hidden');
    }, 2400);
  }

  /* ===== JSON読み込み（キャッシュバスター付きオンラインfetch / オフライン埋め込み両対応） ===== */
  function appendCacheVersion(url, versionTag) {
    const ver = versionTag || DATA_CACHE_VERSION;
    const sep = url.indexOf('?') === -1 ? '?' : '&';
    return url + sep + 'v=' + encodeURIComponent(ver);
  }

  async function fetchJson(url, versionTag) {
    const versionedUrl = appendCacheVersion(url, versionTag);
    const res = await fetch(versionedUrl, { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error('HTTP ' + res.status + ' (' + versionedUrl + ')');
    }
    return res.json();
  }

  function getEmbeddedData() {
    return window.SMASLO_EMBEDDED_DATA || null;
  }

  function getCacheVersionTag() {
    return DATA_CACHE_VERSION;
  }

  async function loadMachine(machineId) {
    const entry = appState.indexList.find(function (m) {
      return m.id === machineId;
    });
    if (!entry) return;

    // Pro対象機種が未認証なら元の選択に戻してPro認証モーダルを開く
    if (isMachineLocked(entry)) {
      if (appState.currentMachine) {
        els.machineSelect.value = appState.currentMachine.id;
      }
      openProModal(entry);
      return;
    }

    els.statusMessage.classList.add('hidden');
    try {
      let machineData = appState.machineCache[machineId];
      if (!machineData) {
        const embedded = getEmbeddedData();
        if (embedded && embedded.machines && embedded.machines[machineId]) {
          machineData = embedded.machines[machineId];
        } else {
          machineData = await fetchJson(entry.file, getCacheVersionTag(entry));
        }
        appState.machineCache[machineId] = machineData;
      }
      appState.currentMachine = machineData;
      appState.currentState = loadMachineState(machineData);
      appState.activeCategory = 'すべて';
      els.machineSelect.value = machineId;
      savePrefs();
      renderAll();
    } catch (err) {
      els.statusMessage.textContent =
        '機種データの読み込みに失敗しました: ' + err.message +
        '（ローカルHTTPサーバー経由、またはオフライン単一HTML版で開いてください）';
      els.statusMessage.classList.remove('hidden');
    }
  }

  /* ===== ダッシュボード描画 ===== */
  function initDashboardBars() {
    els.dashboardBars.innerHTML = '';
    for (let s = 1; s <= 6; s++) {
      const row = document.createElement('div');
      row.className = 'bar-row';
      row.dataset.setting = String(s);
      row.innerHTML =
        '<span class="bar-label">設定' + s + '</span>' +
        '<div class="bar-track"><div class="bar-fill s' + s + '"></div></div>' +
        '<span class="bar-value">0.0%</span>';
      els.dashboardBars.appendChild(row);
    }
  }

  function updateInferenceAndDashboard() {
    if (!appState.currentMachine || !appState.currentState) return;

    const result = Engine.calculatePosterior(
      appState.currentMachine,
      appState.currentState,
      appState.priorMode
    );
    appState.lastResult = result;

    const rows = els.dashboardBars.querySelectorAll('.bar-row');
    rows.forEach(function (row, idx) {
      const prob = result.probabilities[idx];
      const isExcluded = result.excluded[idx];
      const isTop = !result.conflict && !isExcluded && result.topSettings.indexOf(idx + 1) !== -1;

      row.classList.toggle('is-top', isTop);
      row.classList.toggle('is-excluded', isExcluded);

      const fill = row.querySelector('.bar-fill');
      const val = row.querySelector('.bar-value');
      fill.style.width = Math.max(0, Math.min(100, prob)).toFixed(2) + '%';
      val.textContent = isExcluded ? '0.0%' : prob.toFixed(1) + '%';
    });

    els.topSettingBadge.classList.remove('summary-pill-conflict');
    if (result.conflict) {
      els.topSettingBadge.textContent = '確定条件矛盾';
      els.topSettingBadge.classList.add('summary-pill-conflict');
      els.highSettingBadge.textContent = '設定4+: 0.0%';
      els.evenOddBadge.textContent = '偶: 0.0%';
    } else {
      const topLabel = result.topSettings.length === 1
        ? '最有力: 設定' + result.topSettings[0] + ' (' + result.probabilities[result.topSettings[0] - 1].toFixed(1) + '%)'
        : result.topSettings.length === 6
          ? '設定1〜6 均等'
          : '最有力: 設定' + result.topSettings.join('/');
      els.topSettingBadge.textContent = topLabel;
      els.highSettingBadge.textContent = '設定4+: ' + result.highSettingProb.toFixed(1) + '%';
      els.evenOddBadge.textContent = '偶: ' + result.evenOdd.even.toFixed(1) + '%';
    }

    if (result.warnings.length > 0) {
      els.warningBanner.textContent = result.warnings.map(function (w) {
        return '⚠ ' + w.message;
      }).join(' / ');
      els.warningBanner.classList.remove('hidden');
    } else {
      els.warningBanner.textContent = '';
      els.warningBanner.classList.add('hidden');
    }

    refreshCounterStatsInPlace(result);
  }

  /* ===== 回転数セクション描画 ===== */
  function renderBaseTrials() {
    const machine = appState.currentMachine;
    const state = appState.currentState;
    els.baseTrialsContainer.innerHTML = '';

    (machine.baseTrials || []).forEach(function (trial) {
      const card = document.createElement('div');
      card.className = 'trial-card';

      const top = document.createElement('div');
      top.className = 'trial-top';

      const labelGroup = document.createElement('div');
      labelGroup.className = 'trial-label-group';

      const label = document.createElement('label');
      label.className = 'trial-label';
      label.setAttribute('for', 'trial-input-' + trial.id);
      label.textContent = trial.label;
      labelGroup.appendChild(label);

      if (trial.scope) {
        const badge = document.createElement('span');
        badge.className = 'scope-badge ' + getScopeClass(trial.scopeType);
        badge.textContent = trial.scope;
        labelGroup.appendChild(badge);
      }

      const inputWrap = document.createElement('div');
      inputWrap.className = 'trial-input-wrap';

      const input = document.createElement('input');
      input.type = 'number';
      input.id = 'trial-input-' + trial.id;
      input.className = 'trial-input';
      input.min = '0';
      input.step = '1';
      input.inputMode = 'numeric';
      input.value = String(state.baseTrials[trial.id] || 0);
      input.addEventListener('input', function () {
        const parsed = Math.max(0, Math.floor(Number(input.value) || 0));
        state.baseTrials[trial.id] = parsed;
        saveMachineState();
        updateInferenceAndDashboard();
      });
      input.addEventListener('blur', function () {
        input.value = String(state.baseTrials[trial.id] || 0);
      });

      const unit = document.createElement('span');
      unit.className = 'trial-unit';
      unit.textContent = 'G';

      inputWrap.appendChild(input);
      inputWrap.appendChild(unit);
      top.appendChild(labelGroup);
      top.appendChild(inputWrap);

      const quickWrap = document.createElement('div');
      quickWrap.className = 'quick-btns';

      QUICK_DELTAS.forEach(function (delta) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-quick' + (delta < 0 ? ' btn-quick-minus' : '');
        btn.textContent = (delta > 0 ? '+' : '') + delta + 'G';
        btn.addEventListener('click', function () {
          const next = Math.max(0, (state.baseTrials[trial.id] || 0) + delta);
          state.baseTrials[trial.id] = next;
          input.value = String(next);
          saveMachineState();
          updateInferenceAndDashboard();
        });
        quickWrap.appendChild(btn);
      });

      card.appendChild(top);
      card.appendChild(quickWrap);
      els.baseTrialsContainer.appendChild(card);
    });
  }

  /* ===== カテゴリタブ & カウンター描画 ===== */
  function renderCategoryTabs() {
    const machine = appState.currentMachine;
    const categories = ['すべて'];
    (machine.counters || []).forEach(function (c) {
      if (c.category && categories.indexOf(c.category) === -1) {
        categories.push(c.category);
      }
    });

    els.categoryTabs.innerHTML = '';
    categories.forEach(function (cat) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cat-tab' + (appState.activeCategory === cat ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', appState.activeCategory === cat ? 'true' : 'false');
      btn.textContent = cat;
      btn.addEventListener('click', function () {
        appState.activeCategory = cat;
        renderCategoryTabs();
        renderCounters();
        if (appState.lastResult) {
          refreshCounterStatsInPlace(appState.lastResult);
        }
      });
      els.categoryTabs.appendChild(btn);
    });
  }

  function getDenominatorValue(counter) {
    const state = appState.currentState;
    if (counter.denominatorType === 'selfTrials') {
      return state.counterTrials[counter.id] || 0;
    }
    return state.baseTrials[counter.denominatorType] || 0;
  }

  function getDenominatorShortLabel(counter) {
    if (counter.denominatorType === 'selfTrials') {
      return counter.trialLabel || '試行数';
    }
    const found = (appState.currentMachine.baseTrials || []).find(function (t) {
      return t.id === counter.denominatorType;
    });
    return found ? found.shortLabel : counter.denominatorType;
  }

  function renderCounters() {
    const machine = appState.currentMachine;
    const state = appState.currentState;
    els.countersContainer.innerHTML = '';

    const filtered = (machine.counters || []).filter(function (c) {
      return appState.activeCategory === 'すべて' || c.category === appState.activeCategory;
    });

    filtered.forEach(function (counter) {
      const fmt = counter.displayFormat || 'fraction';
      const card = document.createElement('div');
      card.className = 'counter-card';
      card.dataset.counterId = counter.id;

      const s1Text = Engine.formatProbability(counter.probs[0], fmt);
      const s6Text = Engine.formatProbability(counter.probs[5], fmt);
      const denomLabel = getDenominatorShortLabel(counter);

      const mainRow = document.createElement('div');
      mainRow.className = 'counter-main-row';

      const scopeHtml = counter.scope
        ? '<div class="counter-scope-row"><span class="scope-badge ' + getScopeClass(counter.scopeType) + '">' + escapeHtml(counter.scope) + '</span></div>'
        : '';

      const info = document.createElement('div');
      info.className = 'counter-info';
      info.innerHTML =
        '<div class="counter-title-row">' +
          '<span class="counter-cat">' + escapeHtml(counter.category || 'その他') + '</span>' +
          '<span class="counter-label">' + escapeHtml(counter.label) + '</span>' +
        '</div>' +
        scopeHtml +
        '<div class="counter-stats">' +
          '<span class="counter-count"><span class="js-hit-count">' + (state.counters[counter.id] || 0) + '</span><small>回</small></span>' +
          '<span class="counter-rate js-hit-rate">-</span>' +
        '</div>' +
        '<div class="counter-theory">設定1 ' + s1Text + ' 〜 設定6 ' + s6Text + '（分母:' + escapeHtml(denomLabel) + '）</div>';

      const controls = document.createElement('div');
      controls.className = 'counter-controls';

      const minusBtn = document.createElement('button');
      minusBtn.type = 'button';
      minusBtn.className = 'btn-step btn-minus';
      minusBtn.textContent = '-1';
      minusBtn.setAttribute('aria-label', counter.label + 'を1減らす');
      minusBtn.addEventListener('click', function () {
        state.counters[counter.id] = Math.max(0, (state.counters[counter.id] || 0) - 1);
        saveMachineState();
        updateInferenceAndDashboard();
      });

      const plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'btn-step btn-plus';
      plusBtn.textContent = '+1';
      plusBtn.setAttribute('aria-label', counter.label + 'を1増やす');
      plusBtn.addEventListener('click', function () {
        state.counters[counter.id] = (state.counters[counter.id] || 0) + 1;
        saveMachineState();
        updateInferenceAndDashboard();
      });

      controls.appendChild(minusBtn);
      controls.appendChild(plusBtn);
      mainRow.appendChild(info);
      mainRow.appendChild(controls);
      card.appendChild(mainRow);

      if (counter.denominatorType === 'selfTrials') {
        const trialRow = document.createElement('div');
        trialRow.className = 'self-trial-row';

        const trialLeft = document.createElement('div');
        trialLeft.innerHTML =
          '<span class="self-trial-label">' + escapeHtml(counter.trialLabel || '試行回数') + '</span>' +
          '<span class="self-trial-val js-self-trial-val">' + (state.counterTrials[counter.id] || 0) + '</span>';

        const trialBtns = document.createElement('div');
        trialBtns.className = 'self-trial-btns';

        const tMinus = document.createElement('button');
        tMinus.type = 'button';
        tMinus.className = 'btn-step-sm btn-minus';
        tMinus.textContent = '-1';
        tMinus.setAttribute('aria-label', (counter.trialLabel || '試行回数') + 'を1減らす');
        tMinus.addEventListener('click', function () {
          state.counterTrials[counter.id] = Math.max(0, (state.counterTrials[counter.id] || 0) - 1);
          saveMachineState();
          updateInferenceAndDashboard();
        });

        const tPlus = document.createElement('button');
        tPlus.type = 'button';
        tPlus.className = 'btn-step-sm btn-plus-sub';
        tPlus.textContent = '+1';
        tPlus.setAttribute('aria-label', (counter.trialLabel || '試行回数') + 'を1増やす');
        tPlus.addEventListener('click', function () {
          state.counterTrials[counter.id] = (state.counterTrials[counter.id] || 0) + 1;
          saveMachineState();
          updateInferenceAndDashboard();
        });

        trialBtns.appendChild(tMinus);
        trialBtns.appendChild(tPlus);
        trialRow.appendChild(trialLeft);
        trialRow.appendChild(trialBtns);
        card.appendChild(trialRow);
      }

      const details = document.createElement('details');
      details.className = 'theory-details';
      let tableHtml = '<summary class="theory-summary">設定1〜6の理論値を表示</summary><div class="theory-table">';
      for (let i = 0; i < 6; i++) {
        tableHtml +=
          '<div class="theory-cell">' +
            '<span>設定' + (i + 1) + '</span>' +
            '<span>' + Engine.formatProbability(counter.probs[i], fmt) + '</span>' +
          '</div>';
      }
      tableHtml += '</div>';
      details.innerHTML = tableHtml;
      card.appendChild(details);

      const warnEl = document.createElement('div');
      warnEl.className = 'counter-warn-text js-counter-warn hidden';
      card.appendChild(warnEl);

      els.countersContainer.appendChild(card);
    });
  }

  function refreshCounterStatsInPlace(result) {
    const machine = appState.currentMachine;
    const state = appState.currentState;
    if (!machine || !state) return;

    const warnMap = {};
    (result.warnings || []).forEach(function (w) {
      if (w.counterId) {
        warnMap[w.counterId] = w.message;
      }
    });

    const cards = els.countersContainer.querySelectorAll('.counter-card');
    cards.forEach(function (card) {
      const id = card.dataset.counterId;
      const counter = (machine.counters || []).find(function (c) {
        return c.id === id;
      });
      if (!counter) return;

      const hits = state.counters[id] || 0;
      const trials = getDenominatorValue(counter);
      const fmt = counter.displayFormat || 'fraction';

      const countEl = card.querySelector('.js-hit-count');
      const rateEl = card.querySelector('.js-hit-rate');
      const selfTrialEl = card.querySelector('.js-self-trial-val');
      const warnEl = card.querySelector('.js-counter-warn');

      if (countEl) countEl.textContent = String(hits);
      if (rateEl) rateEl.textContent = Engine.formatObservedRate(hits, trials, fmt);
      if (selfTrialEl) selfTrialEl.textContent = String(trials);

      if (warnMap[id]) {
        card.classList.add('has-warning');
        warnEl.textContent = '⚠ ' + warnMap[id];
        warnEl.classList.remove('hidden');
      } else {
        card.classList.remove('has-warning');
        warnEl.textContent = '';
        warnEl.classList.add('hidden');
      }
    });
  }

  function getScopeClass(scopeType) {
    if (scopeType === 'all') return 'scope-all';
    if (scopeType === 'bonus') return 'scope-bonus';
    if (scopeType === 'at') return 'scope-at';
    return 'scope-normal';
  }

  function formatPrefixedLabelHtml(label) {
    const match = String(label).match(/^(\[[^\]]+\])\s*(.*)$/);
    if (!match) {
      return escapeHtml(label);
    }
    return '<span class="prefix-tag">' + escapeHtml(match[1]) + '</span> ' + escapeHtml(match[2]);
  }

  /* ===== 確定・否定系チップ描画 ===== */
  function renderConfirmations() {
    const machine = appState.currentMachine;
    const state = appState.currentState;
    els.confirmationsContainer.innerHTML = '';

    (machine.confirmations || []).forEach(function (conf) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = Boolean(state.confirmations[conf.id]);
      btn.className = 'conf-chip' + (isActive ? ' active' : '');
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      btn.dataset.confId = conf.id;
      btn.innerHTML = '<span class="conf-chip-text">' + formatPrefixedLabelHtml(conf.label) + '</span>';

      btn.addEventListener('click', function () {
        const next = !state.confirmations[conf.id];
        state.confirmations[conf.id] = next;
        btn.classList.toggle('active', next);
        btn.setAttribute('aria-pressed', next ? 'true' : 'false');
        saveMachineState();
        updateInferenceAndDashboard();
      });

      els.confirmationsContainer.appendChild(btn);
    });
  }

  /* ===== 示唆系カウンター描画 ===== */
  function renderHints() {
    const machine = appState.currentMachine;
    const state = appState.currentState;
    els.hintsContainer.innerHTML = '';

    (machine.hints || []).forEach(function (hint) {
      const row = document.createElement('div');
      row.className = 'hint-row';

      const info = document.createElement('div');
      info.className = 'hint-info';
      const label = document.createElement('div');
      label.className = 'hint-label';
      label.innerHTML = formatPrefixedLabelHtml(hint.label);
      info.appendChild(label);

      const controls = document.createElement('div');
      controls.className = 'hint-count-wrap';

      const countSpan = document.createElement('span');
      const currentVal = state.hints[hint.id] || 0;
      countSpan.className = 'hint-count' + (currentVal === 0 ? ' is-zero' : '');
      countSpan.textContent = String(currentVal);

      const minusBtn = document.createElement('button');
      minusBtn.type = 'button';
      minusBtn.className = 'btn-hint btn-hint-minus';
      minusBtn.textContent = '-1';
      minusBtn.setAttribute('aria-label', hint.label + 'を1減らす');
      minusBtn.addEventListener('click', function () {
        const next = Math.max(0, (state.hints[hint.id] || 0) - 1);
        state.hints[hint.id] = next;
        countSpan.textContent = String(next);
        countSpan.classList.toggle('is-zero', next === 0);
        saveMachineState();
        updateInferenceAndDashboard();
      });

      const plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'btn-hint btn-hint-plus';
      plusBtn.textContent = '+1';
      plusBtn.setAttribute('aria-label', hint.label + 'を1増やす');
      plusBtn.addEventListener('click', function () {
        const next = (state.hints[hint.id] || 0) + 1;
        state.hints[hint.id] = next;
        countSpan.textContent = String(next);
        countSpan.classList.toggle('is-zero', next === 0);
        saveMachineState();
        updateInferenceAndDashboard();
      });

      controls.appendChild(minusBtn);
      controls.appendChild(countSpan);
      controls.appendChild(plusBtn);

      row.appendChild(info);
      row.appendChild(controls);
      els.hintsContainer.appendChild(row);
    });
  }

  /* ===== 機種メモ＆外部参照リンク（攻略＋公式）＆有益情報メモ描画 ===== */
  function renderReferenceLink() {
    if (!els.referenceBar || !els.referenceLink) return;
    const machine = appState.currentMachine;
    const refUrl = machine && machine.referenceUrl;
    const refSite = (machine && machine.referenceSiteName) || '攻略サイト';
    const offUrl = machine && machine.officialUrl;
    const offSite = (machine && machine.officialSiteName) || '公式';

    const hasRef = Boolean(refUrl && /^https?:\/\//i.test(refUrl));
    const hasOff = Boolean(offUrl && /^https?:\/\//i.test(offUrl));

    if (hasRef) {
      els.referenceLink.setAttribute('href', refUrl);
      els.referenceLink.setAttribute('target', '_blank');
      els.referenceLink.setAttribute('rel', 'noopener noreferrer');
      els.referenceLink.textContent = refSite + ' ↗';
      els.referenceLink.classList.remove('hidden');
    } else {
      els.referenceLink.classList.add('hidden');
    }

    if (els.officialLink) {
      if (hasOff) {
        els.officialLink.setAttribute('href', offUrl);
        els.officialLink.setAttribute('target', '_blank');
        els.officialLink.setAttribute('rel', 'noopener noreferrer');
        els.officialLink.textContent = offSite + ' ↗';
        els.officialLink.classList.remove('hidden');
      } else {
        els.officialLink.classList.add('hidden');
      }
    }

    els.referenceBar.classList.toggle('hidden', !hasRef && !hasOff);
  }

  function getUsefulTagClass(tag) {
    const t = String(tag || '');
    if (t.indexOf('開発') !== -1 || t.indexOf('公式') !== -1) return 'tag-dev';
    if (t.indexOf('注意') !== -1) return 'tag-warn';
    if (t.indexOf('朝イチ') !== -1 || t.indexOf('リセット') !== -1) return 'tag-reset';
    return '';
  }

  function renderUsefulNotes() {
    if (!els.usefulNotesList) return;
    const machine = appState.currentMachine;
    const updatedAt = (machine && machine.updatedAt) || (appState.indexData && appState.indexData.updatedAt) || '2026-12-08';

    if (els.usefulNotesUpdated) {
      els.usefulNotesUpdated.textContent = '最終更新: ' + updatedAt;
    }
    if (els.usefulNotesMachine) {
      els.usefulNotesMachine.textContent = machine ? machine.name + '（' + machine.maker + '）' : '';
    }

    els.usefulNotesList.innerHTML = '';
    const notes = (machine && Array.isArray(machine.usefulNotes)) ? machine.usefulNotes : [];
    if (notes.length === 0) {
      els.usefulNotesList.innerHTML =
        '<div class="useful-note-card"><p class="useful-note-body">この機種の有益情報メモは準備中です。</p></div>';
      return;
    }

    notes.forEach(function (item) {
      const card = document.createElement('article');
      card.className = 'useful-note-card';
      const tagClass = getUsefulTagClass(item.tag);
      card.innerHTML =
        '<div class="useful-note-head">' +
          '<span class="useful-note-tag ' + tagClass + '">' + escapeHtml(item.tag || 'メモ') + '</span>' +
          '<h3 class="useful-note-title">' + escapeHtml(item.title || '') + '</h3>' +
        '</div>' +
        '<p class="useful-note-body">' + escapeHtml(item.body || '') + '</p>';
      els.usefulNotesList.appendChild(card);
    });
  }

  function renderChangelog() {
    if (!els.changelogReleases || !els.changelogStatusList || !els.changelogDevMemos) return;
    const data = appState.changelogData;

    if (els.changelogVersionBadge) {
      const ver = (data && data.currentVersion) || (appState.indexData && appState.indexData.version) || '1.5.0';
      const upd = (data && data.updatedAt) || (appState.indexData && appState.indexData.updatedAt) || '2026-12-16';
      els.changelogVersionBadge.textContent = 'v' + ver + ' / ' + upd;
    }

    // 1. バージョン履歴
    els.changelogReleases.innerHTML = '';
    const releases = (data && Array.isArray(data.releases)) ? data.releases : [];
    releases.forEach(function (rel) {
      const card = document.createElement('article');
      card.className = 'release-card';
      const itemsHtml = (rel.items || []).map(function (line) {
        return '<li>' + escapeHtml(line) + '</li>';
      }).join('');
      const tagClass = rel.tag === '大型更新' ? 'tag-reset' : (rel.tag === '機能追加' ? 'tag-dev' : '');
      card.innerHTML =
        '<div class="release-head">' +
          '<span class="release-ver">' + escapeHtml(rel.version || '') + '</span>' +
          '<span class="useful-note-tag ' + tagClass + '">' + escapeHtml(rel.tag || '更新') + '</span>' +
          '<span class="release-date">' + escapeHtml(rel.date || '') + '</span>' +
        '</div>' +
        '<p class="release-title">' + escapeHtml(rel.title || '') + '</p>' +
        '<ul class="release-items">' + itemsHtml + '</ul>';
      els.changelogReleases.appendChild(card);
    });

    // 2. 全8機種の解析反映状況
    els.changelogStatusList.innerHTML = '';
    const statusMap = {};
    ((data && data.analysisStatus) || []).forEach(function (s) {
      statusMap[s.id] = s;
    });
    (appState.indexList || []).forEach(function (m) {
      const st = statusMap[m.id] || {};
      const row = document.createElement('div');
      row.className = 'status-row';
      const isPro = m.tier === 'pro';
      row.innerHTML =
        '<div class="status-row-top">' +
          '<span class="status-machine-name">' + escapeHtml(m.shortName || m.name) + '</span>' +
          '<div class="status-badges">' +
            '<span class="tier-pill ' + (isPro ? 'tier-pill-pro' : 'tier-pill-free') + '">' + (isPro ? 'PRO' : 'FREE') + '</span>' +
            '<span class="status-state-pill">' + escapeHtml(st.status || '反映済') + '</span>' +
          '</div>' +
        '</div>' +
        '<p class="status-detail">' + escapeHtml(st.detail || ('更新日: ' + (m.updatedAt || '-'))) + '</p>';
      els.changelogStatusList.appendChild(row);
    });

    // 3. 開発者メモ・今後の予定
    els.changelogDevMemos.innerHTML = '';
    const memos = (data && Array.isArray(data.devMemos)) ? data.devMemos : [];
    memos.forEach(function (memo) {
      const card = document.createElement('article');
      card.className = 'useful-note-card';
      const tagClass = getUsefulTagClass(memo.tag);
      card.innerHTML =
        '<div class="useful-note-head">' +
          '<span class="useful-note-tag ' + tagClass + '">' + escapeHtml(memo.tag || 'メモ') + '</span>' +
          '<h4 class="useful-note-title">' + escapeHtml(memo.title || '') + '</h4>' +
        '</div>' +
        '<p class="useful-note-body">' + escapeHtml(memo.body || '') + '</p>';
      els.changelogDevMemos.appendChild(card);
    });
  }

  function applyActiveMode() {
    const isJudge = appState.activeMode === 'judge';
    const isNotes = appState.activeMode === 'notes';
    const isChangelog = appState.activeMode === 'changelog';
    els.modeTabs.forEach(function (tab) {
      const active = tab.dataset.mode === appState.activeMode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (els.priorControls) els.priorControls.classList.toggle('hidden', !isJudge);
    if (els.dashboard) els.dashboard.classList.toggle('hidden', !isJudge);
    if (els.judgeView) els.judgeView.classList.toggle('hidden', !isJudge);
    if (els.usefulNotesView) els.usefulNotesView.classList.toggle('hidden', !isNotes);
    if (els.changelogView) els.changelogView.classList.toggle('hidden', !isChangelog);
  }

  function renderNotes() {
    const machine = appState.currentMachine;
    els.machineMeta.textContent = machine.maker + ' / 導入:' + machine.releaseDate;
    els.machineNotes.textContent = machine.notes || '';
    renderReferenceLink();
    renderUsefulNotes();

    const updatedAt = (appState.indexData && appState.indexData.updatedAt) || machine.updatedAt || '2026-12-16';
    if (els.dataUpdatedText) {
      els.dataUpdatedText.textContent = '解析データ更新日: ' + updatedAt + '（最新解析反映済）';
    }
  }

  function renderAll() {
    renderBaseTrials();
    renderCategoryTabs();
    renderCounters();
    renderConfirmations();
    renderHints();
    renderNotes();
    updateInferenceAndDashboard();
  }

  /* ===== 結果テキストコピー（URL・ハッシュタグ拡散導線付き） ===== */
  function buildShareText() {
    const m = appState.currentMachine;
    const s = appState.currentState;
    const r = appState.lastResult;
    if (!m || !s || !r) return '';

    const preset = Engine.PRIOR_PRESETS[appState.priorMode] || Engine.PRIOR_PRESETS.even;
    const lines = [];
    lines.push('【' + m.name + ' 設定判別結果】');
    lines.push('事前分布: ' + preset.label);

    const trialParts = (m.baseTrials || []).map(function (t) {
      return t.shortLabel + ':' + (s.baseTrials[t.id] || 0) + 'G';
    });
    if (trialParts.length > 0) {
      lines.push(trialParts.join(' / '));
    }

    lines.push('');
    lines.push('■ 設定期待度');
    for (let i = 0; i < 6; i++) {
      const tag = r.excluded[i] ? ' (除外)' : (r.topSettings.indexOf(i + 1) !== -1 ? ' ★' : '');
      lines.push('設定' + (i + 1) + ': ' + r.probabilities[i].toFixed(1) + '%' + tag);
    }
    lines.push('設定4以上合算: ' + r.highSettingProb.toFixed(1) + '% / 偶数設定: ' + r.evenOdd.even.toFixed(1) + '%');

    const activeCounters = (m.counters || []).filter(function (c) {
      return (s.counters[c.id] || 0) > 0 || (c.denominatorType === 'selfTrials' && (s.counterTrials[c.id] || 0) > 0);
    });
    if (activeCounters.length > 0) {
      lines.push('');
      lines.push('■ 実戦データ');
      activeCounters.forEach(function (c) {
        const hits = s.counters[c.id] || 0;
        const trials = getDenominatorValue(c);
        const rate = Engine.formatObservedRate(hits, trials, c.displayFormat || 'fraction');
        lines.push('・' + c.label + ': ' + hits + '回 (' + rate + ')');
      });
    }

    const activeConfs = (m.confirmations || []).filter(function (cf) {
      return Boolean(s.confirmations[cf.id]);
    });
    if (activeConfs.length > 0) {
      lines.push('');
      lines.push('■ 確定・否定系');
      activeConfs.forEach(function (cf) {
        lines.push('・' + cf.label);
      });
    }

    const activeHints = (m.hints || []).filter(function (h) {
      return (s.hints[h.id] || 0) > 0;
    });
    if (activeHints.length > 0) {
      lines.push('');
      lines.push('■ 示唆系');
      activeHints.forEach(function (h) {
        lines.push('・' + h.label + ': ' + s.hints[h.id] + '回');
      });
    }

    // 拡散導線（HTTP/HTTPS環境ではURLを自動付与、file://環境ではURL行を省略）
    lines.push('');
    const proto = window.location && window.location.protocol;
    if (proto === 'http:' || proto === 'https:') {
      lines.push(window.location.origin + window.location.pathname);
    }
    lines.push('#スマスロ設定判別');

    return lines.join('\n');
  }

  async function copyResultToClipboard() {
    const text = buildShareText();
    if (!text) return;
    appState.lastShareText = text;
    els.copyResultBtn.dataset.lastCopied = text;

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('判別結果をクリップボードにコピーしました');
    } catch (_) {
      showToast('コピーに失敗しました（ブラウザ権限を確認してください）');
    }
  }

  /* ===== ユーティリティ ===== */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ===== イベント初期化 ===== */
  function bindGlobalEvents() {
    els.machineSelect.addEventListener('change', function () {
      loadMachine(els.machineSelect.value);
    });

    els.modeTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        const nextMode = tab.dataset.mode;
        if (nextMode !== 'judge' && nextMode !== 'notes' && nextMode !== 'changelog') return;
        appState.activeMode = nextMode;
        applyActiveMode();
      });
    });

    if (els.footerChangelogBtn) {
      els.footerChangelogBtn.addEventListener('click', function () {
        appState.activeMode = 'changelog';
        applyActiveMode();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    els.priorBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const mode = btn.dataset.prior;
        if (!Engine.PRIOR_PRESETS[mode]) return;
        appState.priorMode = mode;
        els.priorBtns.forEach(function (b) {
          b.classList.toggle('active', b.dataset.prior === mode);
        });
        savePrefs();
        updateInferenceAndDashboard();
      });
    });

    els.copyResultBtn.addEventListener('click', copyResultToClipboard);

    els.toggleDashboardBtn.addEventListener('click', function () {
      const collapsed = els.dashboard.classList.toggle('is-collapsed');
      els.toggleDashboardBtn.textContent = collapsed ? '▼' : '▲';
      els.toggleDashboardBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      els.toggleDashboardBtn.setAttribute('aria-label', collapsed ? 'グラフを展開する' : 'グラフを折りたたむ');
    });

    // Pro認証モーダル関連
    if (els.proStatusBtn) {
      els.proStatusBtn.addEventListener('click', function () {
        if (isProUnlocked()) {
          showToast('Pro版 認証済（全8機種解放・広告非表示）');
        } else {
          openProModal(null);
        }
      });
    }

    if (els.monetizationUnlockBtn) {
      els.monetizationUnlockBtn.addEventListener('click', function () {
        openProModal(null);
      });
    }

    if (els.proForm) {
      els.proForm.addEventListener('submit', function (e) {
        e.preventDefault();
        attemptProUnlock();
      });
    }

    if (els.proPasscodeInput) {
      els.proPasscodeInput.addEventListener('input', function () {
        const digits = els.proPasscodeInput.value.replace(/[^0-9]/g, '').slice(0, 4);
        if (els.proPasscodeInput.value !== digits) {
          els.proPasscodeInput.value = digits;
        }
        if (digits.length > 0) {
          els.proPasscodeInput.classList.remove('is-error');
          els.proPasscodeError.classList.add('hidden');
        }
        if (digits.length === 4) {
          attemptProUnlock();
        }
      });
    }

    if (els.proCancelBtn) {
      els.proCancelBtn.addEventListener('click', closeProModal);
    }

    if (els.proModal) {
      els.proModal.addEventListener('click', function (e) {
        if (e.target === els.proModal) closeProModal();
      });
    }

    // 使い方・FAQモーダル関連
    function openFaqModal() {
      if (els.faqModal) els.faqModal.classList.remove('hidden');
    }

    function closeFaqModal() {
      if (els.faqModal) els.faqModal.classList.add('hidden');
    }

    if (els.faqBtn) els.faqBtn.addEventListener('click', openFaqModal);
    if (els.faqCloseX) els.faqCloseX.addEventListener('click', closeFaqModal);
    if (els.faqCloseBtn) els.faqCloseBtn.addEventListener('click', closeFaqModal);
    if (els.faqModal) {
      els.faqModal.addEventListener('click', function (e) {
        if (e.target === els.faqModal) closeFaqModal();
      });
    }

    // リセットモーダル関連
    els.resetBtn.addEventListener('click', function () {
      els.resetModal.classList.remove('hidden');
    });

    els.resetCancelBtn.addEventListener('click', function () {
      els.resetModal.classList.add('hidden');
    });

    els.resetModal.addEventListener('click', function (e) {
      if (e.target === els.resetModal) {
        els.resetModal.classList.add('hidden');
      }
    });

    els.resetConfirmBtn.addEventListener('click', function () {
      if (appState.currentMachine) {
        appState.currentState = createEmptyMachineState(appState.currentMachine);
        saveMachineState();
        renderAll();
        showToast(appState.currentMachine.shortName + ' のデータをリセットしました');
      }
      els.resetModal.classList.add('hidden');
    });
  }

  /* ===== アプリ起動 ===== */
  async function init() {
    setupPasscodeGate();
    configureGuideLinks();
    initDashboardBars();
    bindGlobalEvents();
    applyActiveMode();

    const prefs = loadPrefs();
    if (prefs.priorMode && Engine.PRIOR_PRESETS[prefs.priorMode]) {
      appState.priorMode = prefs.priorMode;
      els.priorBtns.forEach(function (b) {
        b.classList.toggle('active', b.dataset.prior === appState.priorMode);
      });
    }

    try {
      const embedded = getEmbeddedData();
      const indexData = embedded && embedded.index
        ? embedded.index
        : await fetchJson('data/machines.json', DATA_CACHE_VERSION);
      appState.indexData = indexData;
      appState.indexList = indexData.machines || [];

      if (appState.indexList.length === 0) {
        throw new Error('機種一覧が空です');
      }

      // 更新履歴・開発メモJSONを読み込み（失敗してもアプリ本体は継続）
      try {
        appState.changelogData = embedded && embedded.changelog
          ? embedded.changelog
          : await fetchJson('data/changelog.json', DATA_CACHE_VERSION);
      } catch (_) {
        appState.changelogData = null;
      }

      applyProUiState();
      renderChangelog();

      // 前回選択機種が利用可能（無料またはPro認証済）なら復元、ロック中なら先頭の無料機種へフォールバック
      const savedEntry = appState.indexList.find(function (m) {
        return m.id === prefs.lastMachineId;
      });
      const firstAccessible = appState.indexList.find(function (m) {
        return !isMachineLocked(m);
      }) || appState.indexList[0];

      const initialId = (savedEntry && !isMachineLocked(savedEntry))
        ? savedEntry.id
        : firstAccessible.id;

      await loadMachine(initialId);
    } catch (err) {
      els.statusMessage.textContent =
        '初期化エラー: ' + err.message +
        '（ローカルHTTPサーバー経由、またはオフライン単一HTML版でアクセスしてください）';
      els.statusMessage.classList.remove('hidden');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
