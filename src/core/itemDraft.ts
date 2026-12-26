/** 判別可能なアイテム入力ドラフト型および変換・検証ロジック */

import type {
  BillingCycle,
  IdeaStatus,
  ItemKind,
  TodoPriority,
  TodoStatus,
  UnirkItem,
  VisibilityLevel,
} from "./types.ts";
import {
  hasForbiddenUrlScheme,
  isValidCalendarDateIso,
  MAX_SAFE_ESTIMATE_MINUTES,
  MAX_SAFE_QUANTITY,
  MAX_SAFE_YEN_AMOUNT,
  sanitizeExternalHttpUrl,
} from "./validation.ts";

/** ToDo 入力用メタドラフト */
export interface TodoMetaDraft {
  status: TodoStatus;
  priority: TodoPriority;
  dueDate: string;
  estimateMinutes: string;
}

/** 買い物入力用メタドラフト */
export interface ShoppingMetaDraft {
  purchased: boolean;
  quantity: string;
  unit: string;
  estimatedPriceYen: string;
  storeName: string;
}

/** サブスクリプション入力用メタドラフト */
export interface SubscriptionMetaDraft {
  active: boolean;
  amountYen: string;
  billingCycle: BillingCycle;
  nextBillingDate: string;
  paymentMethod: string;
  cancelUrl: string;
}

/** 行きたい場所入力用メタドラフト */
export interface PlaceMetaDraft {
  visited: boolean;
  area: string;
  addressOrUrl: string;
  rating: string;
  budgetNote: string;
}

/** アイデア入力用メタドラフト */
export interface IdeaMetaDraft {
  category: string;
  status: IdeaStatus;
}

/** 種別ごとのメタドラフト対応表 */
export interface ItemMetaDraftMap {
  todo: TodoMetaDraft;
  shopping: ShoppingMetaDraft;
  subscription: SubscriptionMetaDraft;
  place: PlaceMetaDraft;
  idea: IdeaMetaDraft;
}

/** 統一アイテム入力ドラフトの共通フィールド */
export interface ItemDraftBase {
  title: string;
  note: string;
  tags: string[];
  contextIds: string[];
  visibility: VisibilityLevel;
  pinned: boolean;
  archived: boolean;
}

/** 種別とメタドラフトが厳密に紐づいた判別共用体 */
export type ItemDraft = {
  [K in ItemKind]: ItemDraftBase & {
    kind: K;
    meta: ItemMetaDraftMap[K];
  };
}[ItemKind];

function createId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 種別ごとの既定メタドラフトを生成する */
function createDefaultMetaDraft<K extends ItemKind>(
  kind: K,
): ItemMetaDraftMap[K] {
  switch (kind) {
    case "todo":
      return {
        status: "todo",
        priority: "medium",
        dueDate: "",
        estimateMinutes: "",
      } as ItemMetaDraftMap[K];
    case "shopping":
      return {
        purchased: false,
        quantity: "1",
        unit: "",
        estimatedPriceYen: "",
        storeName: "",
      } as ItemMetaDraftMap[K];
    case "subscription":
      return {
        active: true,
        amountYen: "",
        billingCycle: "monthly",
        nextBillingDate: "",
        paymentMethod: "",
        cancelUrl: "",
      } as ItemMetaDraftMap[K];
    case "place":
      return {
        visited: false,
        area: "",
        addressOrUrl: "",
        rating: "",
        budgetNote: "",
      } as ItemMetaDraftMap[K];
    case "idea":
      return {
        category: "",
        status: "seed",
      } as ItemMetaDraftMap[K];
  }
}

function formatOptionalNumber(value: number | undefined): string {
  return value !== undefined ? String(value) : "";
}

function createDraftFromExistingItem(
  source: UnirkItem,
  base: ItemDraftBase,
): ItemDraft {
  switch (source.kind) {
    case "todo":
      return {
        ...base,
        kind: "todo",
        meta: {
          status: source.meta.status,
          priority: source.meta.priority,
          dueDate: source.meta.dueDate ?? "",
          estimateMinutes: formatOptionalNumber(source.meta.estimateMinutes),
        },
      };
    case "shopping":
      return {
        ...base,
        kind: "shopping",
        meta: {
          purchased: source.meta.purchased,
          quantity: String(source.meta.quantity),
          unit: source.meta.unit ?? "",
          estimatedPriceYen: formatOptionalNumber(
            source.meta.estimatedPriceYen,
          ),
          storeName: source.meta.storeName ?? "",
        },
      };
    case "subscription":
      return {
        ...base,
        kind: "subscription",
        meta: {
          active: source.meta.active,
          amountYen: String(source.meta.amountYen),
          billingCycle: source.meta.billingCycle,
          nextBillingDate: source.meta.nextBillingDate ?? "",
          paymentMethod: source.meta.paymentMethod ?? "",
          cancelUrl: source.meta.cancelUrl ?? "",
        },
      };
    case "place":
      return {
        ...base,
        kind: "place",
        meta: {
          visited: source.meta.visited,
          area: source.meta.area ?? "",
          addressOrUrl: source.meta.addressOrUrl ?? "",
          rating: formatOptionalNumber(source.meta.rating),
          budgetNote: source.meta.budgetNote ?? "",
        },
      };
    case "idea":
      return {
        ...base,
        kind: "idea",
        meta: {
          category: source.meta.category ?? "",
          status: source.meta.status,
        },
      };
  }
}

