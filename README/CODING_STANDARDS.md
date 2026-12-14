# UNIRK 固有コーディング規約

本プロジェクトに固有のディレクトリ構成、実装ルール、仕事モード防諜不変条件、および検証基準を定めます。

## 適用する共通規約

共通の運用ルールおよび各技術スタックの基本原則は、以下を参照してください：

- 行動・運用ルール: `../ankred-handler-one/COMMON_AGENTS.md`（ローカル並列配置時のみ参照）
- 全プロジェクト共通規約: `../ankred-handler-one/standards/common.md`（ローカル並列配置時のみ参照）
- Svelte 5 / TypeScript / Vite / BeerCSS 規約: `../ankred-handler-one/standards/stack-svelte-ts.md`（ローカル並列配置時のみ参照）

---

## 1. ディレクトリ構成と責務（UNIRK 固有）

- `src/core/`:
  - `types.ts`: 統一アイテム・タグ・コンテキスト・設定・バックアップ・連携サマリーの厳格な型定義（Discriminated Union）。
  - `privacyFilter.ts`: 仕事モード判定・`localStorage` 同期キャッシュ・アイテム／タグ／コンテキストフィルタ・検索・期限通知・ダッシュボード集計の純粋関数群。
  - `subscriptionCalc.ts`: サブスクリプションの月額／年額換算・合計金額算出・請求日計算の純粋関数群。
  - `backup.ts`: JSON バックアップのシリアライズおよびサイズ上限・数値範囲・カラー／URL 厳格バリデーション付きパーサー。
  - `seedData.ts`: 初期プリセットコンテキスト・デフォルト設定・デモサンプルデータ生成。
  - `db.ts`: Dexie（`"unirk-db"`）データベース定義とトランザクションを含む永続化処理。
  - 仕事モード解除保護（PIN／`ank.red` 共通パスキー検証）および MoneyKeeper 財務サマリー E2EE 受信契約（`ankred-e2ee-summary-v1`）の純粋検証・復号ロジック。
- `src/states/`:
  - `unirkState.svelte.ts`: Svelte 5 Runes によるリアクティブ状態管理。UI コンポーネントには必ず仕事モードフィルタ通過後の `$derived` 値のみを公開し、すべての永続化境界で `$state.snapshot()` を適用する。
- `src/components/`:
  - `BarHeader.svelte`: タイトル・仕事モードトグル・ナビゲーション・テーマ切替・新規作成ボタン。
  - `DialogItemEditor.svelte`: 5 種別対応の作成・編集モーダル（閉鎖・仕事モード ON 時にフォーム DOM を完全アンマウント）。
  - `DialogWorkModeUnlock.svelte`: 仕事モード解除認証ダイアログ。
- `src/views/`:
  - `Dashboard.svelte`: 5 カテゴリサマリー・期限通知・ピン留め一覧・（通常モード限定）財務サマリーウィジェット。
  - `DashboardSummaryWidget.svelte`: ダッシュボード専用の MoneyKeeper 財務サマリーウィジェット。
  - `Items.svelte`: 種別タブ・全文検索・タグ／コンテキスト絞込・ワンタップ状態更新。
  - `Settings.svelte`: コンテキスト／タグ管理・解除保護設定・E2EE 連携設定・テーマ／動き軽減・JSON バックアップ＆復元・データメンテナンス・アプリ内蔵使い方ガイド。
- `public/`:
  - `_headers`: Cloudflare Pages 配信用の厳格な CSP・セキュリティヘッダ定義。
  - `icons/`: PWA アイコンアセット一式。
- `tests/`: 純粋ロジック・仕事モード防諜・解除保護・サブスク計算・バックアップ検証・E2EE 受信契約・DB 永続化の単体テスト（`bun test`）。

---

## 2. 実装・状態管理・ツールチェーン規約

1. **表側（`.svelte`）と裏方（`.svelte.ts` / `src/core/`）の分離**:
   - `.svelte` コンポーネントは表示構造と最小限のイベント紐付けに専念させ、データ変換・バリデーション・永続化・複雑な絞り込みロジックを混在させないこと。
2. **Svelte 5 Proxy 境界での `$state.snapshot()` 必須化**:
   - `$state` でラップされたオブジェクトや配列を `structuredClone()` や IndexedDB（Dexie）へ渡す直前は、必ず `structuredClone($state.snapshot(target))` 等でプレーン値へ変換すること（`JSON.parse(JSON.stringify(...))` による `NaN` 変質や実ブラウザ `DataCloneError` を防ぐ）。
3. **Bun ランタイム固定（`bun --bun`）**:
   - `package.json` のフロントエンドスクリプトは `bun --bun vite`、`bun --bun vite build`、`bun --bun vite preview`、`bun --bun svelte-check` のように `bun --bun` を付与し、Node.js 同居環境での誤起動を防止する。
