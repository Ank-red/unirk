/** 仕事モード同期判定・フェイルクローズデータフィルタ・検索・ダッシュボード集計純粋関数群 */

import {
  calculateSubscriptionTotals,
  getEffectiveNextBillingDate,
} from "./subscriptionCalc.ts";
import type {
  DashboardSummary,
  DueAlertItem,
  ItemKind,
  UnirkContext,
  UnirkItem,
  UnirkTag,
  VisibilityLevel,
} from "./types.ts";
import { parseCalendarDateDaysUtc } from "./validation.ts";

/** 仕事モードの同期初期判定に用いる localStorage キー */
export const WORK_MODE_STORAGE_KEY = "unirk:work-mode";

/** Storage 読取に必要な最小インターフェース */
export type StorageReader = Pick<Storage, "getItem">;

/** Storage 書込に必要な最小インターフェース */
export type StorageWriter = Pick<Storage, "setItem">;

function getDefaultStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== "undefined"
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

/**
 * localStorage にキャッシュされた仕事モード状態を同期読み出しする
 *
 * キャッシュ未設定時やストレージ利用不可時は `false` を返す。
 */
export function readWorkModeCache(storage?: StorageReader | null): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }
  try {
    return target.getItem(WORK_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * localStorage にキャッシュされた仕事モード状態が明示的に保存済みか判定する
 */
export function hasWorkModeCache(storage?: StorageReader | null): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return false;
  }
  try {
    const value = target.getItem(WORK_MODE_STORAGE_KEY);
    return value === "1" || value === "0";
  } catch {
    return false;
  }
}

/**
 * 仕事モード状態を localStorage（`"1"` / `"0"`）へ同期書き出しする
 */
export function writeWorkModeCache(
  enabled: boolean,
  storage?: StorageWriter | null,
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return;
  }
  try {
    target.setItem(WORK_MODE_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // プライベートブラウジング等の容量制限環境では握りつぶし、メモリ状態のみ維持する
  }
}

/**
 * 仕事モードに応じて表示可能なコンテキストのみ抽出する
 */
