# AGENTS.md — UNIRK

## 1. 共通規約の参照

- `../ankred-handler-one/README/agents.md`（ローカル並列配置時のみ参照）
- `../ankred-handler-one/README/common.md`（ローカル並列配置時のみ参照）
- `../ankred-handler-one/README/web-svelte.md`（ローカル並列配置時のみ参照）

---

## 2. プロジェクト概要とディレクトリ構成

**UNIRK** は、あらゆる個人情報を一元管理するローカルファースト・ライフ＆タスク管理 PWA です（Svelte 5 + TypeScript + Vite + Dexie + BeerCSS v5、ライセンス: `GPL-3.0-only`）。

- `README.md`: 利用者向けガイド（アプリ内蔵表示元）
- `src/core/`: 厳格な型定義（`types.ts`）、仕事モード判定・フィルタ・検索・期限通知（`privacyFilter.ts`）、サブスク月額／年額換算（`subscriptionCalc.ts`）、JSON バックアップ＆バリデーション（`backup.ts`）、初期シード（`seedData.ts`）、Dexie `"unirk-db"` v2 定義（`db.ts`）、仕事モード解除保護（`workModeLock.ts`, `workModePasskey.ts`）
- `src/states/`: Svelte 5 Runes 状態管理（`unirkState.svelte.ts`）。UI には仕事モードフィルタ通過後の `$derived` 値のみを公開し、すべての永続化境界で `$state.snapshot()` を適用する
- `src/components/`: 汎用 UI 部品（`BarHeader.svelte`, `DialogItemEditor.svelte`, `DialogWorkModeUnlock.svelte`）
- `src/views/`: 画面単位コンポーネント（`Dashboard.svelte`, `Items.svelte`, `Settings.svelte`）
- `public/`: Cloudflare Pages 配信用 CSP・セキュリティヘッダ（`_headers`）および PWA アイコン（`icons/`）

---

## 3. 固有セキュリティ・プライバシー不変条件

- **仕事モード（Work-mode Privacy Filter）の完全データ遮断・DOM アンマウント**:
  - `localStorage` キー `"unirk:work-mode"` により初期描画前から同期判定し、リロード時に私的アイテムを一瞬も描画しないこと。`storage` イベントで他タブにも即時連動させること。
  - 仕事モード ON 中は、`visibility !== "work"` のアイテムだけでなく、非 `work` タグおよび非 `isWorkSafe` コンテキスト（未解決の孤立 ID 含む）に紐づくアイテム・タグ候補・コンテキスト自体を、一覧・件数・サブスク合計金額・全文検索・期限通知のすべてからデータフィルタ層で完全に除外すること（CSS 非表示禁止）。
  - 仕事モード ON 切替時およびモーダル閉鎖時は、編集フォームの `draft`・検索語 `searchQuery`・バックアップ生 JSON テキストを即時初期化し、`{#if ...}` によりフォーム DOM を完全にアンマウントすること。
- **仕事モード解除保護・操作ガード・入力境界検証**:
  - 仕事モード OFF への解除時は、解除 PIN または `ank.red` 共通パスキーが設定されている場合に認証検証を必須とすること。PIN 検証は 5 回連続失敗で 60 秒間ロックアウトし、ロックアウト状態は `localStorage` を使わず IndexedDB（Dexie `securityStates`）へ永続化すること。`Alt+W` は `event.repeat` を無視すること。
  - 仕事モード ON 中の更新・削除操作は現在可視なアイテム ID のみに制限し、非仕事タグ／非安全コンテキスト削除やデモデータ投入によって秘匿アイテムが仕事モード可視へ誤昇格しないこと。
  - `tag.colorHex` / `settings.themeColor` は `/^#[0-9a-fA-F]{6}$/`、外部リンク（`cancelUrl` / `addressOrUrl`）は `https:` / `http:` スキームのみ許可し、CSP（`public/_headers`）で外部通信を遮断すること。

---

## 4. 検証ゲート

- 整形・設定／CSS 自動ソート: `bun run fmt`
- 静的解析・型・フォーマット検査: `bun run check`
- 単体テスト: `bun test`
- 本番ビルド検証: `bun run build`
- UI 変更時は `chrome-devtools` MCP で PC（`1280×800`）・モバイル（`390×844`）・テーマ切替・仕事モード DOM 完全破棄・コンソールエラー／404／CSP 違反ゼロを実測確認すること。
