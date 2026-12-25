/** JSON バックアップのシリアライズおよび厳格バリデーション付きパーサー */

import { clonePlain } from "./db.ts";
import { ITEM_KINDS, THEME_MODES, VISIBILITY_LEVELS } from "./types.ts";
import type {
  BillingCycle,
  IdeaMeta,
  IdeaStatus,
  ItemKind,
  PlaceMeta,
  ShoppingMeta,
  SubscriptionMeta,
  ThemeMode,
  TodoMeta,
  TodoPriority,
  TodoStatus,
  UnirkBackupPayload,
  UnirkContext,
  UnirkItem,
  UnirkSettings,
  UnirkTag,
  VisibilityLevel,
} from "./types.ts";
import {
  containsPrototypePollutionKey,
  hasForbiddenUrlScheme,
  isSafePlainRecord,
  isValidCalendarDateIso,
  isValidHexColor,
  isValidSafeAmountYen,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_CONTEXTS,
  MAX_BACKUP_ITEMS,
  MAX_BACKUP_TAGS,
  MAX_SAFE_ESTIMATE_MINUTES,
  MAX_SAFE_QUANTITY,
  sanitizeExternalHttpUrl,
} from "./validation.ts";
import { validateWorkModeUnlockConfig } from "./workModeLock.ts";

/** バックアップ検証結果 */
export type BackupParseResult =
  { ok: true; payload: UnirkBackupPayload } | { ok: false; error: string };

const TODO_STATUSES: readonly TodoStatus[] = ["todo", "doing", "done"];
const TODO_PRIORITIES: readonly TodoPriority[] = ["low", "medium", "high"];
const BILLING_CYCLES: readonly BillingCycle[] = ["monthly", "yearly", "weekly"];
const IDEA_STATUSES: readonly IdeaStatus[] = ["seed", "drafting", "archived"];
const TEXT_ENCODER = new TextEncoder();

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
  if (!isSafePlainRecord(raw)) {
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
  if (
    raw.estimateMinutes !== undefined &&
    (raw.estimateMinutes < 0 || raw.estimateMinutes > MAX_SAFE_ESTIMATE_MINUTES)
  ) {
    return null;
  }
  const trimmedDue = raw.dueDate?.trim();
  if (trimmedDue && !isValidCalendarDateIso(trimmedDue)) {
    return null;
  }
  return {
    status: raw.status,
    priority: raw.priority,
    ...(trimmedDue ? { dueDate: trimmedDue } : {}),
    ...(raw.estimateMinutes !== undefined
      ? { estimateMinutes: raw.estimateMinutes }
      : {}),
  };
}