export function filterVisibleContexts(
  contexts: readonly UnirkContext[],
  workModeEnabled: boolean,
): UnirkContext[] {
  const list = workModeEnabled
    ? contexts.filter((ctx) => ctx.isWorkSafe)
    : [...contexts];
  return list.sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * 仕事モードに応じて表示可能なタグのみ抽出する
 */
export function filterVisibleTags(
  tags: readonly UnirkTag[],
  workModeEnabled: boolean,
): UnirkTag[] {
  if (!workModeEnabled) {
    return [...tags];
  }
  return tags.filter((tag) => tag.visibility === "work");
}

/**
 * 単一アイテムが現在の仕事モード設定下で可視かどうかを厳格判定する（フェイルクローズ）
 *
 * 仕事モード ON 時は以下をすべて満たす場合のみ `true` を返す：
 * 1. `item.visibility === "work"`
 * 2. 紐づくすべてのタグが存在し、かつ `visibility === "work"`
 * 3. 紐づくすべてのコンテキストが存在し、かつ `isWorkSafe === true`
 */
function isItemVisible(
  item: UnirkItem,
  tagsById: ReadonlyMap<string, UnirkTag>,
  contextsById: ReadonlyMap<string, UnirkContext>,
  workModeEnabled: boolean,
): boolean {
  if (!workModeEnabled) {
    return true;
  }

  if (item.visibility !== "work") {
    return false;
  }

  for (const tagId of item.tags) {
    const tag = tagsById.get(tagId);
    if (!tag || tag.visibility !== "work") {
      return false;
    }
  }

  for (const contextId of item.contextIds) {
    const ctx = contextsById.get(contextId);
    if (!ctx || !ctx.isWorkSafe) {
      return false;
    }
  }

  return true;
}

/**
 * 仕事モードを考慮して可視アイテム一覧のみを抽出する
 */
export function filterVisibleItems(
  items: readonly UnirkItem[],
  tags: readonly UnirkTag[],
  contexts: readonly UnirkContext[],
  workModeEnabled: boolean,
): UnirkItem[] {
  if (!workModeEnabled) {
    return [...items];
  }

  const tagsById = new Map<string, UnirkTag>(tags.map((t) => [t.id, t]));
  const contextsById = new Map<string, UnirkContext>(
    contexts.map((c) => [c.id, c]),
  );

  return items.filter((item) =>
    isItemVisible(item, tagsById, contextsById, true),
  );
}

/**
 * 非仕事タグ（または未解決タグ）削除時に、隠蔽条件が外れて仕事モード可視へ自動昇格するのを防ぐため
 * `visibility === "work"` アイテムを安全側 `"personal"` へ自動降格しながらタグ ID を切り離す
 */
export function detachTagFromItemSafely(
  item: UnirkItem,
  tagId: string,
  deletedTag: UnirkTag | undefined,
  nowIso?: string,
): { item: UnirkItem; changed: boolean; demoted: boolean } {
  if (!item.tags.includes(tagId)) {
    return { item, changed: false, demoted: false };
  }
  const isNonWorkTag = !deletedTag || deletedTag.visibility !== "work";
  const demoted = isNonWorkTag && item.visibility === "work";
  const nextVisibility: VisibilityLevel = demoted
    ? "personal"
    : item.visibility;
  return {
    item: {
      ...item,
      tags: item.tags.filter((id) => id !== tagId),
      visibility: nextVisibility,
      ...(nowIso ? { updatedAt: nowIso } : {}),
    },
    changed: true,
    demoted,
  };
}

/**
 * 非安全コンテキスト（`isWorkSafe === false` または未解決コンテキスト）削除時に、
 * 隠蔽条件が外れて仕事モード可視へ自動昇格するのを防ぐため
 * `visibility === "work"` アイテムを安全側 `"personal"` へ自動降格しながらコンテキスト ID を切り離す
 */
export function detachContextFromItemSafely(
  item: UnirkItem,
  contextId: string,
  deletedContext: UnirkContext | undefined,
  nowIso?: string,
): { item: UnirkItem; changed: boolean; demoted: boolean } {
  if (!item.contextIds.includes(contextId)) {
    return { item, changed: false, demoted: false };
  }
  const isNonWorkSafeContext = !deletedContext || !deletedContext.isWorkSafe;
  const demoted = isNonWorkSafeContext && item.visibility === "work";
  const nextVisibility: VisibilityLevel = demoted
    ? "personal"
    : item.visibility;
  return {
    item: {
      ...item,
      contextIds: item.contextIds.filter((id) => id !== contextId),
      visibility: nextVisibility,
      ...(nowIso ? { updatedAt: nowIso } : {}),
    },
    changed: true,
    demoted,
  };
}

/**
 * デモデータ投入時に既存の `isWorkSafe` 設定を上書きせず、未存在コンテキストのみ補完対象として抽出する
 */
export function selectDemoContextsToInsert(
  existingContexts: readonly UnirkContext[],
  demoContexts: readonly UnirkContext[],
): UnirkContext[] {
  const existingIds = new Set(existingContexts.map((c) => c.id));
  return demoContexts
    .filter((ctx) => !existingIds.has(ctx.id))
    .map((ctx) => ({ ...ctx }));
}

/**
 * デモデータ投入時に既存タグの `visibility` 設定を上書きせず、未存在タグのみ補完対象として抽出する
 */
export function selectDemoTagsToInsert(
  existingTags: readonly UnirkTag[],
  demoTags: readonly UnirkTag[],
): UnirkTag[] {
  const existingIds = new Set(existingTags.map((t) => t.id));
  return demoTags
    .filter((tag) => !existingIds.has(tag.id))
    .map((tag) => ({ ...tag }));
}

/**
 * デモデータ投入時に既存アイテムの上書きを防ぎ、未存在デモアイテムのみ補完対象として抽出する
 */
export function selectDemoItemsToInsert(
  existingItems: readonly UnirkItem[],
  demoItems: readonly UnirkItem[],
): UnirkItem[] {
  const existingIds = new Set(existingItems.map((i) => i.id));
  return demoItems.filter((item) => !existingIds.has(item.id));
}

/** アイテム検索条件 */
export interface ItemSearchOptions {
  query?: string;
  kind?: ItemKind | "all";
  tagId?: string | null;
  contextId?: string | null;
  includeArchived?: boolean;
}

function collectMetaSearchTokens(item: UnirkItem): string[] {
  switch (item.kind) {
    case "todo":
      return [item.meta.status, item.meta.priority, item.meta.dueDate ?? ""];
    case "shopping":
      return [item.meta.storeName ?? "", item.meta.unit ?? ""];
    case "subscription":
      return [
        item.meta.paymentMethod ?? "",
        item.meta.cancelUrl ?? "",
        item.meta.billingCycle,
      ];
    case "place":
      return [
        item.meta.area ?? "",
        item.meta.addressOrUrl ?? "",
        item.meta.budgetNote ?? "",
      ];
    case "idea":
      return [item.meta.category ?? "", item.meta.status];
  }
}

/** 仕事モードフィルタ適用に必要なスコープ情報 */
export interface VisibilityScope {
  tags: readonly UnirkTag[];
  contexts: readonly UnirkContext[];
  workModeEnabled: boolean;
}

/**
 * 仕事モードフィルタを必ず通した上で、種別・タグ・コンテキスト・全文検索条件に一致するアイテムを返す
 */
export function searchVisibleItems(
  items: readonly UnirkItem[],
  scope: VisibilityScope,
  options: ItemSearchOptions = {},
): UnirkItem[] {
  const { tags, contexts, workModeEnabled } = scope;
  const visibleItems = filterVisibleItems(
    items,
    tags,
    contexts,
    workModeEnabled,
  );
  const visibleTags = filterVisibleTags(tags, workModeEnabled);
  const visibleContexts = filterVisibleContexts(contexts, workModeEnabled);

  const visibleTagsById = new Map<string, UnirkTag>(
    visibleTags.map((t) => [t.id, t]),
  );
  const visibleContextsById = new Map<string, UnirkContext>(
    visibleContexts.map((c) => [c.id, c]),
  );

  const kind = options.kind ?? "all";
  const includeArchived = options.includeArchived ?? false;
  const tagId = options.tagId ?? null;
  const contextId = options.contextId ?? null;
  const tokens = (options.query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);

  const matched = visibleItems.filter((item) => {
    if (!includeArchived && item.archived) {
      return false;
    }
    if (kind !== "all" && item.kind !== kind) {
      return false;
    }
    if (tagId) {
      if (!visibleTagsById.has(tagId) || !item.tags.includes(tagId)) {
        return false;
      }
    }
    if (contextId) {
      if (
        !visibleContextsById.has(contextId) ||
        !item.contextIds.includes(contextId)
      ) {
        return false;
      }
    }
    if (tokens.length > 0) {
      const tagNames = item.tags
        .map((id) => visibleTagsById.get(id)?.name ?? "")
        .join(" ");
      const contextNames = item.contextIds
        .map((id) => visibleContextsById.get(id)?.name ?? "")
        .join(" ");
      const haystack = [
        item.title,
        item.note,
        tagNames,
        contextNames,
        ...collectMetaSearchTokens(item),
      ]
        .join(" ")
        .toLowerCase();

      for (const token of tokens) {
        if (!haystack.includes(token)) {
          return false;
        }
      }
    }
    return true;
  });

  return matched.sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

/**
 * ローカル日付の `YYYY-MM-DD` 文字列を取得する
 */
export function formatLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * 仕事モードフィルタを適用した上で、期限が近い／超過している ToDo・サブスク通知一覧を抽出する
 *
 * 契約中サブスクリプションの `nextBillingDate` が過去日の場合は、
 * 請求サイクルに従って次回請求日へ自動ロールオーバーして通知対象を算出する。
 */
export function getDueAlertItems(
  items: readonly UnirkItem[],
  scope: VisibilityScope,
  options: { referenceDateIso?: string; withinDays?: number } = {},
): DueAlertItem[] {
  const referenceDateIso = options.referenceDateIso ?? formatLocalDateIso();
  const withinDays = options.withinDays ?? 7;
  const refDays = parseCalendarDateDaysUtc(referenceDateIso);
  if (refDays === null) {
    return [];
  }

  const visibleActive = filterVisibleItems(
    items,
    scope.tags,
    scope.contexts,
    scope.workModeEnabled,
  ).filter((item) => !item.archived);

  const alerts: DueAlertItem[] = [];

  for (const item of visibleActive) {
    if (
      item.kind === "todo" &&
      item.meta.status !== "done" &&
      item.meta.dueDate
    ) {
      const targetDays = parseCalendarDateDaysUtc(item.meta.dueDate);
      if (targetDays === null) {
        continue;
      }
      const daysRemaining = targetDays - refDays;
      if (daysRemaining <= withinDays) {
        alerts.push({
          itemId: item.id,
          kind: "todo",
          title: item.title,
          dueDate: item.meta.dueDate,
          daysRemaining,
          overdue: daysRemaining < 0,
        });
      }
    } else if (
      item.kind === "subscription" &&
      item.meta.active &&
      item.meta.nextBillingDate
    ) {
      const effectiveBillingDate = getEffectiveNextBillingDate(
        item.meta,
        referenceDateIso,
      );
      if (!effectiveBillingDate) {
        continue;
      }
      const targetDays = parseCalendarDateDaysUtc(effectiveBillingDate);
      if (targetDays === null) {
        continue;
      }
      const daysRemaining = targetDays - refDays;
      if (daysRemaining <= withinDays) {
        alerts.push({
          itemId: item.id,
          kind: "subscription",
          title: item.title,
          dueDate: effectiveBillingDate,
          daysRemaining,
          overdue: daysRemaining < 0,
        });
      }
    }
  }

  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

function isDueTodayOrOverdue(
  dueDate: string | undefined,
  refDays: number | null,
): boolean {
  if (!dueDate || refDays === null) return false;
  const dueDays = parseCalendarDateDaysUtc(dueDate);
  return dueDays !== null && dueDays - refDays <= 0;
}

/**
 * 仕事モードフィルタを通過したデータのみからダッシュボード用サマリーを構築する
 */
export function buildDashboardSummary(
  items: readonly UnirkItem[],
  scope: VisibilityScope,
  referenceDateIso: string = formatLocalDateIso(),
): DashboardSummary {
  const visibleActive = filterVisibleItems(
    items,
    scope.tags,
    scope.contexts,
    scope.workModeEnabled,
  ).filter((item) => !item.archived);

  const refDays = parseCalendarDateDaysUtc(referenceDateIso);

  let todoActiveCount = 0;
  let todoDueTodayOrOverdueCount = 0;
  let shoppingPendingCount = 0;
  let placeUnvisitedCount = 0;
  let ideaActiveCount = 0;

  for (const item of visibleActive) {
    switch (item.kind) {
      case "todo":
        if (item.meta.status !== "done") {
          todoActiveCount += 1;
          if (isDueTodayOrOverdue(item.meta.dueDate, refDays)) {
            todoDueTodayOrOverdueCount += 1;
          }
        }
        break;
      case "shopping":
        if (!item.meta.purchased) {
          shoppingPendingCount += 1;
        }
        break;
      case "place":
        if (!item.meta.visited) {
          placeUnvisitedCount += 1;
        }
        break;
      case "idea":
        if (item.meta.status !== "archived") {
          ideaActiveCount += 1;
        }
        break;
      case "subscription":
        break;
    }
  }

  const subTotals = calculateSubscriptionTotals(visibleActive);
  const dueAlerts = getDueAlertItems(items, scope, { referenceDateIso });

  return {
    totalVisibleCount: visibleActive.length,
    todoActiveCount,
    todoDueTodayOrOverdueCount,
    shoppingPendingCount,
    subscriptionActiveCount: subTotals.activeCount,
    subscriptionMonthlyYen: subTotals.monthlyTotalYen,
    subscriptionYearlyYen: subTotals.yearlyTotalYen,
    placeUnvisitedCount,
    ideaActiveCount,
    dueAlerts,
  };
}
