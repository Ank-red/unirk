# AGENTS.md — UNIRK

## 1. 共通規約の参照（作業開始前に必読）

本リポジトリでは、ワークスペース先頭の共通フォルダ `ankred-handler-one`（並列パス `../ankred-handler-one/`）の以下ルールを適用する。
※個別ルールと競合する場合は、本ファイルおよび本リポジトリ内の仕様書を優先する。

- 行動・運用ルール: [`../ankred-handler-one/COMMON_AGENTS.md`](../ankred-handler-one/COMMON_AGENTS.md)
- 共通コーディング規約: [`../ankred-handler-one/standards/common.md`](../ankred-handler-one/standards/common.md)
- 適用スタック規約:
  - [`../ankred-handler-one/standards/stack-svelte-ts.md`](../ankred-handler-one/standards/stack-svelte-ts.md)

※本リポジトリ単体での実装は **Processor（Undertaker）** として進め、横断的な仕様変更・共通化が必要な場合は **Handler One（PM）**（またはユーザー）へ報告すること。単体リポジトリのみを開いており `../ankred-handler-one/` が存在しない場合は、本ファイルと [`README/CODING_STANDARDS.md`](./README/CODING_STANDARDS.md) に従って作業すること。

## 2. プロジェクト概要・固有ドキュメント

**UNIRK** — あらゆる個人情報を一元管理するローカルファースト・ライフ＆タスク管理 PWA

- 概要・開発コマンド: [`README.md`](./README.md)
- 固有コーディング規約: [`README/CODING_STANDARDS.md`](./README/CODING_STANDARDS.md)

## 3. 固有セキュリティ・プライバシー不変条件

- **仕事モード（Work-mode Privacy Filter）の絶対遵守**:
  - `localStorage` キー `"unirk:work-mode"` により初期描画前から同期判定し、リロード時に私的アイテムを一瞬も描画しないこと。
  - 仕事モード ON 中は、`visibility !== "work"` のアイテムだけでなく、非 `work` タグおよび非 `isWorkSafe` コンテキストに紐づくアイテム・タグ候補・コンテキスト自体を、一覧・件数・サブスク合計金額・全文検索・期限通知のすべてからデータフィルタ層で完全に除外すること（CSS 非表示禁止）。

## 4. 検証ゲート（完了報告前に必須実行）

コードを変更したら、完了報告前に以下がエラー・警告ゼロで通過することを確認する：

- 型・構文・フォーマットチェック: `bun run check`（CI 同等検証: `bun run check:ci`）
- ユニットテスト: `bun test`
- 本番ビルド確認: `bun run build`
