import {
  ITEM_KINDS,
  THEME_MODES,
  VISIBILITY_LEVELS,
  type BillingCycle,
  type IdeaMeta,
  type IdeaStatus,
  type ItemKind,
  type PlaceMeta,
  type ShoppingMeta,
  type SubscriptionMeta,
  type ThemeMode,
  type TodoMeta,
  type TodoPriority,
  type TodoStatus,
  type UnirkBackupPayload,
  type UnirkContext,
  type UnirkItem,
  type UnirkSettings,
  type UnirkTag,
  type VisibilityLevel,
} from "./types.ts";

/** バックアップ検証結果 */
export type BackupParseResult =
  { ok: true; payload: UnirkBackupPayload } | { ok: false; error: string };

const TODO_STATUSES: readonly TodoStatus[] = ["todo", "doing", "done"];
const TODO_PRIORITIES: readonly TodoPriority[] = ["low", "medium", "high"];
const BILLING_CYCLES: readonly BillingCycle[] = ["monthly", "yearly", "weekly"];
const IDEA_STATUSES: readonly IdeaStatus[] = ["seed", "drafting", "archived"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => isNonEmptyString(v));
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function isOptionalFiniteNumber(value: unknown): value is number | undefined {
  return (
    value === undefined || (typeof value === "number" && Number.isFinite(value))
  );
}

function isInEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return (
    typeof value === "string" && (allowed as readonly string[]).includes(value)
  );
}

function validateTodoMeta(raw: unknown): TodoMeta | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    !isInEnum(raw.status, TODO_STATUSES) ||
    !isInEnum(raw.priority, TODO_PRIORITIES) ||
    !isOptionalString(raw.dueDate) ||
    !isOptionalFiniteNumber(raw.estimateMinutes)
  ) {
    return null;
  }
  if (raw.estimateMinutes !== undefined && raw.estimateMinutes < 0) {
    return null;
  }
  return {
    status: raw.status,
    priority: raw.priority,
    ...(raw.dueDate !== undefined && raw.dueDate.trim() !== ""
      ? { dueDate: raw.dueDate.trim() }
      : {}),
    ...(raw.estimateMinutes !== undefined
      ? { estimateMinutes: raw.estimateMinutes }
      : {}),
  };
}

function validateShoppingMeta(raw: unknown): ShoppingMeta | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    typeof raw.purchased !== "boolean" ||
    typeof raw.quantity !== "number" ||
    !Number.isFinite(raw.quantity) ||
    raw.quantity < 0 ||
    !isOptionalString(raw.unit) ||
    !isOptionalFiniteNumber(raw.estimatedPriceYen) ||
    !isOptionalString(raw.storeName)
  ) {
    return null;
  }
  if (raw.estimatedPriceYen !== undefined && raw.estimatedPriceYen < 0) {
    return null;
  }
  return {
    purchased: raw.purchased,
    quantity: raw.quantity,
    ...(raw.unit !== undefined && raw.unit.trim() !== ""
      ? { unit: raw.unit.trim() }
      : {}),
    ...(raw.estimatedPriceYen !== undefined
      ? { estimatedPriceYen: raw.estimatedPriceYen }
      : {}),
    ...(raw.storeName !== undefined && raw.storeName.trim() !== ""
      ? { storeName: raw.storeName.trim() }
      : {}),
  };
}

function validateSubscriptionMeta(raw: unknown): SubscriptionMeta | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    typeof raw.active !== "boolean" ||
    typeof raw.amountYen !== "number" ||
    !Number.isFinite(raw.amountYen) ||
    raw.amountYen < 0 ||
    !isInEnum(raw.billingCycle, BILLING_CYCLES) ||
    !isOptionalString(raw.nextBillingDate) ||
    !isOptionalString(raw.paymentMethod) ||
    !isOptionalString(raw.cancelUrl)
  ) {
    return null;
  }
  return {
    active: raw.active,
    amountYen: raw.amountYen,
    billingCycle: raw.billingCycle,
    ...(raw.nextBillingDate !== undefined && raw.nextBillingDate.trim() !== ""
      ? { nextBillingDate: raw.nextBillingDate.trim() }
      : {}),
    ...(raw.paymentMethod !== undefined && raw.paymentMethod.trim() !== ""
      ? { paymentMethod: raw.paymentMethod.trim() }
      : {}),
    ...(raw.cancelUrl !== undefined && raw.cancelUrl.trim() !== ""
      ? { cancelUrl: raw.cancelUrl.trim() }
      : {}),
  };
}

