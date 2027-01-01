# ARCHITECTURE — unirk

> 本ドキュメントは `ank-architecture` により自動生成されます。手動追記は `<!-- manual:start -->` 〜 `<!-- manual:end -->` 内に記載してください。

## 1. 戦区サマリー & レイヤー別モジュール一覧

- 解析対象モジュール数: **17**
- 総行数: **5,936** 行
- 800 行超ファイル数: **0**
- doc 未記載の公開要素数: **0**

| レイヤー     | ファイル                             | 行数 | 要約                                                                                   |
| :----------- | :----------------------------------- | ---: | :------------------------------------------------------------------------------------- |
| `src`        | `src/app.d.ts`                       |    5 | —                                                                                      |
| `src/core`   | `src/core/backup.ts`                 |  597 | JSON バックアップのシリアライズおよび厳格バリデーション付きパーサー                    |
| `src/core`   | `src/core/db.ts`                     |  417 | IndexedDB（Dexie `"unirk-db"` v2）定義とトランザクション永続化操作                     |
| `src/core`   | `src/core/itemDisplay.ts`            |  152 | アイテム一覧表示用のステータス判定・ラベル・メタバッジ生成ヘルパー                     |
| `src/core`   | `src/core/itemDraft.ts`              |  548 | 判別可能なアイテム入力ドラフト型および変換・検証ロジック                               |
| `src/core`   | `src/core/privacyFilter.ts`          |  550 | 仕事モード同期判定・フェイルクローズデータフィルタ・検索・ダッシュボード集計純粋関数群 |
| `src/core`   | `src/core/seedData.ts`               |  271 | 初期プリセットコンテキスト・デフォルト設定・デモサンプルデータ生成                     |
| `src/core`   | `src/core/subscriptionCalc.ts`       |  199 | サブスクリプションの月額／年額換算・合計金額算出・請求日計算純粋関数群                 |
| `src/core`   | `src/core/types.ts`                  |  267 | UNIRK 統一アイテム・タグ・コンテキスト・設定・バックアップの共通型定義                 |
| `src/core`   | `src/core/validation.ts`             |  173 | UNIRK 入力・境界バリデーションおよびサニタイズ純粋関数群                               |
| `src/core`   | `src/core/workModeLock.ts`           |  553 | 仕事モード解除保護（任意 PIN / 登録済み ank.red パスキー）純粋暗号・検証モジュール     |
| `src/core`   | `src/core/workModePasskey.ts`        |  242 | 仕事モード解除保護用の単体 WebAuthn パスキー登録・認証ヘルパー                         |
| `src`        | `src/main.ts`                        |   15 | UNIRK PWA エントリポイント（BeerCSS / Service Worker / Svelte マウント）               |
| `src/states` | `src/states/itemsState.svelte.ts`    |  650 | アイテム・タグ・コンテキストの状態管理・検索絞込・エディタ開閉スライス                 |
| `src/states` | `src/states/unirkState.svelte.ts`    |  659 | UNIRK アプリ全体状態ファサード（ドメインスライス統合・初期化・テーマ・バックアップ）   |
| `src/states` | `src/states/workModeState.svelte.ts` |  548 | 仕事モード切替・解除保護（PIN / 単体パスキー）・ロックアウト状態のリアクティブ管理     |
| `root`       | `vite.config.ts`                     |   90 | —                                                                                      |

## 2. モジュール依存関係図

ローカル import 解析に基づくモジュール依存グラフです。

