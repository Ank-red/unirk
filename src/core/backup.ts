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
  const status = raw["status"];
  const priority = raw["priority"];
  const dueDate = raw["dueDate"];
  const estimateMinutes = raw["estimateMinutes"];
  if (
    !isInEnum(status, TODO_STATUSES) ||
    !isInEnum(priority, TODO_PRIORITIES) ||
    !isOptionalString(dueDate) ||
    !isOptionalFiniteNumber(estimateMinutes)
  ) {
    return null;
  }
  if (
    estimateMinutes !== undefined &&
    (estimateMinutes < 0 || estimateMinutes > MAX_SAFE_ESTIMATE_MINUTES)
  ) {
    return null;
  }
  const trimmedDue = dueDate?.trim();
  if (trimmedDue && !isValidCalendarDateIso(trimmedDue)) {
    return null;
  }
  return {
    status,
    priority,
    ...(trimmedDue ? { dueDate: trimmedDue } : {}),
    ...(estimateMinutes !== undefined ? { estimateMinutes } : {}),
  };
}

function validateShoppingMeta(raw: unknown): ShoppingMeta | null {
  if (!isSafePlainRecord(raw)) {
    return null;
  }
  const purchased = raw["purchased"];
  const quantity = raw["quantity"];
  const unit = raw["unit"];
  const estimatedPriceYen = raw["estimatedPriceYen"];
  const storeName = raw["storeName"];
  if (
    typeof purchased !== "boolean" ||
    typeof quantity !== "number" ||
    !Number.isFinite(quantity) ||
    quantity < 0 ||
    quantity > MAX_SAFE_QUANTITY ||
    !isOptionalString(unit) ||
    !isOptionalFiniteNumber(estimatedPriceYen) ||
    !isOptionalString(storeName)
  ) {
    return null;
  }
  if (
    estimatedPriceYen !== undefined &&
    !isValidSafeAmountYen(estimatedPriceYen)
  ) {
    return null;
  }
  return {
    purchased,
    quantity,
    ...(unit !== undefined && unit.trim() !== "" ? { unit: unit.trim() } : {}),
    ...(estimatedPriceYen !== undefined ? { estimatedPriceYen } : {}),
    ...(storeName !== undefined && storeName.trim() !== ""
      ? { storeName: storeName.trim() }
      : {}),
  };
}

function validateSubscriptionMeta(raw: unknown): SubscriptionMeta | null {
  if (!isSafePlainRecord(raw)) {
    return null;
  }
  const active = raw["active"];
  const amountYen = raw["amountYen"];
  const billingCycle = raw["billingCycle"];
  const nextBillingDate = raw["nextBillingDate"];
  const paymentMethod = raw["paymentMethod"];
  const cancelUrl = raw["cancelUrl"];
  if (
    typeof active !== "boolean" ||
    !isValidSafeAmountYen(amountYen) ||
    !isInEnum(billingCycle, BILLING_CYCLES) ||
    !isOptionalString(nextBillingDate) ||
    !isOptionalString(paymentMethod) ||
    !isOptionalString(cancelUrl)
  ) {
    return null;
  }
  const trimmedNextBilling = nextBillingDate?.trim();
  if (trimmedNextBilling && !isValidCalendarDateIso(trimmedNextBilling)) {
    return null;
  }
  let safeCancelUrl: string | undefined;
  const trimmedCancelUrl = cancelUrl?.trim();
  if (trimmedCancelUrl) {
    const normalized = sanitizeExternalHttpUrl(trimmedCancelUrl);
    if (!normalized) {
      return null;
    }
    safeCancelUrl = normalized;
  }
  return {
    active,
    amountYen,
    billingCycle,
    ...(trimmedNextBilling ? { nextBillingDate: trimmedNextBilling } : {}),
    ...(paymentMethod !== undefined && paymentMethod.trim() !== ""
      ? { paymentMethod: paymentMethod.trim() }
      : {}),
    ...(safeCancelUrl ? { cancelUrl: safeCancelUrl } : {}),
  };
}

function validatePlaceMeta(raw: unknown): PlaceMeta | null {
  if (!isSafePlainRecord(raw)) {
    return null;
  }
  const visited = raw["visited"];
  const area = raw["area"];
  const addressOrUrl = raw["addressOrUrl"];
  const rating = raw["rating"];
  const budgetNote = raw["budgetNote"];
  if (
    typeof visited !== "boolean" ||
    !isOptionalString(area) ||
    !isOptionalString(addressOrUrl) ||
    !isOptionalFiniteNumber(rating) ||
    !isOptionalString(budgetNote)
  ) {
    return null;
  }
  if (rating !== undefined && (rating < 0 || rating > 5)) {
    return null;
  }
  const trimmedAddressOrUrl = addressOrUrl?.trim();
  if (trimmedAddressOrUrl && hasForbiddenUrlScheme(trimmedAddressOrUrl)) {
    return null;
  }
  return {
    visited,
    ...(area !== undefined && area.trim() !== "" ? { area: area.trim() } : {}),
    ...(trimmedAddressOrUrl ? { addressOrUrl: trimmedAddressOrUrl } : {}),
    ...(rating !== undefined ? { rating } : {}),
    ...(budgetNote !== undefined && budgetNote.trim() !== ""
      ? { budgetNote: budgetNote.trim() }
      : {}),
  };
}