function validatePlaceMeta(raw: unknown): PlaceMeta | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (
    typeof raw.visited !== "boolean" ||
    !isOptionalString(raw.area) ||
    !isOptionalString(raw.addressOrUrl) ||
    !isOptionalFiniteNumber(raw.rating) ||
    !isOptionalString(raw.budgetNote)
  ) {
    return null;
  }
  if (raw.rating !== undefined && (raw.rating < 0 || raw.rating > 5)) {
    return null;
  }
  return {
    visited: raw.visited,
    ...(raw.area !== undefined && raw.area.trim() !== ""
      ? { area: raw.area.trim() }
      : {}),
    ...(raw.addressOrUrl !== undefined && raw.addressOrUrl.trim() !== ""
      ? { addressOrUrl: raw.addressOrUrl.trim() }
      : {}),
    ...(raw.rating !== undefined ? { rating: raw.rating } : {}),
    ...(raw.budgetNote !== undefined && raw.budgetNote.trim() !== ""
      ? { budgetNote: raw.budgetNote.trim() }
      : {}),
  };
}

function validateIdeaMeta(raw: unknown): IdeaMeta | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (!isOptionalString(raw.category) || !isInEnum(raw.status, IDEA_STATUSES)) {
    return null;
  }
  return {
    status: raw.status,
    ...(raw.category !== undefined && raw.category.trim() !== ""
      ? { category: raw.category.trim() }
      : {}),
  };
}

function validateItem(raw: unknown, index: number): UnirkItem | string {
  if (!isRecord(raw)) {
    return `items[${index}] がオブジェクトではありません。`;
  }
  if (
    !isNonEmptyString(raw.id) ||
    !isInEnum<ItemKind>(raw.kind, ITEM_KINDS) ||
    !isNonEmptyString(raw.title) ||
    typeof raw.note !== "string" ||
    !isStringArray(raw.tags) ||
    !isStringArray(raw.contextIds) ||
    !isInEnum<VisibilityLevel>(raw.visibility, VISIBILITY_LEVELS) ||
    typeof raw.pinned !== "boolean" ||
    typeof raw.archived !== "boolean" ||
    !isNonEmptyString(raw.createdAt) ||
    !isNonEmptyString(raw.updatedAt)
  ) {
    return `items[${index}] の共通フィールドが不正です。`;
  }

  const base = {
    id: raw.id.trim(),
    title: raw.title.trim(),
    note: raw.note,
    tags: [...new Set(raw.tags)],
    contextIds: [...new Set(raw.contextIds)],
    visibility: raw.visibility,
    pinned: raw.pinned,
    archived: raw.archived,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };

  switch (raw.kind) {
    case "todo": {
      const meta = validateTodoMeta(raw.meta);
      if (!meta) return `items[${index}] の todo meta が不正です。`;
      return { ...base, kind: "todo", meta };
    }
    case "shopping": {
      const meta = validateShoppingMeta(raw.meta);
      if (!meta) return `items[${index}] の shopping meta が不正です。`;
      return { ...base, kind: "shopping", meta };
    }
    case "subscription": {
      const meta = validateSubscriptionMeta(raw.meta);
      if (!meta) return `items[${index}] の subscription meta が不正です。`;
      return { ...base, kind: "subscription", meta };
    }
    case "place": {
      const meta = validatePlaceMeta(raw.meta);
      if (!meta) return `items[${index}] の place meta が不正です。`;
      return { ...base, kind: "place", meta };
    }
    case "idea": {
      const meta = validateIdeaMeta(raw.meta);
      if (!meta) return `items[${index}] の idea meta が不正です。`;
      return { ...base, kind: "idea", meta };
    }
  }
}

function validateTag(raw: unknown, index: number): UnirkTag | string {
  if (!isRecord(raw)) {
    return `tags[${index}] がオブジェクトではありません。`;
  }
  if (
    !isNonEmptyString(raw.id) ||
    !isNonEmptyString(raw.name) ||
    !isNonEmptyString(raw.colorHex) ||
    !isInEnum<VisibilityLevel>(raw.visibility, VISIBILITY_LEVELS)
  ) {
    return `tags[${index}] のフィールドが不正です。`;
  }
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    colorHex: raw.colorHex.trim(),
    visibility: raw.visibility,
  };
}

function validateContext(raw: unknown, index: number): UnirkContext | string {
  if (!isRecord(raw)) {
    return `contexts[${index}] がオブジェクトではありません。`;
  }
  if (
    !isNonEmptyString(raw.id) ||
    !isNonEmptyString(raw.name) ||
    !isNonEmptyString(raw.icon) ||
    typeof raw.isWorkSafe !== "boolean" ||
    typeof raw.sortOrder !== "number" ||
    !Number.isFinite(raw.sortOrder)
  ) {
    return `contexts[${index}] のフィールドが不正です。`;
  }
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    icon: raw.icon.trim(),
    isWorkSafe: raw.isWorkSafe,
    sortOrder: raw.sortOrder,
  };
}

