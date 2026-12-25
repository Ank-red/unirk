import { describe, expect, test } from "bun:test";
import {
  WORK_MODE_STORAGE_KEY,
  buildDashboardSummary,
  detachContextFromItemSafely,
  detachTagFromItemSafely,
  filterVisibleContexts,
  filterVisibleItems,
  filterVisibleTags,
  getDueAlertItems,
  hasWorkModeCache,
  readWorkModeCache,
  searchVisibleItems,
  selectDemoContextsToInsert,
  writeWorkModeCache,
} from "../src/core/privacyFilter.ts";
import type { UnirkContext, UnirkItem, UnirkTag } from "../src/core/types.ts";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

const contexts: UnirkContext[] = [
  {
    id: "ctx-work",
    name: "仕事",
    icon: "work",
    isWorkSafe: true,
    sortOrder: 1,
  },
  {
    id: "ctx-life",
    name: "生活",
    icon: "home",
    isWorkSafe: false,
    sortOrder: 2,
  },
  {
    id: "ctx-hobby",
    name: "趣味・プライベート",
    icon: "interests",
    isWorkSafe: false,
    sortOrder: 3,
  },
];

const tags: UnirkTag[] = [
  { id: "tag-work", name: "開発業務", colorHex: "#3b5ba9", visibility: "work" },
  {
    id: "tag-personal",
    name: "家事買い物",
    colorHex: "#2e6b3f",
    visibility: "personal",
  },
  {
    id: "tag-private",
    name: "秘密の趣味",
    colorHex: "#7d4172",
    visibility: "private",
  },
];

const now = "2026-12-07T09:00:00.000Z";

const items: UnirkItem[] = [
  {
    id: "item-work-pure",
    kind: "todo",
    title: "設計レビュー会議資料",
    note: "アーキテクチャ図を更新",
    tags: ["tag-work"],
    contextIds: ["ctx-work"],
    visibility: "work",
    pinned: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: { status: "doing", priority: "high", dueDate: "2026-12-07" },
  },
  {
    id: "item-work-sub",
    kind: "subscription",
    title: "業務SaaSライセンス",
    note: "チーム契約",
    tags: ["tag-work"],
    contextIds: ["ctx-work"],
    visibility: "work",
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: {
      active: true,
      amountYen: 1500,
      billingCycle: "monthly",
      nextBillingDate: "2026-12-10",
    },
  },
  {
    id: "item-leak-by-tag",
    kind: "idea",
    title: "仕事タグに偽装された私用タグ付きアイデア",
    note: "visibilityはworkだがpersonalタグが付いている",
    tags: ["tag-work", "tag-personal"],
    contextIds: ["ctx-work"],
    visibility: "work",
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: { status: "seed", category: "漏洩テスト" },
  },
  {
    id: "item-leak-by-context",
    kind: "shopping",
    title: "仕事可視だが生活コンテキスト紐づき買い物",
    note: "ctx-lifeが付いているため仕事モードでは隠す",
    tags: ["tag-work"],
    contextIds: ["ctx-life"],
    visibility: "work",
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: { purchased: false, quantity: 1 },
  },
  {
    id: "item-personal-todo",
    kind: "todo",
    title: "病院の予約",
    note: "私的ToDo",
    tags: ["tag-personal"],
    contextIds: ["ctx-life"],
    visibility: "personal",
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: { status: "todo", priority: "high", dueDate: "2026-12-06" },
  },
  {
    id: "item-private-sub",
    kind: "subscription",
    title: "シークレット動画配信",
    note: "個人課金",
    tags: ["tag-private"],
    contextIds: ["ctx-hobby"],
    visibility: "private",
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: {
      active: true,
      amountYen: 9800,
      billingCycle: "monthly",
      nextBillingDate: "2026-12-08",
    },
  },
  {
    id: "item-private-place",
    kind: "place",
    title: "隠れ家カフェ",
    note: "休日の秘密スポット",
    tags: ["tag-private"],
    contextIds: ["ctx-hobby"],
    visibility: "private",
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: { visited: false, area: "代官山" },
  },
  {
    id: "item-orphan-tag",
    kind: "todo",
    title: "存在しないタグIDを持つアイテム",
    note: "フェイルクローズ確認",
    tags: ["tag-unknown"],
    contextIds: ["ctx-work"],
    visibility: "work",
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
    meta: { status: "todo", priority: "low" },
  },
];

