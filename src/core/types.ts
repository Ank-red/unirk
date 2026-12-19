/** UNIRK 統一アイテム・タグ・コンテキスト・設定・バックアップの共通型定義 */

/** UNIRK で管理する統一アイテム種別 */
export type ItemKind = "todo" | "shopping" | "subscription" | "place" | "idea";

/** プライバシー公開範囲（仕事モードフィルタリング基準） */
export type VisibilityLevel = "work" | "personal" | "private";

/** アプリテーマモード */
export type ThemeMode = "system" | "light" | "dark";

/** ToDo の進捗ステータス */
export type TodoStatus = "todo" | "doing" | "done";

/** ToDo の優先度 */
export type TodoPriority = "low" | "medium" | "high";

/** サブスクリプションの課金サイクル */
export type BillingCycle = "monthly" | "yearly" | "weekly";

/** アイデアの育成ステータス */
export type IdeaStatus = "seed" | "drafting" | "archived";

/** ToDo 種別固有メタデータ */
export interface TodoMeta {
  status: TodoStatus;
  priority: TodoPriority;
  dueDate?: string;
  estimateMinutes?: number;
}

/** 買い物種別固有メタデータ */
export interface ShoppingMeta {
  purchased: boolean;
  quantity: number;
  unit?: string;
  estimatedPriceYen?: number;
  storeName?: string;
}

/** サブスクリプション種別固有メタデータ */
export interface SubscriptionMeta {
  active: boolean;
  amountYen: number;
  billingCycle: BillingCycle;
  nextBillingDate?: string;
  paymentMethod?: string;
  cancelUrl?: string;
}

/** 行きたい場所種別固有メタデータ */
export interface PlaceMeta {
  visited: boolean;
  area?: string;
  addressOrUrl?: string;
  rating?: number;
  budgetNote?: string;
}

/** アイデア種別固有メタデータ */
export interface IdeaMeta {
  category?: string;
  status: IdeaStatus;
}

/** 統一アイテムの共通フィールド */
export interface UnirkItemBase {
  id: string;
  title: string;
  note: string;
  tags: string[];
  contextIds: string[];
  visibility: VisibilityLevel;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

/** ToDo アイテム */
export interface TodoItem extends UnirkItemBase {
  kind: "todo";
  meta: TodoMeta;
}

/** 買い物アイテム */
export interface ShoppingItem extends UnirkItemBase {
  kind: "shopping";
  meta: ShoppingMeta;
}

/** サブスクリプションアイテム */
export interface SubscriptionItem extends UnirkItemBase {
  kind: "subscription";
  meta: SubscriptionMeta;
}

/** 行きたい場所アイテム */
export interface PlaceItem extends UnirkItemBase {
  kind: "place";
  meta: PlaceMeta;
}

/** アイデアアイテム */
export interface IdeaItem extends UnirkItemBase {
  kind: "idea";
  meta: IdeaMeta;
}

/** UNIRK 統一アイテム（判別可能な共用体） */
export type UnirkItem =
  TodoItem | ShoppingItem | SubscriptionItem | PlaceItem | IdeaItem;

/** タグ定義 */
export interface UnirkTag {
  id: string;
  name: string;
  colorHex: string;
  visibility: VisibilityLevel;
}

/** コンテキスト（生活領域・シーン）定義 */
export interface UnirkContext {
  id: string;
  name: string;
  icon: string;
  isWorkSafe: boolean;
  sortOrder: number;
}

/** 仕事モード解除時の保護設定（PIN ハッシュおよび／または ank.red パスキー） */
export interface WorkModeUnlockProtection {
  /** 解除保護を有効にするか（仕事モード ON は常に即時発動・OFF のみ保護対象） */
  enabled: boolean;
  /** PIN による解除を有効にするか */
  pinEnabled: boolean;
  /** PBKDF2-HMAC-SHA-256 導出ハッシュ（Base64・32 バイト） */
  pinHash?: string;
  /** ランダムソルト（Base64・16 バイト） */
  pinSalt?: string;
  /** PBKDF2 反復回数（210,000〜600,000） */
  pinIterations?: number;
  /** 登録済み ank.red パスキーによる解除を有効にするか */
  passkeyEnabled: boolean;
  /** 登録済みパスキーの credentialId（Base64 / Base64URL） */
  passkeyCredentialId?: string;
  /** 登録済みパスキーの RP ID（既定: "ank.red"） */
  passkeyRpId?: string;
}

/** 仕事モード解除 PIN の連続失敗ロックアウト状態（IndexedDB 永続化対象） */
export interface WorkModePinLockoutState {
  id: "work-mode-pin-lockout";
  /** 連続失敗回数（0〜5） */
  failedAttempts: number;
  /** ロックアウト解除時刻（Unix ミリ秒、未ロック時は null） */
  lockedUntilMs: number | null;
  /** 最終更新時刻（ISO 8601 文字列） */
  updatedAt: string;
}

/** アプリ全体設定 */
export interface UnirkSettings {
  id: "default";
  workModeEnabled: boolean;
  themeMode: ThemeMode;
  themeColor: string;
  reducedMotion: boolean;
  activeContextId: string | null;
  workModeUnlock?: WorkModeUnlockProtection;
}

/** JSON バックアップフォーマット */
export interface UnirkBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  appTitle: string;
  items: UnirkItem[];
  tags: UnirkTag[];
  contexts: UnirkContext[];
  settings: UnirkSettings;
}

