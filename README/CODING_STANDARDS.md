# UNIRK 固有コーディング規約

本プロジェクトに固有のディレクトリ構成と設計ルールを定めます。

## 適用する共通規約

共通の運用ルールおよび各技術スタックの基本原則は、以下を参照してください：

- 全プロジェクト共通規約: [`../ankred-handler-one/standards/common.md`](../ankred-handler-one/standards/common.md)
- Svelte 5 / TypeScript / Vite / BeerCSS 規約: [`../ankred-handler-one/standards/stack-svelte-ts.md`](../ankred-handler-one/standards/stack-svelte-ts.md)

---

## 1. ディレクトリ構成と責務（UNIRK 固有）

- `src/core/`:
  - `types.ts`: 統一アイテム・タグ・コンテキスト・設定・バックアップの厳格な型定義（Discriminated Union）。
  - `privacyFilter.ts`: 仕事モード判定・`localStorage` 同期キャッシュ・アイテム／タグ／コンテキストフィルタ・検索・期限通知・ダッシュボード集計の純粋関数群。
  - `subscriptionCalc.ts`: サブスクリプションの月額／年額換算および合計金額算出の純粋関数群。
  - `backup.ts`: JSON バックアップのシリアライズおよび厳格バリデーション付きパーサー。
  - `seedData.ts`: 初期プリセットコンテキスト・デフォルト設定・デモサンプルデータ生成。
  - `db.ts`: Dexie（`"unirk-db"` v1）データベース定義とトランザクションを含む永続化処理。
- `src/states/`:
  - `unirkState.svelte.ts`: Svelte 5 Runes によるリアクティブ状態管理。UI コンポーネントには必ず仕事モードフィルタ通過後の `$derived` 値のみを公開する。
- `src/components/`:
  - `Header.svelte`: タイトル・仕事モードトグル・ナビゲーション・テーマ切替・新規作成ボタン。
  - `ItemEditorDialog.svelte`: 5 種別対応の作成・編集モーダル。
- `src/views/`:
  - `DashboardView.svelte`: 5 カテゴリサマリー・期限通知・ピン留め一覧。
  - `ItemsView.svelte`: 種別タブ・全文検索・タグ/コンテキスト絞込・ワンタップ状態更新。
  - `SettingsView.svelte`: コンテキスト/タグ管理・テーマ/動き軽減・JSON バックアップ＆復元・デモデータ投入/全消去。
- `tests/`: 純粋ロジック・仕事モード秘匿性・サブスク計算・バックアップ検証の単体テスト（`bun test`）。

---

## 2. 仕事モード（Work-mode Privacy Filter）実装規約

1. **CSS 非表示の禁止**: `display: none` 等の視覚隠蔽に頼らず、必ず `src/core/privacyFilter.ts` のデータフィルタ層と `UnirkState` の `$derived` 値でデータを遮断する。
2. **フェイルクローズ**: 仕事モード ON 時は、`visibility !== "work"` のアイテムに加え、非 `work` タグまたは非 `isWorkSafe` コンテキスト（あるいは未解決の孤立 ID）を 1 つでも含むアイテムを除外する。
3. **リロード時ゼロチラつき**: 初期状態 `workModeEnabled` は `localStorage.getItem("unirk:work-mode") === "1"` により同期初期化する。
4. **新規作成の安全既定値**: 仕事モード ON 中の新規アイテム作成では `visibility` の既定値を `"work"` に固定し、非公開タグ・非仕事コンテキストを選択させない。

---

## 3. IndexedDB スキーマ（Dexie `"unirk-db"` v1）

- `items`: `id, kind, visibility, pinned, archived, updatedAt, *tags, *contextIds`
- `tags`: `id, name, visibility`
- `contexts`: `id, sortOrder, isWorkSafe`
- `settings`: `id`（固定キー `"default"`）