```mermaid
flowchart LR
  n_src_app_d_ts["src/app.d.ts"]
  n_src_core_backup_ts["src/core/backup.ts"]
  n_src_core_db_ts["src/core/db.ts"]
  n_src_core_itemDisplay_ts["src/core/itemDisplay.ts"]
  n_src_core_itemDraft_ts["src/core/itemDraft.ts"]
  n_src_core_privacyFilter_ts["src/core/privacyFilter.ts"]
  n_src_core_seedData_ts["src/core/seedData.ts"]
  n_src_core_subscriptionCalc_ts["src/core/subscriptionCalc.ts"]
  n_src_core_types_ts["src/core/types.ts"]
  n_src_core_validation_ts["src/core/validation.ts"]
  n_src_core_workModeLock_ts["src/core/workModeLock.ts"]
  n_src_core_workModePasskey_ts["src/core/workModePasskey.ts"]
  n_src_main_ts["src/main.ts"]
  n_src_states_itemsState_svelte_ts["src/states/itemsState.svelte.ts"]
  n_src_states_unirkState_svelte_ts["src/states/unirkState.svelte.ts"]
  n_src_states_workModeState_svelte_ts["src/states/workModeState.svelte.ts"]
  n_vite_config_ts["vite.config.ts"]
  n_src_core_backup_ts --> n_src_core_db_ts
  n_src_core_backup_ts --> n_src_core_types_ts
  n_src_core_backup_ts --> n_src_core_validation_ts
  n_src_core_backup_ts --> n_src_core_workModeLock_ts
  n_src_core_db_ts --> n_src_core_privacyFilter_ts
  n_src_core_db_ts --> n_src_core_seedData_ts
  n_src_core_db_ts --> n_src_core_types_ts
  n_src_core_db_ts --> n_src_core_validation_ts
  n_src_core_db_ts --> n_src_core_workModeLock_ts
  n_src_core_itemDisplay_ts --> n_src_core_privacyFilter_ts
  n_src_core_itemDisplay_ts --> n_src_core_subscriptionCalc_ts
  n_src_core_itemDisplay_ts --> n_src_core_types_ts
  n_src_core_itemDraft_ts --> n_src_core_types_ts
  n_src_core_itemDraft_ts --> n_src_core_validation_ts
  n_src_core_privacyFilter_ts --> n_src_core_subscriptionCalc_ts
  n_src_core_privacyFilter_ts --> n_src_core_types_ts
  n_src_core_privacyFilter_ts --> n_src_core_validation_ts
  n_src_core_seedData_ts --> n_src_core_privacyFilter_ts
  n_src_core_seedData_ts --> n_src_core_types_ts
  n_src_core_subscriptionCalc_ts --> n_src_core_types_ts
  n_src_core_subscriptionCalc_ts --> n_src_core_validation_ts
  n_src_core_workModeLock_ts --> n_src_core_types_ts
  n_src_core_workModeLock_ts --> n_src_core_validation_ts
  n_src_core_workModePasskey_ts --> n_src_core_validation_ts
  n_src_core_workModePasskey_ts --> n_src_core_workModeLock_ts
  n_src_states_itemsState_svelte_ts --> n_src_core_db_ts
  n_src_states_itemsState_svelte_ts --> n_src_core_itemDraft_ts
  n_src_states_itemsState_svelte_ts --> n_src_core_privacyFilter_ts
  n_src_states_itemsState_svelte_ts --> n_src_core_types_ts
  n_src_states_itemsState_svelte_ts --> n_src_core_validation_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_backup_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_db_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_itemDraft_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_privacyFilter_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_seedData_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_types_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_validation_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_workModeLock_ts
  n_src_states_unirkState_svelte_ts --> n_src_core_workModePasskey_ts
  n_src_states_unirkState_svelte_ts --> n_src_states_itemsState_svelte_ts
  n_src_states_unirkState_svelte_ts --> n_src_states_workModeState_svelte_ts
  n_src_states_workModeState_svelte_ts --> n_src_core_db_ts
  n_src_states_workModeState_svelte_ts --> n_src_core_privacyFilter_ts
  n_src_states_workModeState_svelte_ts --> n_src_core_types_ts
  n_src_states_workModeState_svelte_ts --> n_src_core_workModeLock_ts
  n_src_states_workModeState_svelte_ts --> n_src_core_workModePasskey_ts
```

## 3. 公開型・Discriminated Union・Rust 型カタログ

