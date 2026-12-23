# AGENTS.md — UNIRK

## 1. 共通規約の参照

作業開始前に、ワークスペース並列配置の共通規約を確認してください（個別仕様と競合する場合は本ファイルおよび本リポジトリ内の仕様書を優先します）。

- 行動・運用ルール: `../ankred-handler-one/COMMON_AGENTS.md`（ローカル並列配置時のみ参照）
- 共通コーディング規約: `../ankred-handler-one/standards/common.md`（ローカル並列配置時のみ参照）
- 適用スタック規約: `../ankred-handler-one/standards/stack-svelte-ts.md`（ローカル並列配置時のみ参照）

※横断的な仕様変更・共通化が必要な場合は開発者へ報告すること。単体リポジトリのみを開いており `../ankred-handler-one/` が存在しない場合は、本ファイルおよび [`README/DEVELOPMENT.md`](./README/DEVELOPMENT.md)・[`README/CODING_STANDARDS.md`](./README/CODING_STANDARDS.md) に従って作業すること。

## 2. プロジェクト概要・開発運用

**UNIRK** — あらゆる個人情報を一元管理するローカルファースト・ライフ＆タスク管理 PWA（ライセンス: `GPL-3.0-only`）

- 主要ドキュメント: [`README.md`](./README.md)（エンドユーザー向け・アプリ内蔵元） / [`README/DEVELOPMENT.md`](./README/DEVELOPMENT.md) / [`README/CODING_STANDARDS.md`](./README/CODING_STANDARDS.md) / [`README/CHANGELOG.md`](./README/CHANGELOG.md)
- **ブランチ運用（`develop` 統合 → `prime` PR）**: `prime` への直接コミット／push は禁止。日常の開発・修正は `develop` へ集約し、全検証通過後に `origin/develop` へ push する。完成後に開発者の指示で `develop` → `prime` の Pull Request を発行する。
- **コミット規約**: プレフィックスは `Add:` / `Change:` / `Fix:` / `Remove:` / `Dev:` の 5 種のみ。前 4 種の 1 行目に関数名・ファイル名・技術専門用語（CSP / Proxy / IndexedDB / PBKDF2 等）を書かず、使う人から見た変化を平易な日本語で記述する。裏方変更はすべて `Dev:` とする。
- **出荷配備・Worktree**: `prime` マージだけでは本番環境を更新せず、安定版タグ（`vX.Y.Z`）連動の本番デプロイおよび Preview 分離を維持する。並列作業時は `.worktrees/<branch>`（`.gitignore` 対象）で物理分離する。
- **ランタイム・Svelte 5 境界**: フロントエンドコマンドは `bun --bun` 前提で実行する。`$state` 由来の Proxy オブジェクト／配列を `structuredClone()`・IndexedDB（Dexie `put` / `add` / `bulkPut`）・`postMessage()` 等へ渡す直前は、必ず `$state.snapshot()` でプレーン値へ変換すること（`DataCloneError` 防止）。
- **GPL 境界厳守**: Public リポジトリのため、Private リポジトリ内のコードやスクリプトを `import`・実行してはならない。公開ドキュメントから `../ankred-handler-one/` に言及する場合は 404 リンク切れ防止のため必ず非リンクのインラインコード表記を用いること。

## 3. 固有セキュリティ・プライバシー不変条件

- **仕事モード（Work-mode Privacy Filter）の完全データ遮断・DOM アンマウント**:
  - `localStorage` キー `"unirk:work-mode"` により初期描画前から同期判定し、リロード時に私的アイテムを一瞬も描画しないこと。
  - 仕事モード ON 中は、`visibility !== "work"` のアイテムだけでなく、非 `work` タグおよび非 `isWorkSafe` コンテキスト（未解決の孤立 ID 含む）に紐づくアイテム・タグ候補・コンテキスト自体を、一覧・件数・サブスク合計金額・全文検索・期限通知のすべてからデータフィルタ層で完全に除外すること（CSS 非表示禁止）。
  - 仕事モード ON 切替時およびモーダル閉鎖時は、編集フォームの `draft`・検索語 `searchQuery`・バックアップ生 JSON テキストを即時初期化し、`{#if ...}` によりフォーム DOM を完全にアンマウントすること。
- **仕事モード解除保護・操作ガード・入力境界検証**:
  - 仕事モード OFF への解除時は、解除 PIN または `ank.red` 共通パスキーが設定されている場合に認証検証を必須とすること。PIN 検証は 5 回連続失敗で 60 秒間ロックアウトし、ロックアウト状態は `localStorage` を使用せず IndexedDB（Dexie）へ永続化すること。`Alt+W` は `event.repeat` を無視し、他タブからの `storage` イベントにも即時同期すること。
  - 仕事モード ON 中の更新・削除操作は現在可視なアイテム ID のみに制限し、非仕事タグ／非安全コンテキスト削除やデモデータ投入によって秘匿アイテムが仕事モード可視へ誤昇格しないこと。
  - `tag.colorHex` / `settings.themeColor` は `/^#[0-9a-fA-F]{6}$/`、外部リンク（`cancelUrl` / `addressOrUrl`）は `https:` / `http:` スキームのみ許可し、CSP（`public/_headers`）で外部通信を遮断すること。

## 4. 検証ゲート

完了報告・PR 提出前に、以下すべてがエラー・警告ゼロで通過することを確認する：

1. **型・構文・フォーマットチェック**: `bun run check`
2. **ユニットテスト**: `bun test`
3. **本番ビルド確認**: `bun run build`
4. **UI 変更時の `chrome-devtools` MCP 実測検収**: Svelte / CSS 等の UI を変更した場合は、ローカル開発／プレビューサーバーを起動し、`chrome-devtools` MCP（`bunx` 構成・単体直列実行）で PC 幅（`1280×800`）・モバイル幅（`390×844`）のレイアウト崩れ・ライト／ダークテーマ切替・仕事モード DOM 完全破棄・コンソールエラー／404／CSP 違反ゼロを実測確認し、完了後にサーバープロセスを終了すること（利用できない環境ではその旨を PR に明記する）。
