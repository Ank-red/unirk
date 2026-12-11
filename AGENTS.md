# AGENTS.md — UNIRK

## 1. 共通規約の参照（作業開始前に必読）

本リポジトリでは、ワークスペース先頭の共通フォルダ `ankred-handler-one`（並列パス `../ankred-handler-one/`）の以下ルールを適用する。
※個別ルールと競合する場合は、本ファイルおよび本リポジトリ内の仕様書を優先する。

- 行動・運用ルール: `../ankred-handler-one/COMMON_AGENTS.md`（ローカル並列配置時のみ参照）
- 共通コーディング規約: `../ankred-handler-one/standards/common.md`（ローカル並列配置時のみ参照）
- 適用スタック規約: `../ankred-handler-one/standards/stack-svelte-ts.md`（ローカル並列配置時のみ参照）

※横断的な仕様変更・共通化が必要な場合はユーザーへ報告すること。単体リポジトリのみを開いており `../ankred-handler-one/` が存在しない場合は、本ファイルと [`README/DEVELOPMENT.md`](./README/DEVELOPMENT.md) および [`README/CODING_STANDARDS.md`](./README/CODING_STANDARDS.md) に従って作業すること。

## 2. プロジェクト概要・固有ドキュメント

**UNIRK** — あらゆる個人情報を一元管理するローカルファースト・ライフ＆タスク管理 PWA（ライセンス: `GPL-3.0-only`）

- エンドユーザー向けガイド（アプリ内蔵元）: [`README.md`](./README.md)
- 開発ガイド・ビルド／CSP／E2EE 契約／リリース手順: [`README/DEVELOPMENT.md`](./README/DEVELOPMENT.md)
- 固有コーディング規約: [`README/CODING_STANDARDS.md`](./README/CODING_STANDARDS.md)
- 更新履歴: [`README/CHANGELOG.md`](./README/CHANGELOG.md)

## 3. 進行教義・ブランチ／開発環境ルール

- **1 変更 1 ブランチ 1 PR（`prime` 直コミット／直 push 禁止）**:
  - 機能追加・バグ修正・セキュリティ硬化・規約更新を問わず、`prime` ブランチへの直接コミット／push を禁止する。必ず目的別ブランチ（`add/*`, `change/*`, `fix/*`, `remove/*`, `dev/*`）を切り、全検証ゲート通過後に `gh pr create --base prime` で PR を提出する。
- **平易な日本語コミット規約**:
  - `Add:` / `Change:` / `Fix:` / `Remove:` の 1 行目には関数名・ファイル名・技術専門用語（CSP / Proxy / IndexedDB / PBKDF2 等）を一切書かず、使う人から見た変化を平易な日本語で記述する。
  - 接頭辞は `Add:`（追加）/ `Change:`（変更）/ `Fix:`（修正）/ `Remove:`（削除）/ `Dev:` の 5 種のみとし、使う人から見た変化で選ぶ。
  - 裏方実装・CI・規約整備・依存更新・バージョン更新など、使う人から見た挙動が変わらない変更はすべて `Dev:` とする。
- **出荷配備（Release-Gated Deploy）原則**:
  - `prime` マージだけでは本番環境を自動更新せず、安定版タグ（`vX.Y.Z`）連動の本番デプロイおよび Preview 環境分離を維持する。
- **Worktree による区画分離（`.worktrees/`）**:
  - リポジトリ内で並列作業を行う場合は `.worktrees/<branch>`（`.gitignore` 対象）で物理ディレクトリを分離し、割り当てられたファイル境界契約を厳守する。
- **Bun ランタイム固定（`bun --bun`）**:
  - CI や Node.js 同居環境での誤起動を防ぐため、`vite` や `svelte-check` 等のフロントエンドコマンドは `bun --bun` 前提で運用する。