/** 新規または編集用の判別型 ItemDraft を生成する */
export function createItemDraft(
  source: UnirkItem | null,
  defaultKind: ItemKind,
  workModeEnabled: boolean,
  defaultContextId: string | null,
): ItemDraft {
  if (!source) {
    const base: ItemDraftBase = {
      title: "",
      note: "",
      tags: [],
      contextIds: defaultContextId ? [defaultContextId] : [],
      visibility: workModeEnabled ? "work" : "personal",
      pinned: false,
      archived: false,
    };
    return switchItemDraftKind(
      { ...base, kind: "todo", meta: createDefaultMetaDraft("todo") },
      defaultKind,
    );
  }

  const base: ItemDraftBase = {
    title: source.title,
    note: source.note,
    tags: [...source.tags],
    contextIds: [...source.contextIds],
    visibility: workModeEnabled ? "work" : source.visibility,
    pinned: source.pinned,
    archived: source.archived,
  };

  return createDraftFromExistingItem(source, base);
}

/** 共通フィールドを維持したままドラフトの種別とメタドラフトを切り替える */
export function switchItemDraftKind(
  draft: ItemDraft,
  nextKind: ItemKind,
): ItemDraft {
  const base: ItemDraftBase = {
    title: draft.title,
    note: draft.note,
    tags: [...draft.tags],
    contextIds: [...draft.contextIds],
    visibility: draft.visibility,
    pinned: draft.pinned,
    archived: draft.archived,
  };
  switch (nextKind) {
    case "todo":
      return { ...base, kind: "todo", meta: createDefaultMetaDraft("todo") };
    case "shopping":
      return {
        ...base,
        kind: "shopping",
        meta: createDefaultMetaDraft("shopping"),
      };
    case "subscription":
      return {
        ...base,
        kind: "subscription",
        meta: createDefaultMetaDraft("subscription"),
      };
    case "place":
      return { ...base, kind: "place", meta: createDefaultMetaDraft("place") };
    case "idea":
      return { ...base, kind: "idea", meta: createDefaultMetaDraft("idea") };
  }
}

function parseOptionalBoundedNumber(
  raw: string,
  maxValue: number,
): { ok: true; value: number | undefined } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: undefined };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > maxValue) {
    return { ok: false };
  }
  return { ok: true, value: num };
}

/** アイテム変換結果 */
type BuildItemResult =
  { ok: true; item: UnirkItem } | { ok: false; error: string };

/** アイテム下書き変換時のコンテキスト */
export interface BuildItemContext {
  existing: UnirkItem | null;
  nowIso: string;
  workModeEnabled: boolean;
  allowedTagIds: ReadonlySet<string>;
  allowedContextIds: ReadonlySet<string>;
}

type ItemBaseFields = Omit<UnirkItem, "kind" | "meta">;

function buildTodoItem(
  base: ItemBaseFields,
  meta: Extract<ItemDraft, { kind: "todo" }>["meta"],
): BuildItemResult {
  const estimateRes = parseOptionalBoundedNumber(
    meta.estimateMinutes,
    MAX_SAFE_ESTIMATE_MINUTES,
  );
  if (!estimateRes.ok) {
    return {
      ok: false,
      error: "見積時間（分）は 0 以上の有効な数値で入力してください。",
    };
  }
  const dueDate = meta.dueDate.trim();
  if (dueDate && !isValidCalendarDateIso(dueDate)) {
    return {
      ok: false,
      error: "期限日は実在する YYYY-MM-DD 形式で入力してください。",
    };
  }
  return {
    ok: true,
    item: {
      ...base,
      kind: "todo",
      meta: {
        status: meta.status,
        priority: meta.priority,
        ...(dueDate ? { dueDate } : {}),
        ...(estimateRes.value !== undefined
          ? { estimateMinutes: estimateRes.value }
          : {}),
      },
    },
  };
}

function buildShoppingItem(
  base: ItemBaseFields,
  meta: Extract<ItemDraft, { kind: "shopping" }>["meta"],
): BuildItemResult {
  const qtyRes = parseOptionalBoundedNumber(meta.quantity, MAX_SAFE_QUANTITY);
  if (!qtyRes.ok) {
    return {
      ok: false,
      error: "数量は 0 以上の有効な数値で入力してください。",
    };
  }
  const priceRes = parseOptionalBoundedNumber(
    meta.estimatedPriceYen,
    MAX_SAFE_YEN_AMOUNT,
  );
  if (!priceRes.ok) {
    return {
      ok: false,
      error: "予想価格（円）は 0〜1兆円の範囲で入力してください。",
    };
  }
  const unit = meta.unit.trim();
  const storeName = meta.storeName.trim();
  return {
    ok: true,
    item: {
      ...base,
      kind: "shopping",
      meta: {
        purchased: meta.purchased,
        quantity: qtyRes.value ?? 1,
        ...(unit ? { unit } : {}),
        ...(priceRes.value !== undefined
          ? { estimatedPriceYen: priceRes.value }
          : {}),
        ...(storeName ? { storeName } : {}),
      },
    },
  };
}

