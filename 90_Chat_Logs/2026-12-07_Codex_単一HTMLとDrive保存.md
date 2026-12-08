---
date: 2026-12-07
agent: Codex
project: smaslo-judge
status: completed
source_chat: Pixel 7 向け単一HTML生成とGoogleドライブ保存
---

# 要約

## ユーザーの目的と承認

既存の設定判別WebアプリをAndroid Chromeでローカル利用できる単一HTMLにし、Googleドライブのマイドライブへ保存する。対象案件内の生成物とマイドライブ直下の同名ファイルへの書込みが依頼された。他プロジェクトへの変更は禁止。

## 実測・記録で確認した事実

- 既存の `build_mobile.js` を `node build_mobile.js` で実行し、終了コード0。5機種をバンドルした。
- `dist/smaslo-judge-mobile.html` は101430バイト。埋め込み一覧5件、機種データ5件、欠損ID0件、`REQUIRE_PASSCODE = false`、外部CSS/JS参照なしを静的確認した。
- `G:/マイドライブ/smaslo-judge-mobile.html` へコピーした。コピー後のサイズは101430バイトで、生成物とSHA256が一致した（`3E2572CC651F6ED88D68740CED4B3C18672A9115328D0383549E840179EF221A`）。
- 再生成前の出力は `99_Handoff/evidence/2026-12-07_mobile_build/smaslo-judge-mobile.before.html` に退避した。SHA256は `D715886E4B0C3C681D15662A46AC8756C0DBFD0F46202ADA02F58F2115775B4A`。

## 変更したファイル・設定

- `dist/smaslo-judge-mobile.html` を既存ビルダーで再生成。
- `G:/マイドライブ/smaslo-judge-mobile.html` を新規コピー。
- 案件内に上記の退避ファイルと本チャットログを作成。コード・設定・他案件は変更していない。

## 未確認事項

- Googleドライブのクラウド側同期完了とPixel 7 Chromeの実機動作は未確認。

## 戻し方

案件内のHTMLは退避ファイルから戻せる。今回作ったDrive直下の同名ファイルは削除すれば保存前の状態に戻る。