/** 期限通知アイテム */
export interface DueAlertItem {
  itemId: string;
  kind: "todo" | "subscription";
  title: string;
  dueDate: string;
  daysRemaining: number;
  overdue: boolean;
}

/** サブスクリプション集計結果 */
export interface SubscriptionTotals {
  activeCount: number;
  monthlyTotalYen: number;
  yearlyTotalYen: number;
}

/** ダッシュボード集計サマリー */
export interface DashboardSummary {
  totalVisibleCount: number;
  todoActiveCount: number;
  todoDueTodayOrOverdueCount: number;
  shoppingPendingCount: number;
  subscriptionActiveCount: number;
  subscriptionMonthlyYen: number;
  subscriptionYearlyYen: number;
  placeUnvisitedCount: number;
  ideaActiveCount: number;
  dueAlerts: DueAlertItem[];
}

/** 有効なアイテム種別一覧 */
export const ITEM_KINDS: readonly ItemKind[] = [
  "todo",
  "shopping",
  "subscription",
  "place",
  "idea",
];

/** 有効な公開範囲一覧 */
export const VISIBILITY_LEVELS: readonly VisibilityLevel[] = [
  "work",
  "personal",
  "private",
];

/** 有効なテーマモード一覧 */
export const THEME_MODES: readonly ThemeMode[] = ["system", "light", "dark"];

/** 種別ごとの表示ラベル */
export const ITEM_KIND_LABELS: Record<ItemKind, string> = {
  todo: "ToDo",
  shopping: "買い物",
  subscription: "サブスク",
  place: "行きたい場所",
  idea: "アイデア",
};

/** 種別ごとの Material Symbols アイコン名 */
export const ITEM_KIND_ICONS: Record<ItemKind, string> = {
  todo: "task_alt",
  shopping: "shopping_cart",
  subscription: "autorenew",
  place: "location_on",
  idea: "lightbulb",
};

/** 公開範囲ごとの表示ラベル */
export const VISIBILITY_LABELS: Record<VisibilityLevel, string> = {
  work: "仕事（業務可視）",
  personal: "個人・生活",
  private: "完全プライベート",
};

/** テーマアクセントカラーのプリセット一覧 */
export const THEME_COLOR_PRESETS: readonly { label: string; hex: string }[] = [
  { label: "インディゴ", hex: "#3b5ba9" },
  { label: "ティール", hex: "#006a6a" },
  { label: "フォレスト", hex: "#2e6b3f" },
  { label: "アンバー", hex: "#8c5000" },
  { label: "プラム", hex: "#7d4172" },
];