function buildSubscriptionItem(
  base: ItemBaseFields,
  meta: Extract<ItemDraft, { kind: "subscription" }>["meta"],
): BuildItemResult {
  const amountRes = parseOptionalBoundedNumber(
    meta.amountYen,
    MAX_SAFE_YEN_AMOUNT,
  );
  if (!amountRes.ok) {
    return {
      ok: false,
      error: "請求金額（円）は 0〜1兆円の範囲で入力してください。",
    };
  }
  const nextBillingDate = meta.nextBillingDate.trim();
  if (nextBillingDate && !isValidCalendarDateIso(nextBillingDate)) {
    return {
      ok: false,
      error: "次回請求日は実在する YYYY-MM-DD 形式で入力してください。",
    };
  }
  const paymentMethod = meta.paymentMethod.trim();
  const rawCancelUrl = meta.cancelUrl.trim();
  let safeCancelUrl: string | undefined;
  if (rawCancelUrl) {
    const sanitized = sanitizeExternalHttpUrl(rawCancelUrl);
    if (!sanitized) {
      return {
        ok: false,
        error:
          "管理・解約 URL は http:// または https:// で始まる有効な URL を入力してください。",
      };
    }
    safeCancelUrl = sanitized;
  }
  return {
    ok: true,
    item: {
      ...base,
      kind: "subscription",
      meta: {
        active: meta.active,
        amountYen: amountRes.value ?? 0,
        billingCycle: meta.billingCycle,
        ...(nextBillingDate ? { nextBillingDate } : {}),
        ...(paymentMethod ? { paymentMethod } : {}),
        ...(safeCancelUrl ? { cancelUrl: safeCancelUrl } : {}),
      },
    },
  };
}

function buildPlaceItem(
  base: ItemBaseFields,
  meta: Extract<ItemDraft, { kind: "place" }>["meta"],
): BuildItemResult {
  const area = meta.area.trim();
  const rawAddressOrUrl = meta.addressOrUrl.trim();
  if (rawAddressOrUrl && hasForbiddenUrlScheme(rawAddressOrUrl)) {
    return {
      ok: false,
      error:
        "住所または URL に不正なスキーム（javascript: / data: 等）は指定できません。",
    };
  }
  const budgetNote = meta.budgetNote.trim();
  const ratingRes = parseOptionalBoundedNumber(meta.rating, 5);
  if (!ratingRes.ok) {
    return {
      ok: false,
      error: "期待度・評価は 0〜5 の範囲で入力してください。",
    };
  }
  return {
    ok: true,
    item: {
      ...base,
      kind: "place",
      meta: {
        visited: meta.visited,
        ...(area ? { area } : {}),
        ...(rawAddressOrUrl ? { addressOrUrl: rawAddressOrUrl } : {}),
        ...(ratingRes.value !== undefined ? { rating: ratingRes.value } : {}),
        ...(budgetNote ? { budgetNote } : {}),
      },
    },
  };
}

/** 判別型 ItemDraft を検証し、永続化可能な UnirkItem へ変換する */
export function buildItemFromDraft(
  draft: ItemDraft,
  context: BuildItemContext,
): BuildItemResult {
  const {
    existing,
    nowIso,
    workModeEnabled,
    allowedTagIds,
    allowedContextIds,
  } = context;
  const safeVisibility: VisibilityLevel = workModeEnabled
    ? "work"
    : draft.visibility;

  const filteredTags = workModeEnabled
    ? draft.tags.filter((id) => allowedTagIds.has(id))
    : [...draft.tags];
  const filteredContexts = workModeEnabled
    ? draft.contextIds.filter((id) => allowedContextIds.has(id))
    : [...draft.contextIds];

  const base: ItemBaseFields = {
    id: existing?.id ?? createId("item"),
    title: draft.title.trim(),
    note: draft.note.trim(),
    tags: [...new Set(filteredTags)],
    contextIds: [...new Set(filteredContexts)],
    visibility: safeVisibility,
    pinned: draft.pinned,
    archived: draft.archived,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  switch (draft.kind) {
    case "todo":
      return buildTodoItem(base, draft.meta);
    case "shopping":
      return buildShoppingItem(base, draft.meta);
    case "subscription":
      return buildSubscriptionItem(base, draft.meta);
    case "place":
      return buildPlaceItem(base, draft.meta);
    case "idea": {
      const category = draft.meta.category.trim();
      return {
        ok: true,
        item: {
          ...base,
          kind: "idea",
          meta: {
            status: draft.meta.status,
            ...(category ? { category } : {}),
          },
        },
      };
    }
  }
}
