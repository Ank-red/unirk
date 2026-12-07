import { describe, expect, test } from "bun:test";
import {
  calculateSubscriptionTotals,
  formatYen,
  toMonthlyYen,
  toYearlyYen,
} from "../src/core/subscriptionCalc.ts";
import type {
  SubscriptionItem,
  TodoItem,
  UnirkItem,
} from "../src/core/types.ts";

function makeSubscription(
  id: string,
  amountYen: number,
  billingCycle: "monthly" | "yearly" | "weekly",
  options: { active?: boolean; archived?: boolean } = {},
): SubscriptionItem {
  const now = "2026-12-07T00:00:00.000Z";
  return {
    id,
    kind: "subscription",
    title: id,
    note: "",
    tags: [],
    contextIds: [],
    visibility: "work",
    pinned: false,
    archived: options.archived ?? false,
    createdAt: now,
    updatedAt: now,
    meta: {
      active: options.active ?? true,
      amountYen,
      billingCycle,
    },
  };
}

describe("サブスクリプション金額計算 (subscriptionCalc)", () => {
  test("月額・年額・週額をそれぞれ月額/年額へ正しく換算できる", () => {
    expect(toMonthlyYen(1200, "monthly")).toBe(1200);
    expect(toYearlyYen(1200, "monthly")).toBe(14400);

    expect(toMonthlyYen(12000, "yearly")).toBe(1000);
    expect(toYearlyYen(12000, "yearly")).toBe(12000);

    expect(toYearlyYen(1000, "weekly")).toBe(52000);
    expect(Math.round(toMonthlyYen(1000, "weekly"))).toBe(4333);
  });

  test("負数や NaN 入力時は安全に 0 円へ正規化される", () => {
    expect(toMonthlyYen(-500, "monthly")).toBe(0);
    expect(toYearlyYen(Number.NaN, "yearly")).toBe(0);
  });

  test("有効かつ未アーカイブのサブスクのみが合計対象になる", () => {
    const nonSubTodo: TodoItem = {
      id: "todo-1",
      kind: "todo",
      title: "一般タスク",
      note: "",
      tags: [],
      contextIds: [],
      visibility: "work",
      pinned: false,
      archived: false,
      createdAt: "2026-12-07T00:00:00.000Z",
      updatedAt: "2026-12-07T00:00:00.000Z",
      meta: { status: "todo", priority: "low" },
    };

    const list: UnirkItem[] = [
      nonSubTodo,
      makeSubscription("sub-monthly", 1000, "monthly"),
      makeSubscription("sub-yearly", 12000, "yearly"),
      makeSubscription("sub-paused", 5000, "monthly", { active: false }),
      makeSubscription("sub-archived", 3000, "monthly", { archived: true }),
    ];

    const totals = calculateSubscriptionTotals(list);
    expect(totals.activeCount).toBe(2);
    expect(totals.monthlyTotalYen).toBe(2000);
    expect(totals.yearlyTotalYen).toBe(24000);
  });

  test("formatYen が日本円表記を返す", () => {
    expect(formatYen(12345)).toBe("¥12,345");
    expect(formatYen(0)).toBe("¥0");
  });
});