| 種別        | 型名                       | ファイル                             | 説明                                                                               |
| :---------- | :------------------------- | :----------------------------------- | :--------------------------------------------------------------------------------- |
| `type`      | `BackupParseResult`        | `src/core/backup.ts`                 | バックアップ検証結果                                                               |
| `type`      | `UnirkDatabase`            | `src/core/db.ts`                     | UNIRK の IndexedDB インスタンス型                                                  |
| `interface` | `LoadedUnirkStore`         | `src/core/db.ts`                     | DB から読み込んだ初期データセット                                                  |
| `interface` | `TodoMetaDraft`            | `src/core/itemDraft.ts`              | ToDo 入力用メタドラフト                                                            |
| `interface` | `ShoppingMetaDraft`        | `src/core/itemDraft.ts`              | 買い物入力用メタドラフト                                                           |
| `interface` | `SubscriptionMetaDraft`    | `src/core/itemDraft.ts`              | サブスクリプション入力用メタドラフト                                               |
| `interface` | `PlaceMetaDraft`           | `src/core/itemDraft.ts`              | 行きたい場所入力用メタドラフト                                                     |
| `interface` | `IdeaMetaDraft`            | `src/core/itemDraft.ts`              | アイデア入力用メタドラフト                                                         |
| `interface` | `ItemMetaDraftMap`         | `src/core/itemDraft.ts`              | 種別ごとのメタドラフト対応表                                                       |
| `interface` | `ItemDraftBase`            | `src/core/itemDraft.ts`              | 統一アイテム入力ドラフトの共通フィールド                                           |
| `type`      | `ItemDraft`                | `src/core/itemDraft.ts`              | 種別とメタドラフトが厳密に紐づいた判別共用体                                       |
| `interface` | `BuildItemContext`         | `src/core/itemDraft.ts`              | アイテム下書き変換時のコンテキスト                                                 |
| `type`      | `StorageReader`            | `src/core/privacyFilter.ts`          | Storage 読取に必要な最小インターフェース                                           |
| `type`      | `StorageWriter`            | `src/core/privacyFilter.ts`          | Storage 書込に必要な最小インターフェース                                           |
| `interface` | `ItemSearchOptions`        | `src/core/privacyFilter.ts`          | アイテム検索条件                                                                   |
| `interface` | `VisibilityScope`          | `src/core/privacyFilter.ts`          | 仕事モードフィルタ適用に必要なスコープ情報                                         |
| `type`      | `ItemKind`                 | `src/core/types.ts`                  | UNIRK で管理する統一アイテム種別                                                   |
| `type`      | `VisibilityLevel`          | `src/core/types.ts`                  | プライバシー公開範囲（仕事モードフィルタリング基準）                               |
| `type`      | `ThemeMode`                | `src/core/types.ts`                  | アプリテーマモード                                                                 |
| `type`      | `TodoStatus`               | `src/core/types.ts`                  | ToDo の進捗ステータス                                                              |
| `type`      | `TodoPriority`             | `src/core/types.ts`                  | ToDo の優先度                                                                      |
| `type`      | `BillingCycle`             | `src/core/types.ts`                  | サブスクリプションの課金サイクル                                                   |
| `type`      | `IdeaStatus`               | `src/core/types.ts`                  | アイデアの育成ステータス                                                           |
| `interface` | `TodoMeta`                 | `src/core/types.ts`                  | ToDo 種別固有メタデータ                                                            |
| `interface` | `ShoppingMeta`             | `src/core/types.ts`                  | 買い物種別固有メタデータ                                                           |
| `interface` | `SubscriptionMeta`         | `src/core/types.ts`                  | サブスクリプション種別固有メタデータ                                               |
| `interface` | `PlaceMeta`                | `src/core/types.ts`                  | 行きたい場所種別固有メタデータ                                                     |
| `interface` | `IdeaMeta`                 | `src/core/types.ts`                  | アイデア種別固有メタデータ                                                         |
| `interface` | `UnirkItemBase`            | `src/core/types.ts`                  | 統一アイテムの共通フィールド                                                       |
| `interface` | `TodoItem`                 | `src/core/types.ts`                  | ToDo アイテム                                                                      |
| `interface` | `ShoppingItem`             | `src/core/types.ts`                  | 買い物アイテム                                                                     |
| `interface` | `SubscriptionItem`         | `src/core/types.ts`                  | サブスクリプションアイテム                                                         |
| `interface` | `PlaceItem`                | `src/core/types.ts`                  | 行きたい場所アイテム                                                               |
| `interface` | `IdeaItem`                 | `src/core/types.ts`                  | アイデアアイテム                                                                   |
| `type`      | `UnirkItem`                | `src/core/types.ts`                  | UNIRK 統一アイテム（判別可能な共用体）                                             |
| `interface` | `UnirkTag`                 | `src/core/types.ts`                  | タグ定義                                                                           |
| `interface` | `UnirkContext`             | `src/core/types.ts`                  | コンテキスト（生活領域・シーン）定義                                               |
| `interface` | `WorkModeUnlockProtection` | `src/core/types.ts`                  | 仕事モード解除時の保護設定（PIN ハッシュおよび／または ank.red パスキー）          |
| `interface` | `WorkModePinLockoutState`  | `src/core/types.ts`                  | 仕事モード解除 PIN の連続失敗ロックアウト状態（IndexedDB 永続化対象）              |
| `interface` | `UnirkSettings`            | `src/core/types.ts`                  | アプリ全体設定                                                                     |
| `interface` | `UnirkBackupPayload`       | `src/core/types.ts`                  | JSON バックアップフォーマット                                                      |
| `interface` | `DueAlertItem`             | `src/core/types.ts`                  | 期限通知アイテム                                                                   |
| `interface` | `SubscriptionTotals`       | `src/core/types.ts`                  | サブスクリプション集計結果                                                         |
| `interface` | `DashboardSummary`         | `src/core/types.ts`                  | ダッシュボード集計サマリー                                                         |
| `interface` | `WorkModePinRecord`        | `src/core/workModeLock.ts`           | 永続化用の PIN ハッシュレコード                                                    |
| `interface` | `WorkModePinFailureResult` | `src/core/workModeLock.ts`           | 失敗記録結果                                                                       |
| `interface` | `AnkredPasskeyMeta`        | `src/core/workModePasskey.ts`        | ブラウザへ保持するパスキー公開メタ情報（秘密鍵は一切含まない）                     |
| `interface` | `PasskeyStorageLike`       | `src/core/workModePasskey.ts`        | ストレージ読書き最小インターフェース                                               |
| `interface` | `WebAuthnGetApi`           | `src/core/workModePasskey.ts`        | WebAuthn 認証要求の最小インターフェース（テスト差し替え可能）                      |
| `interface` | `ItemsStateHost`           | `src/states/itemsState.svelte.ts`    | アイテムスライスが親ストアへ委譲するコールバック契約                               |
| `class`     | `ItemsState`               | `src/states/itemsState.svelte.ts`    | アイテム・タグ・コンテキストの CRUD とフィルタ済みリアクティブ値を提供するスライス |
| `type`      | `AppView`                  | `src/states/unirkState.svelte.ts`    | 画面ルート識別子                                                                   |
| `interface` | `WorkModeHost`             | `src/states/workModeState.svelte.ts` | 仕事モードスライスが親ストアへ委譲するコールバック契約                             |
| `class`     | `WorkModeState`            | `src/states/workModeState.svelte.ts` | 仕事モード保護・解除認証を管理するドメインスライス                                 |