function validateSettings(raw: unknown): UnirkSettings | string {
  if (!isRecord(raw)) {
    return "settings がオブジェクトではありません。";
  }
  if (
    typeof raw.workModeEnabled !== "boolean" ||
    !isInEnum<ThemeMode>(raw.themeMode, THEME_MODES) ||
    !isNonEmptyString(raw.themeColor) ||
    typeof raw.reducedMotion !== "boolean" ||
    (raw.activeContextId !== null && !isNonEmptyString(raw.activeContextId))
  ) {
    return "settings のフィールドが不正です。";
  }
  return {
    id: "default",
    workModeEnabled: raw.workModeEnabled,
    themeMode: raw.themeMode,
    themeColor: raw.themeColor.trim(),
    reducedMotion: raw.reducedMotion,
    activeContextId: raw.activeContextId,
  };
}

/**
 * 現在のアプリ状態から JSON バックアップ用ペイロードを構築する
 */
export function createBackupPayload(
  data: {
    items: readonly UnirkItem[];
    tags: readonly UnirkTag[];
    contexts: readonly UnirkContext[];
    settings: UnirkSettings;
  },
  exportedAt: string = new Date().toISOString(),
): UnirkBackupPayload {
  return JSON.parse(
    JSON.stringify({
      schemaVersion: 1,
      exportedAt,
      appTitle: "UNIRK",
      items: [...data.items],
      tags: [...data.tags],
      contexts: [...data.contexts],
      settings: { ...data.settings, id: "default" },
    }),
  ) as UnirkBackupPayload;
}

/**
 * 現在のアプリ状態を整形済み JSON 文字列へシリアライズする
 */
export function serializeBackup(
  data: {
    items: readonly UnirkItem[];
    tags: readonly UnirkTag[];
    contexts: readonly UnirkContext[];
    settings: UnirkSettings;
  },
  exportedAt?: string,
): string {
  return JSON.stringify(createBackupPayload(data, exportedAt), null, 2);
}

/**
 * JSON 文字列を検証し、安全な UNIRK バックアップデータへパースする
 *
 * 1 項目でも不正なデータが含まれる場合は復元を行わずエラーを返す。
 */
export function parseAndValidateBackup(rawJson: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "JSON の構文が正しくありません。" };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: "バックアップのルート要素がオブジェクトではありません。",
    };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `未対応の schemaVersion です: ${String(parsed.schemaVersion)}`,
    };
  }

  if (!isNonEmptyString(parsed.exportedAt)) {
    return { ok: false, error: "exportedAt が欠落しています。" };
  }

  if (!Array.isArray(parsed.contexts)) {
    return { ok: false, error: "contexts 配列が欠落しています。" };
  }
  if (!Array.isArray(parsed.tags)) {
    return { ok: false, error: "tags 配列が欠落しています。" };
  }
  if (!Array.isArray(parsed.items)) {
    return { ok: false, error: "items 配列が欠落しています。" };
  }

  const contexts: UnirkContext[] = [];
  const contextIds = new Set<string>();
  for (let i = 0; i < parsed.contexts.length; i += 1) {
    const res = validateContext(parsed.contexts[i], i);
    if (typeof res === "string") {
      return { ok: false, error: res };
    }
    if (contextIds.has(res.id)) {
      return { ok: false, error: `contexts に重複 ID があります: ${res.id}` };
    }
    contextIds.add(res.id);
    contexts.push(res);
  }

  const tags: UnirkTag[] = [];
  const tagIds = new Set<string>();
  for (let i = 0; i < parsed.tags.length; i += 1) {
    const res = validateTag(parsed.tags[i], i);
    if (typeof res === "string") {
      return { ok: false, error: res };
    }
    if (tagIds.has(res.id)) {
      return { ok: false, error: `tags に重複 ID があります: ${res.id}` };
    }
    tagIds.add(res.id);
    tags.push(res);
  }

  const items: UnirkItem[] = [];
  const itemIds = new Set<string>();
  for (let i = 0; i < parsed.items.length; i += 1) {
    const res = validateItem(parsed.items[i], i);
    if (typeof res === "string") {
      return { ok: false, error: res };
    }
    if (itemIds.has(res.id)) {
      return { ok: false, error: `items に重複 ID があります: ${res.id}` };
    }
    itemIds.add(res.id);
    items.push(res);
  }

  const settingsRes = validateSettings(parsed.settings);
  if (typeof settingsRes === "string") {
    return { ok: false, error: settingsRes };
  }

  return {
    ok: true,
    payload: {
      schemaVersion: 1,
      exportedAt: parsed.exportedAt,
      appTitle: isNonEmptyString(parsed.appTitle) ? parsed.appTitle : "UNIRK",
      items,
      tags,
      contexts,
      settings: settingsRes,
    },
  };
}