4. **カラー・URL・数値の厳格サニタイズ**:
   - `tag.colorHex` および `settings.themeColor` は全境界で `/^#[0-9a-fA-F]{6}$/` を強制し、不正値によるスタイル注入および BeerCSS `ui("theme", ...)` 経由の外部フェッチを遮断する。
   - 外部 URL（`cancelUrl` / `addressOrUrl` 等）は `https:` / `http:` スキームのみ許可し、描画前にも再検証する。
   - バックアップおよびサブスク金額等の数値は `Number.isFinite` に加え、演算オーバーフロー（`Infinity` / `NaN`）を起こさない安全上限・ファイルサイズ上限・実在日付を検証する。
5. **アクセシビリティ・レスポンシブ基準**:
   - 装飾用アイコン（`<i>`）には `aria-hidden="true"` を付与し、アイコン単独ボタンには必ず `aria-label` を設定する。
   - Flex / Grid 内の省略表示要素には `min-width: 0` を付与し、モバイル幅（`390px`）での横溢れを防止する。

---

## 3. 仕事モード（Work-mode Privacy Filter）防諜不変条件

1. **CSS 非表示の禁止・DOM 完全破棄**:
   - `display: none` 等の視覚隠蔽に頼らず、必ず `src/core/privacyFilter.ts` のデータフィルタ層と `UnirkState` の `$derived` 値でデータを遮断する。
   - 編集モーダルは閉鎖時・仕事モード ON 時に `draft` を空初期化し、`{#if ...}` で内部フォーム DOM を完全にアンマウントする。
2. **画面一時状態の即時クリア**:
   - 仕事モード ON 切替時は、`searchQuery`（検索語）やバックアップ用生 JSON テキスト等の画面一時状態を即座にクリアする。
3. **MoneyKeeper 財務サマリーウィジェットの完全破棄**:
   - `ankred-e2ee-summary-v1` 契約で受信・復号した MoneyKeeper 財務サマリーウィジェットは、仕事モード ON 中は DOM から完全にアンマウントし、メモリ上の復号済み財務データも即座に破棄する。
4. **フェイルクローズと秘匿昇格防止**:
   - 仕事モード ON 時は、`visibility !== "work"` のアイテムに加え、非 `work` タグまたは非 `isWorkSafe` コンテキスト（あるいは未解決の孤立 ID）を 1 つでも含むアイテムを除外する。
   - 非仕事タグ／非安全コンテキストの削除時やデモデータ投入時に、既存アイテムが仕事モード可視へ誤昇格・露出しないように降格・保護する。
   - 仕事モード ON 中の状態変更系メソッド（更新・削除等）は可視アイテム ID のみを操作対象とする。
5. **リロード時ゼロチラつき ＆ 複数タブ同期**:
   - 初期状態 `workModeEnabled` は `localStorage.getItem("unirk:work-mode") === "1"` により同期初期化し、`storage` イベントで他タブの切替にも即時連動する。
6. **解除保護・新規作成既定値・キーリピート防御**:
   - 仕事モード ON 中の新規アイテム作成では `visibility` を `"work"` に固定し、非公開タグ・非仕事コンテキストを選択させない。
   - 仕事モード OFF への解除時は、解除 PIN または `ank.red` 共通パスキー認証が設定されている場合に検証を必須とする。PIN 検証は 5 回連続失敗で 60 秒間ロックアウトし、ロックアウト状態は `localStorage` を使わず IndexedDB（Dexie）で永続管理する。
   - `Alt+W` ショートカットは `event.repeat` を無視して長押しによる高速点滅露出を防ぐ。

---

## 4. IndexedDB スキーマ（Dexie `"unirk-db"` v2）

- `items`: `id, kind, visibility, pinned, archived, updatedAt, *tags, *contextIds`
- `tags`: `id, name, visibility`
- `contexts`: `id, sortOrder, isWorkSafe`
- `settings`: `id`（固定キー `"default"`）
- `securityStates`: `id`（仕事モード解除 PIN の連続失敗ロックアウト状態 `"work-mode-pin-lockout"`）

---

## 5. 開発・検証ゲートと PR 運用

- **ブランチ／Worktree**: `.worktrees/<branch>` による物理分離と `1 変更 1 ブランチ 1 PR`（`prime` 直コミット／直 push 禁止）を徹底する。
- **必須検証ゲート**: `bun run check:ci`・`bun test`・`bun run build` の全通過、および UI 変更時の `chrome-devtools` MCP による PC（`1280×800`）／モバイル（`390×844`）実測検収（コンソールエラー・404・CSP 違反ゼロ）を必須とする。
- **詳細は [`README/DEVELOPMENT.md`](./DEVELOPMENT.md) を参照**。