describe("仕事モード同期キャッシュ (localStorage)", () => {
  test("unirk:work-mode の同期読み書きがリロード前後の状態を一致させる", () => {
    const storage = createMemoryStorage();
    expect(hasWorkModeCache(storage)).toBe(false);
    expect(readWorkModeCache(storage)).toBe(false);

    writeWorkModeCache(true, storage);
    expect(storage.getItem(WORK_MODE_STORAGE_KEY)).toBe("1");
    expect(hasWorkModeCache(storage)).toBe(true);
    expect(readWorkModeCache(storage)).toBe(true);

    writeWorkModeCache(false, storage);
    expect(storage.getItem(WORK_MODE_STORAGE_KEY)).toBe("0");
    expect(readWorkModeCache(storage)).toBe(false);
  });
});

describe("仕事モード Privacy Filter 秘匿性検証", () => {
  test("仕事モード OFF 時は全アイテム・全タグ・全コンテキストが表示される", () => {
    expect(filterVisibleContexts(contexts, false)).toHaveLength(3);
    expect(filterVisibleTags(tags, false)).toHaveLength(3);
    expect(filterVisibleItems(items, tags, contexts, false)).toHaveLength(
      items.length,
    );
  });

  test("仕事モード ON 時は非workアイテム・非workタグ・非isWorkSafeコンテキストを1件も漏洩しない", () => {
    const visibleContexts = filterVisibleContexts(contexts, true);
    expect(visibleContexts.map((c) => c.id)).toEqual(["ctx-work"]);

    const visibleTags = filterVisibleTags(tags, true);
    expect(visibleTags.map((t) => t.id)).toEqual(["tag-work"]);

    const visibleItems = filterVisibleItems(items, tags, contexts, true);
    expect(visibleItems.map((i) => i.id)).toEqual([
      "item-work-pure",
      "item-work-sub",
    ]);
  });

  test("仕事モード ON 時の全文検索は私的アイテム・非workタグ名を一切ヒットさせない", () => {
    const scope = { tags, contexts, workModeEnabled: true };
    const hitPrivateTitle = searchVisibleItems(items, scope, {
      query: "シークレット",
    });
    expect(hitPrivateTitle).toHaveLength(0);

    const hitLeakedTagItem = searchVisibleItems(items, scope, {
      query: "偽装された",
    });
    expect(hitLeakedTagItem).toHaveLength(0);

    const hitLeakedContextItem = searchVisibleItems(items, scope, {
      query: "生活コンテキスト",
    });
    expect(hitLeakedContextItem).toHaveLength(0);

    const hitByPrivateTagId = searchVisibleItems(items, scope, {
      tagId: "tag-private",
    });
    expect(hitByPrivateTagId).toHaveLength(0);

    const hitByLifeContextId = searchVisibleItems(items, scope, {
      contextId: "ctx-life",
    });
    expect(hitByLifeContextId).toHaveLength(0);

    const hitWorkItem = searchVisibleItems(items, scope, {
      query: "レビュー",
    });
    expect(hitWorkItem.map((i) => i.id)).toEqual(["item-work-pure"]);
  });

  test("仕事モード ON 時のダッシュボード集計・サブスク合計・期限通知から私的データが完全除外される", () => {
    const summaryOff = buildDashboardSummary(
      items,
      { tags, contexts, workModeEnabled: false },
      "2026-12-07",
    );
    expect(summaryOff.subscriptionActiveCount).toBe(2);
    expect(summaryOff.subscriptionMonthlyYen).toBe(1500 + 9800);
    expect(summaryOff.todoDueTodayOrOverdueCount).toBe(2);
    expect(summaryOff.placeUnvisitedCount).toBe(1);
    expect(summaryOff.shoppingPendingCount).toBe(1);
    expect(summaryOff.ideaActiveCount).toBe(1);

    const workScope = { tags, contexts, workModeEnabled: true };
    const summaryOn = buildDashboardSummary(items, workScope, "2026-12-07");
    expect(summaryOn.totalVisibleCount).toBe(2);
    expect(summaryOn.todoActiveCount).toBe(1);
    expect(summaryOn.todoDueTodayOrOverdueCount).toBe(1);
    expect(summaryOn.shoppingPendingCount).toBe(0);
    expect(summaryOn.subscriptionActiveCount).toBe(1);
    expect(summaryOn.subscriptionMonthlyYen).toBe(1500);
    expect(summaryOn.subscriptionYearlyYen).toBe(18000);
    expect(summaryOn.placeUnvisitedCount).toBe(0);
    expect(summaryOn.ideaActiveCount).toBe(0);

    const alertsOn = getDueAlertItems(items, workScope, {
      referenceDateIso: "2026-12-07",
      withinDays: 7,
    });
    expect(alertsOn.map((a) => a.itemId)).toEqual([
      "item-work-pure",
      "item-work-sub",
    ]);
  });

  test("[UN-05] 非仕事タグ削除時に visibility:work アイテムが仕事モード可視へ自動昇格せず personal へ降格する", () => {
    const targetItem = items.find((i) => i.id === "item-leak-by-tag");
    const nonWorkTag = tags.find((t) => t.id === "tag-personal");
    expect(targetItem).toBeDefined();
    expect(nonWorkTag).toBeDefined();
    if (!targetItem || !nonWorkTag) return;

    const detached = detachTagFromItemSafely(
      targetItem,
      nonWorkTag.id,
      nonWorkTag,
      "2026-12-08T00:00:00.000Z",
    );
    expect(detached.changed).toBe(true);
    expect(detached.demoted).toBe(true);
    expect(detached.item.tags).toEqual(["tag-work"]);
    expect(detached.item.visibility).toBe("personal");

    // 仕事モード ON 時に引き続き完全除外されることを検証
    const remainingTags = tags.filter((t) => t.id !== nonWorkTag.id);
    const visibleAfterDelete = filterVisibleItems(
      [detached.item],
      remainingTags,
      contexts,
      true,
    );
    expect(visibleAfterDelete).toHaveLength(0);
  });

  test("[UN-05] 非仕事安全コンテキスト削除時に visibility:work アイテムが personal へ安全降格する", () => {
    const targetItem = items.find((i) => i.id === "item-leak-by-context");
    const nonWorkSafeCtx = contexts.find((c) => c.id === "ctx-life");
    expect(targetItem).toBeDefined();
    expect(nonWorkSafeCtx).toBeDefined();
    if (!targetItem || !nonWorkSafeCtx) return;

    const detached = detachContextFromItemSafely(
      targetItem,
      nonWorkSafeCtx.id,
      nonWorkSafeCtx,
      "2026-12-08T00:00:00.000Z",
    );
    expect(detached.changed).toBe(true);
    expect(detached.demoted).toBe(true);
    expect(detached.item.contextIds).toEqual([]);
    expect(detached.item.visibility).toBe("personal");

    const remainingContexts = contexts.filter(
      (c) => c.id !== nonWorkSafeCtx.id,
    );
    const visibleAfterDelete = filterVisibleItems(
      [detached.item],
      tags,
      remainingContexts,
      true,
    );
    expect(visibleAfterDelete).toHaveLength(0);
  });

  test("[UN-05] 仕事用タグ・仕事安全コンテキストの削除では visibility:work を維持する", () => {
    const pureWork = items.find((i) => i.id === "item-work-pure");
    const workTag = tags.find((t) => t.id === "tag-work");
    const workCtx = contexts.find((c) => c.id === "ctx-work");
    expect(pureWork).toBeDefined();
    expect(workTag).toBeDefined();
    expect(workCtx).toBeDefined();
    if (!pureWork || !workTag || !workCtx) return;

    const afterTag = detachTagFromItemSafely(pureWork, workTag.id, workTag);
    expect(afterTag.demoted).toBe(false);
    expect(afterTag.item.visibility).toBe("work");

    const afterCtx = detachContextFromItemSafely(pureWork, workCtx.id, workCtx);
    expect(afterCtx.demoted).toBe(false);
    expect(afterCtx.item.visibility).toBe("work");
  });

  test("[UN-04] デモ投入時の既存コンテキスト（isWorkSafe=false へ変更済み）を上書きしない", () => {
    const existingContexts: UnirkContext[] = [
      {
        id: "ctx-work",
        name: "仕事（現在秘匿）",
        icon: "work",
        isWorkSafe: false,
        sortOrder: 1,
      },
    ];
    const toInsert = selectDemoContextsToInsert(existingContexts, contexts);
    expect(toInsert.map((c) => c.id)).toEqual(["ctx-life", "ctx-hobby"]);
    expect(toInsert.some((c) => c.id === "ctx-work")).toBe(false);
  });

  test("[UN-14] 過去日の契約中サブスク次回請求日がロールオーバーされて期限通知へ反映される", () => {
    const oldSub: UnirkItem = {
      id: "sub-rollover-alert",
      kind: "subscription",
      title: "月額開発ツール",
      note: "",
      tags: ["tag-work"],
      contextIds: ["ctx-work"],
      visibility: "work",
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
      meta: {
        active: true,
        amountYen: 2000,
        billingCycle: "monthly",
        nextBillingDate: "2026-10-10",
      },
    };
    const alerts = getDueAlertItems(
      [oldSub],
      { tags, contexts, workModeEnabled: true },
      { referenceDateIso: "2026-12-08", withinDays: 7 },
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.dueDate).toBe("2026-12-10");
    expect(alerts[0]?.daysRemaining).toBe(2);
    expect(alerts[0]?.overdue).toBe(false);
  });
});