## 4. 公開関数・Tauri コマンド仕様一覧

| 種別       | シグネチャ                                                                                                                                                                                                                                 | ファイル                       | 説明                                                                                                                     |
| :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| `function` | `export function createBackupPayload( data: { items: readonly UnirkItem[]; tags: readonly UnirkTag[]; contexts: readonly UnirkContext[]; settings: UnirkSettings; }, exportedAt: string = new Date().toISOString(), ): UnirkBackupPayload` | `src/core/backup.ts`           | 現在のアプリ状態から JSON バックアップ用ペイロードを構築する                                                             |
| `function` | `export function serializeBackup( data: { items: readonly UnirkItem[]; tags: readonly UnirkTag[]; contexts: readonly UnirkContext[]; settings: UnirkSettings; }, exportedAt?: string, ): string`                                           | `src/core/backup.ts`           | 現在のアプリ状態を整形済み JSON 文字列へシリアライズする                                                                 |
| `function` | `export function parseAndValidateBackup(rawJson: string): BackupParseResult`                                                                                                                                                               | `src/core/backup.ts`           | JSON 文字列を検証し、安全な UNIRK バックアップデータへパースする                                                         |
| `function` | `export function clonePlain<T>(value: T): T`                                                                                                                                                                                               | `src/core/db.ts`               | Svelte 5 の `$state` Proxy やネスト Proxy を含むオブジェクトを、 `JSON.parse(JSON.stringify)`                            |
| `function` | `export async function initializeAndLoadStore( db: UnirkDatabase = unirkDb, ): Promise<LoadedUnirkStore>`                                                                                                                                  | `src/core/db.ts`               | IndexedDB を初期化（必要時のみプリセットシード）し、全テーブルを一括取得する                                             |
| `function` | `export async function upsertItem( item: UnirkItem, db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                                                                                         | `src/core/db.ts`               | アイテムを新規作成または更新する                                                                                         |
| `function` | `export async function deleteItemById( id: string, db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                                                                                          | `src/core/db.ts`               | アイテムを削除する                                                                                                       |
| `function` | `export async function upsertTag( tag: UnirkTag, db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                                                                                            | `src/core/db.ts`               | タグを新規作成または更新する（HEX カラー検証済み）                                                                       |
| `function` | `export async function deleteTagAndDetach( tagId: string, db: UnirkDatabase = unirkDb, nowIso: string = new Date().toISOString(), ): Promise<{ demotedItemIds: string[] }>`                                                                | `src/core/db.ts`               | タグを削除し、参照中アイテムの `tags` 配列から該当 ID を切り離す                                                         |
| `function` | `export async function upsertContext( context: UnirkContext, db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                                                                                | `src/core/db.ts`               | コンテキストを新規作成または更新する                                                                                     |
| `function` | `export async function deleteContextAndDetach( contextId: string, db: UnirkDatabase = unirkDb, nowIso: string = new Date().toISOString(), ): Promise<{ demotedItemIds: string[] }>`                                                        | `src/core/db.ts`               | コンテキストを削除し、参照中アイテムの `contextIds` 配列から該当 ID を切り離す                                           |
| `function` | `export async function saveSettings( settings: UnirkSettings, db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                                                                               | `src/core/db.ts`               | 設定を永続化する（HEX カラー検証済み）                                                                                   |
| `function` | `export async function loadWorkModePinLockout( db: UnirkDatabase = unirkDb, nowMs: number = Date.now(), ): Promise<WorkModePinLockoutState>`                                                                                               | `src/core/db.ts`               | 仕事モード解除 PIN のロックアウト状態を IndexedDB から読み込む                                                           |
| `function` | `export async function saveWorkModePinLockout( state: WorkModePinLockoutState, db: UnirkDatabase = unirkDb, nowMs: number = Date.now(), ): Promise<void>`                                                                                  | `src/core/db.ts`               | 仕事モード解除 PIN のロックアウト状態を IndexedDB へ永続化する                                                           |
| `function` | `export async function clearWorkModePinLockout( db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                                                                                             | `src/core/db.ts`               | 仕事モード解除 PIN のロックアウト状態を IndexedDB から削除する                                                           |
| `function` | `export async function restoreBackupAtomically( payload: UnirkBackupPayload, db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                                                                | `src/core/db.ts`               | 検証済みバックアップペイロードを単一トランザクションでアトミック復元する                                                 |
| `function` | `export async function seedDemoDatasetToDb( dataset: { contexts: UnirkContext[]; tags: UnirkTag[]; items: UnirkItem[]; }, db: UnirkDatabase = unirkDb, ): Promise<void>`                                                                   | `src/core/db.ts`               | デモサンプルデータを既存データと安全にマージ投入する                                                                     |
| `function` | `export async function resetAllDataToInitial( workModeEnabled: boolean, db: UnirkDatabase = unirkDb, ): Promise<LoadedUnirkStore>`                                                                                                         | `src/core/db.ts`               | すべてのアイテム・タグを削除し、コンテキストと設定を初期状態へ戻す                                                       |
| `function` | `export function isItemSettled(item: UnirkItem): boolean`                                                                                                                                                                                  | `src/core/itemDisplay.ts`      | アイテムが完了・購入済・訪問済・停止済などの「完了側」状態か判定する                                                     |
| `function` | `export function getPrimaryActionLabel(item: UnirkItem): string`                                                                                                                                                                           | `src/core/itemDisplay.ts`      | ワンタップ主アクションボタンの表示ラベルを返す                                                                           |
| `function` | `export function getItemMetaBadges( item: UnirkItem, referenceDateIso: string = formatLocalDateIso(), ): string[]`                                                                                                                         | `src/core/itemDisplay.ts`      | 種別固有メタデータの簡潔な要約行リストを生成する                                                                         |
| `function` | `export function createItemDraft( source: UnirkItem \| null, defaultKind: ItemKind, workModeEnabled: boolean, defaultContextId: string \| null, ): ItemDraft`                                                                              | `src/core/itemDraft.ts`        | 新規または編集用の判別型 ItemDraft を生成する                                                                            |
| `function` | `export function switchItemDraftKind( draft: ItemDraft, nextKind: ItemKind, ): ItemDraft`                                                                                                                                                  | `src/core/itemDraft.ts`        | 共通フィールドを維持したままドラフトの種別とメタドラフトを切り替える                                                     |
| `function` | `export function buildItemFromDraft( draft: ItemDraft, context: BuildItemContext, ): BuildItemResult`                                                                                                                                      | `src/core/itemDraft.ts`        | 判別型 ItemDraft を検証し、永続化可能な UnirkItem へ変換する                                                             |
| `function` | `export function readWorkModeCache(storage?: StorageReader \| null): boolean`                                                                                                                                                              | `src/core/privacyFilter.ts`    | LocalStorage にキャッシュされた仕事モード状態を同期読み出しする                                                          |
| `function` | `export function hasWorkModeCache(storage?: StorageReader \| null): boolean`                                                                                                                                                               | `src/core/privacyFilter.ts`    | LocalStorage にキャッシュされた仕事モード状態が明示的に保存済みか判定する                                                |
| `function` | `export function writeWorkModeCache( enabled: boolean, storage?: StorageWriter \| null, ): void`                                                                                                                                           | `src/core/privacyFilter.ts`    | 仕事モード状態を localStorage（`"1"` / `"0"`）へ同期書き出しする                                                         |
| `function` | `export function filterVisibleContexts( contexts: readonly UnirkContext[], workModeEnabled: boolean, ): UnirkContext[]`                                                                                                                    | `src/core/privacyFilter.ts`    | 仕事モードに応じて表示可能なコンテキストのみ抽出する                                                                     |
| `function` | `export function filterVisibleTags( tags: readonly UnirkTag[], workModeEnabled: boolean, ): UnirkTag[]`                                                                                                                                    | `src/core/privacyFilter.ts`    | 仕事モードに応じて表示可能なタグのみ抽出する                                                                             |
| `function` | `export function filterVisibleItems( items: readonly UnirkItem[], tags: readonly UnirkTag[], contexts: readonly UnirkContext[], workModeEnabled: boolean, ): UnirkItem[]`                                                                  | `src/core/privacyFilter.ts`    | 仕事モードを考慮して可視アイテム一覧のみを抽出する                                                                       |
| `function` | `export function detachTagFromItemSafely( item: UnirkItem, tagId: string, deletedTag: UnirkTag \| undefined, nowIso?: string, ): { item: UnirkItem; changed: boolean; demoted: boolean }`                                                  | `src/core/privacyFilter.ts`    | 非仕事タグ（または未解決タグ）削除時に、隠蔽条件が外れて仕事モード可視へ自動昇格するのを防ぐため `visibility === "work"` |
| `function` | `export function detachContextFromItemSafely( item: UnirkItem, contextId: string, deletedContext: UnirkContext \| undefined, nowIso?: string, ): { item: UnirkItem; changed: boolean; demoted: boolean }`                                  | `src/core/privacyFilter.ts`    | 非安全コンテキスト（`isWorkSafe === false` または未解決コンテキスト）削除時に、                                          |
| `function` | `export function selectDemoContextsToInsert( existingContexts: readonly UnirkContext[], demoContexts: readonly UnirkContext[], ): UnirkContext[]`                                                                                          | `src/core/privacyFilter.ts`    | デモデータ投入時に既存の `isWorkSafe` 設定を上書きせず、未存在コンテキストのみ補完対象として抽出する                     |
| `function` | `export function selectDemoTagsToInsert( existingTags: readonly UnirkTag[], demoTags: readonly UnirkTag[], ): UnirkTag[]`                                                                                                                  | `src/core/privacyFilter.ts`    | デモデータ投入時に既存タグの `visibility` 設定を上書きせず、未存在タグのみ補完対象として抽出する                         |
| `function` | `export function selectDemoItemsToInsert( existingItems: readonly UnirkItem[], demoItems: readonly UnirkItem[], ): UnirkItem[]`                                                                                                            | `src/core/privacyFilter.ts`    | デモデータ投入時に既存アイテムの上書きを防ぎ、未存在デモアイテムのみ補完対象として抽出する                               |
| `function` | `export function searchVisibleItems( items: readonly UnirkItem[], scope: VisibilityScope, options: ItemSearchOptions = {}, ): UnirkItem[]`                                                                                                 | `src/core/privacyFilter.ts`    | 仕事モードフィルタを必ず通した上で、種別・タグ・コンテキスト・全文検索条件に一致するアイテムを返す                       |
| `function` | `export function formatLocalDateIso(date: Date = new Date()): string`                                                                                                                                                                      | `src/core/privacyFilter.ts`    | ローカル日付の `YYYY-MM-DD` 文字列を取得する                                                                             |
| `function` | `export function getDueAlertItems( items: readonly UnirkItem[], scope: VisibilityScope, options: { referenceDateIso?: string; withinDays?: number } = {}, ): DueAlertItem[]`                                                               | `src/core/privacyFilter.ts`    | 仕事モードフィルタを適用した上で、期限が近い／超過している ToDo・サブスク通知一覧を抽出する                              |
| `function` | `export function buildDashboardSummary( items: readonly UnirkItem[], scope: VisibilityScope, referenceDateIso: string = formatLocalDateIso(), ): DashboardSummary`                                                                         | `src/core/privacyFilter.ts`    | 仕事モードフィルタを通過したデータのみからダッシュボード用サマリーを構築する                                             |
| `function` | `export function createDemoDataset(now: Date = new Date()): { contexts: UnirkContext[]; tags: UnirkTag[]; items: UnirkItem[]; }`                                                                                                           | `src/core/seedData.ts`         | 仕事モード検証や使い勝手確認に使えるデモ用サンプルデータセットを生成する                                                 |
| `function` | `export function toMonthlyYen( amountYen: number, billingCycle: BillingCycle, ): number`                                                                                                                                                   | `src/core/subscriptionCalc.ts` | 指定された請求サイクルの金額を月額換算（円）へ変換する                                                                   |
| `function` | `export function toYearlyYen( amountYen: number, billingCycle: BillingCycle, ): number`                                                                                                                                                    | `src/core/subscriptionCalc.ts` | 指定された請求サイクルの金額を年額換算（円）へ変換する                                                                   |
| `function` | `export function calculateSubscriptionTotals( items: readonly UnirkItem[], ): SubscriptionTotals`                                                                                                                                          | `src/core/subscriptionCalc.ts` | 有効かつ未アーカイブのサブスクリプションアイテム群から月額・年額合計を算出する                                           |
| `function` | `export function rolloverSubscriptionBillingDate( nextBillingDate: string, billingCycle: BillingCycle, referenceDateIso: string, ): string \| null`                                                                                        | `src/core/subscriptionCalc.ts` | 過去日になったサブスク次回請求日（nextBillingDate）を、 請求サイクル（週額 / 月額 / 年額）に従って基準日以降（>=         |
| `function` | `export function getEffectiveNextBillingDate( meta: Pick<SubscriptionMeta, "active" \| "billingCycle" \| "nextBillingDate">, referenceDateIso: string, ): string \| undefined`                                                             | `src/core/subscriptionCalc.ts` | サブスクリプションの実効次回請求日（契約中なら基準日以降へ自動ロールオーバー済み）を返す                                 |
| `function` | `export function formatYen(amountYen: number): string`                                                                                                                                                                                     | `src/core/subscriptionCalc.ts` | 金額を日本円表記（例: `¥1,200`）へフォーマットする                                                                       |
| `function` | `export function isValidHexColor(value: unknown): value is string`                                                                                                                                                                         | `src/core/validation.ts`       | 文字列が厳格な 6 桁 HEX カラー（`#RRGGBB`）かを判定する                                                                  |
| `function` | `export function sanitizeHexColor( value: unknown, fallback: string = DEFAULT_ACCENT_COLOR, ): string`                                                                                                                                     | `src/core/validation.ts`       | HEX カラー文字列をトリム検証し、不正値の場合はフォールバック色へ置換する                                                 |
| `function` | `export function hasForbiddenUrlScheme(raw: string): boolean`                                                                                                                                                                              | `src/core/validation.ts`       | 文字列が危険な URI スキーム（`javascript:` / `data:` / `vbscript:` / `file:` /                                           |
| `function` | `export function sanitizeExternalHttpUrl(raw: unknown): string \| null`                                                                                                                                                                    | `src/core/validation.ts`       | 外部 URL を検証し、安全な `http:` / `https:` URL のみを正規化して返す                                                    |
| `function` | `export function isValidSafeAmountYen(value: unknown): value is number`                                                                                                                                                                    | `src/core/validation.ts`       | 金額（円）が `0 <= v <= MAX_SAFE_YEN_AMOUNT` の有限安全数値かを判定する                                                  |
| `function` | `export function parseCalendarDateDaysUtc(dateStr: unknown): number \| null`                                                                                                                                                               | `src/core/validation.ts`       | `YYYY-MM-DD` 形式かつ実在するグレゴリオ暦日付（`2026-02-30` 等を拒否）かを判定し、 有効なら UTC エポック日数を返す       |
| `function` | `export function isValidCalendarDateIso(value: unknown): value is string`                                                                                                                                                                  | `src/core/validation.ts`       | 文字列が `YYYY-MM-DD` 形式の実在カレンダー日付かを判定する                                                               |
| `function` | `export function formatCalendarDateFromUtcDays(utcDays: number): string`                                                                                                                                                                   | `src/core/validation.ts`       | UTC エポック日数から `YYYY-MM-DD` 文字列を生成する                                                                       |
| `function` | `export function isSafePlainRecord( value: unknown, ): value is Record<string, unknown>`                                                                                                                                                   | `src/core/validation.ts`       | プロトタイプ汚染キー（`__proto__` / `constructor` / `prototype`）を持たないプレーンレコードか判定する                    |
| `function` | `export function containsPrototypePollutionKey( value: unknown, depth = 0, ): boolean`                                                                                                                                                     | `src/core/validation.ts`       | 入力オブジェクト配下にプロトタイプ汚染キーが含まれていないか再帰検査する                                                 |
| `function` | `export function decodeBase64Flexible(encoded: string): Uint8Array \| null`                                                                                                                                                                | `src/core/workModeLock.ts`     | 標準 Base64 または Base64URL 文字列を Uint8Array へ安全にデコードする                                                    |
| `function` | `export function validateWorkModePinFormat(pin: string): string \| null`                                                                                                                                                                   | `src/core/workModeLock.ts`     | PIN 入力文字列の形式を検証する（問題なければ `null`、不備があればエラーメッセージ）                                      |
| `function` | `export async function createWorkModePinRecord( pin: string, iterations: number = WORK_MODE_PIN_DEFAULT_ITERATIONS, ): Promise<WorkModePinRecord>`                                                                                         | `src/core/workModeLock.ts`     | 新しい PIN から 16 バイトランダムソルトと PBKDF2-HMAC-SHA-256 ハッシュレコードを生成する                                 |
| `function` | `export async function verifyWorkModePin( pin: string, config?: Partial<WorkModeUnlockProtection> \| null, ): Promise<boolean>`                                                                                                            | `src/core/workModeLock.ts`     | 入力された PIN を保存済みハッシュレコードと定数時間比較で検証する                                                        |
| `function` | `export function hasConfiguredWorkModePin( config?: WorkModeUnlockProtection \| null, ): boolean`                                                                                                                                          | `src/core/workModeLock.ts`     | 有効な PIN ハッシュレコードが設定済みか判定する                                                                          |
| `function` | `export function hasConfiguredWorkModePasskey( config?: WorkModeUnlockProtection \| null, ): boolean`                                                                                                                                      | `src/core/workModeLock.ts`     | 有効なパスキー解除設定が構成済みか判定する                                                                               |
| `function` | `export function isWorkModeUnlockProtected( config?: WorkModeUnlockProtection \| null, ): boolean`                                                                                                                                         | `src/core/workModeLock.ts`     | 現在、仕事モード解除（OFF）時に認証確認が必要かを判定する                                                                |
| `function` | `export function validateWorkModeUnlockConfig( raw: unknown, ): WorkModeUnlockProtection \| string`                                                                                                                                        | `src/core/workModeLock.ts`     | バックアップや外部入力の `workModeUnlock` フィールドを厳格検証・正規化する                                               |
| `function` | `export function createInitialPinLockoutState( nowMs: number = Date.now(), ): WorkModePinLockoutState`                                                                                                                                     | `src/core/workModeLock.ts`     | 初期（未ロック・失敗回数 0）の PIN ロックアウト状態を生成する                                                            |
| `function` | `export function normalizePinLockoutState( raw: unknown, nowMs: number = Date.now(), ): WorkModePinLockoutState`                                                                                                                           | `src/core/workModeLock.ts`     | IndexedDB 等から読み込んだ PIN ロックアウト状態を安全に正規化する                                                        |
| `function` | `export function getWorkModePinLockoutRemainingMs( state?: WorkModePinLockoutState \| null, nowMs: number = Date.now(), ): number`                                                                                                         | `src/core/workModeLock.ts`     | PIN ロックアウトの残り時間（ミリ秒）を返す（未ロックまたは期限切れ時は 0）                                               |
| `function` | `export function isWorkModePinLockedOut( state?: WorkModePinLockoutState \| null, nowMs: number = Date.now(), ): boolean`                                                                                                                  | `src/core/workModeLock.ts`     | 現在 PIN 検証がロックアウト中かを判定する                                                                                |
| `function` | `export function getWorkModePinLockoutRemainingSeconds( state?: WorkModePinLockoutState \| null, nowMs: number = Date.now(), ): number`                                                                                                    | `src/core/workModeLock.ts`     | PIN ロックアウトの残り時間（秒・切り上げ）を返す（未ロック時は 0）                                                       |
| `function` | `export function recordWorkModePinFailure( current?: WorkModePinLockoutState \| null, nowMs: number = Date.now(), ): WorkModePinFailureResult`                                                                                             | `src/core/workModeLock.ts`     | PIN 検証失敗を 1 回記録し、5 回連続失敗で 60 秒間のロックアウト状態へ遷移させる                                          |
| `function` | `export function resetWorkModePinLockout( nowMs: number = Date.now(), ): WorkModePinLockoutState`                                                                                                                                          | `src/core/workModeLock.ts`     | PIN 認証成功・PIN 変更・初期化時にロックアウト状態をリセットする                                                         |
| `function` | `export function resolvePasskeyRpId(hostname?: string): string`                                                                                                                                                                            | `src/core/workModePasskey.ts`  | 現在の実行ホスト名に応じて WebAuthn RP ID を解決する                                                                     |
| `function` | `export function isWebAuthnAvailable(): boolean`                                                                                                                                                                                           | `src/core/workModePasskey.ts`  | 実行環境が WebAuthn API（PublicKeyCredential）をサポートしているか判定する                                               |
| `function` | `export async function registerAnkredPasskey( options: { rpId?: string; userLabel?: string; } = {}, ): Promise<AnkredPasskeyMeta>`                                                                                                         | `src/core/workModePasskey.ts`  | 仕事モード解除保護用の `ank.red` 共通パスキーをブラウザで新規登録する                                                    |
| `function` | `export async function verifyAnkredPasskeyAssertion( credentialId: string, rpId: string = resolvePasskeyRpId(), options: { credentialsApi?: WebAuthnGetApi } = {}, ): Promise<boolean>`                                                    | `src/core/workModePasskey.ts`  | 登録済みパスキーでユーザー本人確認（仕事モード解除保護用）を実行する                                                     |
| `function` | `export function loadSavedPasskeyMeta( storage?: PasskeyStorageLike \| null, ): AnkredPasskeyMeta \| null`                                                                                                                                 | `src/core/workModePasskey.ts`  | 登録済みパスキー公開メタ情報を localStorage から読み込む                                                                 |

## 5. 品質メトリクス

### 800 行超ファイル警告

- なし（全モジュールが 800 行以下です）

### doc 未記載の公開要素

- なし（全公開要素に doc コメントが記載されています）

<!-- manual:start -->
<!-- ここにリポジトリ固有の設計メモや運用図を追記できます（再生成時に保持されます） -->
<!-- manual:end -->