function validateShoppingMeta(raw: unknown): ShoppingMeta | null {
  if (!isSafePlainRecord(raw)) {
    return null;
  }
  if (
    typeof raw.purchased !== "boolean" ||
    typeof raw.quantity !== "number" ||
    !Number.isFinite(raw.quantity) ||
    raw.quantity < 0 ||
    raw.quantity > MAX_SAFE_QUANTITY ||
    !isOptionalString(raw.unit) ||
    !isOptionalFiniteNumber(raw.estimatedPriceYen) ||
    !isOptionalString(raw.storeName)
  ) {
    return null;
  }
  if (
    raw.estimatedPriceYen !== undefined &&
    !isValidSafeAmountYen(raw.estimatedPriceYen)
  ) {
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
  if (!isSafePlainRecord(raw)) {
    return null;
  }
  if (
    typeof raw.active !== "boolean" ||
    !isValidSafeAmountYen(raw.amountYen) ||
    !isInEnum(raw.billingCycle, BILLING_CYCLES) ||
    !isOptionalString(raw.nextBillingDate) ||
    !isOptionalString(raw.paymentMethod) ||
    !isOptionalString(raw.cancelUrl)
  ) {
    return null;
  }
  const trimmedNextBilling = raw.nextBillingDate?.trim();
  if (trimmedNextBilling && !isValidCalendarDateIso(trimmedNextBilling)) {
    return null;
  }
  let safeCancelUrl: string | undefined;
  const trimmedCancelUrl = raw.cancelUrl?.trim();
  if (trimmedCancelUrl) {
    const normalized = sanitizeExternalHttpUrl(trimmedCancelUrl);
    if (!normalized) {
      return null;
    }
    safeCancelUrl = normalized;
  }
  return {
    active: raw.active,
    amountYen: raw.amountYen,
    billingCycle: raw.billingCycle,
    ...(trimmedNextBilling ? { nextBillingDate: trimmedNextBilling } : {}),
    ...(raw.paymentMethod !== undefined && raw.paymentMethod.trim() !== ""
      ? { paymentMethod: raw.paymentMethod.trim() }
      : {}),
    ...(safeCancelUrl ? { cancelUrl: safeCancelUrl } : {}),
  };
}

function validatePlaceMeta(raw: unknown): PlaceMeta | null {
  if (!isSafePlainRecord(raw)) {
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
  const trimmedAddressOrUrl = raw.addressOrUrl?.trim();
  if (trimmedAddressOrUrl && hasForbiddenUrlScheme(trimmedAddressOrUrl)) {
    return null;
  }
  return {
    visited: raw.visited,
    ...(raw.area !== undefined && raw.area.trim() !== ""
      ? { area: raw.area.trim() }
      : {}),
    ...(trimmedAddressOrUrl ? { addressOrUrl: trimmedAddressOrUrl } : {}),
    ...(raw.rating !== undefined ? { rating: raw.rating } : {}),
    ...(raw.budgetNote !== undefined && raw.budgetNote.trim() !== ""
      ? { budgetNote: raw.budgetNote.trim() }
      : {}),
  };
}

function validateIdeaMeta(raw: unknown): IdeaMeta | null {
  if (!isSafePlainRecord(raw)) {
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
  if (!isSafePlainRecord(raw)) {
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
  if (!isSafePlainRecord(raw)) {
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
  const colorHex = raw.colorHex.trim();
  if (!isValidHexColor(colorHex)) {
    const rawColor: string = raw.colorHex;
    return `tags[${index}].colorHex が不正な HEX カラーです: ${rawColor.trim()}`;
  }
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    colorHex,
    visibility: raw.visibility,
  };
}

function validateContext(raw: unknown, index: number): UnirkContext | string {
  if (!isSafePlainRecord(raw)) {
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
  if (!isSafePlainRecord(raw)) {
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
  const themeColor = raw.themeColor.trim();
  if (!isValidHexColor(themeColor)) {
    const rawThemeColor: string = raw.themeColor;
    return `settings.themeColor が不正な HEX カラーです: ${rawThemeColor.trim()}`;
  }

  let workModeUnlock: UnirkSettings["workModeUnlock"];
  if (raw.workModeUnlock !== undefined) {
    const validatedUnlock = validateWorkModeUnlockConfig(raw.workModeUnlock);
    if (typeof validatedUnlock === "string") {
      return validatedUnlock;
    }
    workModeUnlock = validatedUnlock;
  }

  return {
    id: "default",
    workModeEnabled: raw.workModeEnabled,
    themeMode: raw.themeMode,
    themeColor,
    reducedMotion: raw.reducedMotion,
    activeContextId: raw.activeContextId,
    ...(workModeUnlock ? { workModeUnlock } : {}),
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
  return clonePlain<UnirkBackupPayload>({
    schemaVersion: 1,
    exportedAt,
    appTitle: "UNIRK",
    items: [...data.items],
    tags: [...data.tags],
    contexts: [...data.contexts],
    settings: { ...data.settings, id: "default" },
  });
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
 * ファイルサイズ上限（16 MB）・件数上限・厳格 HEX カラー・安全な URL スキーム・
 * 実在カレンダー日付・金額上限をすべて検証し、1 項目でも不正なら復元を行わずエラーを返す。
 */
export function parseAndValidateBackup(rawJson: string): BackupParseResult {
  if (typeof rawJson !== "string") {
    return { ok: false, error: "バックアップデータが文字列ではありません。" };
  }
  const byteLength = TEXT_ENCODER.encode(rawJson).byteLength;
  if (byteLength > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      error: "バックアップサイズが上限（16 MB）を超えています。",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "JSON の構文が正しくありません。" };
  }

  if (containsPrototypePollutionKey(parsed)) {
    return {
      ok: false,
      error: "バックアップデータに許可されていないキーが含まれています。",
    };
  }

  if (!isSafePlainRecord(parsed)) {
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

  if (parsed.contexts.length > MAX_BACKUP_CONTEXTS) {
    return {
      ok: false,
      error: `contexts の件数が上限（${MAX_BACKUP_CONTEXTS} 件）を超えています。`,
    };
  }
  if (parsed.tags.length > MAX_BACKUP_TAGS) {
    return {
      ok: false,
      error: `tags の件数が上限（${MAX_BACKUP_TAGS} 件）を超えています。`,
    };
  }
  if (parsed.items.length > MAX_BACKUP_ITEMS) {
    return {
      ok: false,
      error: `items の件数が上限（${MAX_BACKUP_ITEMS} 件）を超えています。`,
    };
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