- **Svelte 5 Proxy 境界での `$state.snapshot()` 必須化**:
  - `$state` 由来の Proxy オブジェクト／配列を `structuredClone()`・IndexedDB（Dexie `put` / `add` / `bulkPut`）・`postMessage()` 等へ渡す直前は、必ず `$state.snapshot()` でプレーン値へ変換すること（実ブラウザ `DataCloneError` 防止）。
- **Public リポジトリの GPL 境界厳守**:
  - Private リポジトリ内のコードやスクリプトを `import`・実行してはならない。公開ドキュメントから `../ankred-handler-one/` に言及する場合は 404 リンク切れ防止のため必ず非リンクのインラインコード表記を用いること。

## 4. 固有セキュリティ・プライバシー不変条件

- **仕事モード（Work-mode Privacy Filter）の DOM 完全防諜**:
  - `localStorage` キー `"unirk:work-mode"` により初期描画前から同期判定し、リロード時に私的アイテムを一瞬も描画しないこと。
  - 仕事モード ON 中は、`visibility !== "work"` のアイテムだけでなく、非 `work` タグおよび非 `isWorkSafe` コンテキスト（未解決の孤立 ID 含む）に紐づくアイテム・タグ候補・コンテキスト自体を、一覧・件数・サブスク合計金額・全文検索・期限通知のすべてからデータフィルタ層で完全に除外すること（CSS 非表示禁止）。
  - 仕事モード ON 切替時およびモーダル閉鎖時は、編集フォームの `draft`・検索語 `searchQuery`・バックアップ生 JSON テキストを即時初期化し、`{#if ...}` によりフォーム DOM を完全にアンマウントすること。
  - **MoneyKeeper 財務サマリーウィジェット（`ankred-e2ee-summary-v1`）の仕事モード時完全破棄**: 仕事モード ON 中は財務サマリーウィジェットを DOM から完全にアンマウントし、メモリ上の復号済み財務データも即座に破棄すること。
- **仕事モード解除保護・状態操作ガード・境界検証**:
  - 仕事モード OFF への解除時は、解除 PIN または `ank.red` 共通パスキーが設定されている場合に認証検証を必須とすること。PIN 検証は 5 回連続失敗で 60 秒間ロックアウトし、ロックアウト状態は `localStorage` を使用せず IndexedDB（Dexie）へ永続化すること。`Alt+W` は `event.repeat` を無視し、他タブからの `storage` イベントにも即時同期すること。
  - 仕事モード ON 中の更新・削除操作は現在可視なアイテム ID のみに制限し、非仕事タグ／非安全コンテキスト削除やデモデータ投入によって秘匿アイテムが仕事モード可視へ誤昇格しないこと。
  - `tag.colorHex` / `settings.themeColor` は `/^#[0-9a-fA-F]{6}$/`、外部リンク（`cancelUrl` / `addressOrUrl`）は `https:` / `http:` スキームのみ許可し、CSP（`public/_headers`）で外部通信を遮断すること。

## 5. 検証ゲート（完了報告前に必須実行）

変更を行ったら、完了報告・PR 提出前に以下すべてがエラー・警告ゼロで通過することを確認する：

1. **型・構文・フォーマットチェック**: `bun run check`（CI 同等検証: `bun run check:ci`）
2. **ユニットテスト**: `bun test`
3. **本番ビルド確認**: `bun run build`
4. **UI 変更時の `chrome-devtools` MCP 実測検収**:
   - Svelte / CSS 等の UI を変更した場合は、ローカル開発／プレビューサーバーを起動し、`chrome-devtools` MCP（`bunx` 構成・単体直列実行）で PC 幅（`1280×800`）・モバイル幅（`390×844`）のレイアウト崩れ・ライト／ダークテーマ切替・仕事モード DOM 完全破棄・コンソールエラー／404／CSP 違反ゼロを実測確認し、完了後にサーバープロセスを終了すること（利用できない環境ではその旨を PR に明記する）。