function validateIdeaMeta(raw: unknown): IdeaMeta | null {
  if (!isSafePlainRecord(raw)) {
    return null;
  }
  const category = raw["category"];
  const status = raw["status"];
  if (!isOptionalString(category) || !isInEnum(status, IDEA_STATUSES)) {
    return null;
  }
  return {
    status,
    ...(category !== undefined && category.trim() !== ""
      ? { category: category.trim() }
      : {}),
  };
}

function buildValidatedItemByKind(
  kind: ItemKind,
  base: Omit<UnirkItem, "kind" | "meta">,
  rawMeta: unknown,
  index: number,
): UnirkItem | string {
  switch (kind) {
    case "todo": {
      const meta = validateTodoMeta(rawMeta);
      return meta
        ? { ...base, kind: "todo", meta }
        : `items[${index}] の todo meta が不正です。`;
    }
    case "shopping": {
      const meta = validateShoppingMeta(rawMeta);
      return meta
        ? { ...base, kind: "shopping", meta }
        : `items[${index}] の shopping meta が不正です。`;
    }
    case "subscription": {
      const meta = validateSubscriptionMeta(rawMeta);
      return meta
        ? { ...base, kind: "subscription", meta }
        : `items[${index}] の subscription meta が不正です。`;
    }
    case "place": {
      const meta = validatePlaceMeta(rawMeta);
      return meta
        ? { ...base, kind: "place", meta }
        : `items[${index}] の place meta が不正です。`;
    }
    case "idea": {
      const meta = validateIdeaMeta(rawMeta);
      return meta
        ? { ...base, kind: "idea", meta }
        : `items[${index}] の idea meta が不正です。`;
    }
  }
}

function validateItem(raw: unknown, index: number): UnirkItem | string {
  if (!isSafePlainRecord(raw)) {
    return `items[${index}] がオブジェクトではありません。`;
  }
  const id = raw["id"];
  const kind = raw["kind"];
  const title = raw["title"];
  const note = raw["note"];
  const tags = raw["tags"];
  const contextIds = raw["contextIds"];
  const visibility = raw["visibility"];
  const pinned = raw["pinned"];
  const archived = raw["archived"];
  const createdAt = raw["createdAt"];
  const updatedAt = raw["updatedAt"];
  if (
    !isNonEmptyString(id) ||
    !isInEnum<ItemKind>(kind, ITEM_KINDS) ||
    !isNonEmptyString(title) ||
    typeof note !== "string" ||
    !isStringArray(tags) ||
    !isStringArray(contextIds) ||
    !isInEnum<VisibilityLevel>(visibility, VISIBILITY_LEVELS) ||
    typeof pinned !== "boolean" ||
    typeof archived !== "boolean" ||
    !isNonEmptyString(createdAt) ||
    !isNonEmptyString(updatedAt)
  ) {
    return `items[${index}] の共通フィールドが不正です。`;
  }

  const base = {
    id: id.trim(),
    title: title.trim(),
    note,
    tags: [...new Set(tags)],
    contextIds: [...new Set(contextIds)],
    visibility,
    pinned,
    archived,
    createdAt,
    updatedAt,
  };

  return buildValidatedItemByKind(kind, base, raw["meta"], index);
}

function validateTag(raw: unknown, index: number): UnirkTag | string {
  if (!isSafePlainRecord(raw)) {
    return `tags[${index}] がオブジェクトではありません。`;
  }
  const id = raw["id"];
  const name = raw["name"];
  const rawColorHex = raw["colorHex"];
  const visibility = raw["visibility"];
  if (
    !isNonEmptyString(id) ||
    !isNonEmptyString(name) ||
    !isNonEmptyString(rawColorHex) ||
    !isInEnum<VisibilityLevel>(visibility, VISIBILITY_LEVELS)
  ) {
    return `tags[${index}] のフィールドが不正です。`;
  }
  const colorHex = rawColorHex.trim();
  if (!isValidHexColor(colorHex)) {
    return `tags[${index}].colorHex が不正な HEX カラーです: ${rawColorHex.trim()}`;
  }
  return {
    id: id.trim(),
    name: name.trim(),
    colorHex,
    visibility,
  };
}

