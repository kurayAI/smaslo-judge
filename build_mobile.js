#!/usr/bin/env node
/**
 * Android / ローカルファイル直開き（file:// / content://）向け
 * 完全オフライン単一HTMLビルドスクリプト
 *
 * 使い方:
 *   node build_mobile.js
 *
 * 出力:
 *   dist/smaslo-judge-mobile.html
 *   - css/style.css, js/engine.js, js/app.js, data/machines.json, data/machines/*.json をすべてインライン化
 *   - 自分専用ローカル利用のため REQUIRE_PASSCODE = false に切替済み
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST_DIR = path.join(ROOT, 'dist');
const OUTPUT_FILE = path.join(DIST_DIR, 'smaslo-judge-mobile.html');

function readUtf8(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function escapeForScriptTag(str) {
  return str.replace(/<\/(script)/gi, '<\\/$1');
}

function build() {
  const indexHtml = readUtf8('index.html');
  const styleCss = readUtf8('css/style.css');
  const engineJs = readUtf8('js/engine.js');
  const rawAppJs = readUtf8('js/app.js');

  // 自分専用オフライン版では全体ロックを無効化し、全機種解放（Pro認証済）状態にする
  const mobileAppJs = rawAppJs
    .replace(
      /const\s+REQUIRE_PASSCODE\s*=\s*(true|false)\s*;/,
      'const REQUIRE_PASSCODE = false;'
    )
    .replace(
      /const\s+FORCE_PRO_UNLOCKED\s*=\s*(true|false)\s*;/,
      'const FORCE_PRO_UNLOCKED = true;'
    );

  // 全機種インデックス＆全機種JSONを読み込んでバンドル
  const machinesIndex = JSON.parse(readUtf8('data/machines.json'));
  const machinesMap = {};
  const summaryRows = [];

  for (const entry of machinesIndex.machines || []) {
    const machineJson = JSON.parse(readUtf8(entry.file));
    machinesMap[entry.id] = machineJson;
    summaryRows.push({
      id: entry.id,
      name: machineJson.shortName || machineJson.name,
      counters: (machineJson.counters || []).length,
      confirmations: (machineJson.confirmations || []).length,
      hints: (machineJson.hints || []).length
    });
  }

  const changelogJson = fs.existsSync(path.join(ROOT, 'data/changelog.json'))
    ? JSON.parse(readUtf8('data/changelog.json'))
    : null;

  const embeddedPayload = {
    builtAt: new Date().toISOString(),
    offlineMode: true,
    index: machinesIndex,
    machines: machinesMap,
    changelog: changelogJson
  };

  let html = indexHtml;

  // 初期ロッククラスとオーバーレイをオフライン版では最初から解除状態へ
  html = html.replace('<body class="is-locked">', '<body>');
  html = html.replace(
    '<div id="passcode-overlay" class="passcode-overlay"',
    '<div id="passcode-overlay" class="passcode-overlay hidden"'
  );

  // CSSをインライン埋め込み
  html = html.replace(
    /<link\s+rel="stylesheet"\s+href="css\/style\.css"\s*\/?>/,
    () => '<style>\n' + styleCss + '\n  </style>'
  );

  // 外部スクリプト参照を、埋め込みJSON + engine.js + app.js のインラインスクリプトへ置換
  const inlineScripts = [
    '<script>',
    'window.SMASLO_EMBEDDED_DATA = ' + escapeForScriptTag(JSON.stringify(embeddedPayload)) + ';',
    '</script>',
    '<script>',
    escapeForScriptTag(engineJs),
    '</script>',
    '<script>',
    escapeForScriptTag(mobileAppJs),
    '</script>'
  ].join('\n  ');

  html = html.replace(
    /<script\s+defer\s+src="js\/engine\.js"><\/script>\s*<script\s+defer\s+src="js\/app\.js"><\/script>/,
    () => inlineScripts
  );

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, html, 'utf8');

  const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log('Built:', OUTPUT_FILE);
  console.log('Size:', sizeKb, 'KB');
  console.log('Machines bundled:', summaryRows.length);
  for (const row of summaryRows) {
    console.log(
      `  - ${row.id} (${row.name}): counters=${row.counters}, confirmations=${row.confirmations}, hints=${row.hints}`
    );
  }
}

build();