function validateContext(raw: unknown, index: number): UnirkContext | string {
  if (!isSafePlainRecord(raw)) {
    return `contexts[${index}] がオブジェクトではありません。`;
  }
  const id = raw["id"];
  const name = raw["name"];
  const icon = raw["icon"];
  const isWorkSafe = raw["isWorkSafe"];
  const sortOrder = raw["sortOrder"];
  if (
    !isNonEmptyString(id) ||
    !isNonEmptyString(name) ||
    !isNonEmptyString(icon) ||
    typeof isWorkSafe !== "boolean" ||
    typeof sortOrder !== "number" ||
    !Number.isFinite(sortOrder)
  ) {
    return `contexts[${index}] のフィールドが不正です。`;
  }
  return {
    id: id.trim(),
    name: name.trim(),
    icon: icon.trim(),
    isWorkSafe,
    sortOrder,
  };
}

function validateSettings(raw: unknown): UnirkSettings | string {
  if (!isSafePlainRecord(raw)) {
    return "settings がオブジェクトではありません。";
  }
  const workModeEnabled = raw["workModeEnabled"];
  const themeMode = raw["themeMode"];
  const rawThemeColor = raw["themeColor"];
  const reducedMotion = raw["reducedMotion"];
  const activeContextId = raw["activeContextId"];
  if (
    typeof workModeEnabled !== "boolean" ||
    !isInEnum<ThemeMode>(themeMode, THEME_MODES) ||
    !isNonEmptyString(rawThemeColor) ||
    typeof reducedMotion !== "boolean" ||
    (activeContextId !== null && !isNonEmptyString(activeContextId))
  ) {
    return "settings のフィールドが不正です。";
  }
  const themeColor = rawThemeColor.trim();
  if (!isValidHexColor(themeColor)) {
    return `settings.themeColor が不正な HEX カラーです: ${rawThemeColor.trim()}`;
  }

  let workModeUnlock: UnirkSettings["workModeUnlock"];
  const rawUnlock = raw["workModeUnlock"];
  if (rawUnlock !== undefined) {
    const validatedUnlock = validateWorkModeUnlockConfig(rawUnlock);
    if (typeof validatedUnlock === "string") {
      return validatedUnlock;
    }
    workModeUnlock = validatedUnlock;
  }

  return {
    id: "default",
    workModeEnabled,
    themeMode,
    themeColor,
    reducedMotion,
    activeContextId,
    ...(workModeUnlock ? { workModeUnlock } : {}),
  };
}

/** 現在のアプリ状態から JSON バックアップ用ペイロードを構築する */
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

/** 現在のアプリ状態を整形済み JSON 文字列へシリアライズする */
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

function validateUniqueEntityList<T extends { id: string }>(
  rawList: unknown,
  maxCount: number,
  label: string,
  validator: (raw: unknown, index: number) => T | string,
): T[] | string {
  if (!Array.isArray(rawList)) {
    return `${label} 配列が欠落しています。`;
  }
  if (rawList.length > maxCount) {
    return `${label} の件数が上限（${maxCount} 件）を超えています。`;
  }
  const list: T[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawList.length; i += 1) {
    const res = validator(rawList[i], i);
    if (typeof res === "string") {
      return res;
    }
    if (seenIds.has(res.id)) {
      return `${label} に重複 ID があります: ${res.id}`;
    }
    seenIds.add(res.id);
    list.push(res);
  }
  return list;
}

/**
 * JSON 文字列を検証し、安全な UNIRK バックアップデータへパースする
 *
 * ファイルサイズ上限（16 MB）・件数上限・厳格 HEX カラー・安全な URL スキーム・ 実在カレンダー日付・金額上限をすべて検証し、1
 * 項目でも不正なら復元を行わずエラーを返す。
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

  if (parsed["schemaVersion"] !== 1) {
    return {
      ok: false,
      error: `未対応の schemaVersion です: ${String(parsed["schemaVersion"])}`,
    };
  }

  const exportedAt = parsed["exportedAt"];
  if (!isNonEmptyString(exportedAt)) {
    return { ok: false, error: "exportedAt が欠落しています。" };
  }

  const contexts = validateUniqueEntityList(
    parsed["contexts"],
    MAX_BACKUP_CONTEXTS,
    "contexts",
    validateContext,
  );
  if (typeof contexts === "string") {
    return { ok: false, error: contexts };
  }

  const tags = validateUniqueEntityList(
    parsed["tags"],
    MAX_BACKUP_TAGS,
    "tags",
    validateTag,
  );
  if (typeof tags === "string") {
    return { ok: false, error: tags };
  }

  const items = validateUniqueEntityList(
    parsed["items"],
    MAX_BACKUP_ITEMS,
    "items",
    validateItem,
  );
  if (typeof items === "string") {
    return { ok: false, error: items };
  }

  const settingsRes = validateSettings(parsed["settings"]);
  if (typeof settingsRes === "string") {
    return { ok: false, error: settingsRes };
  }

  const rawAppTitle = parsed["appTitle"];
  return {
    ok: true,
    payload: {
      schemaVersion: 1,
      exportedAt,
      appTitle: isNonEmptyString(rawAppTitle) ? rawAppTitle : "UNIRK",
      items,
      tags,
      contexts,
      settings: settingsRes,
    },
  };
}
