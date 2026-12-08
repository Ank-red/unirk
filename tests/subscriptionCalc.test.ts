import { describe, expect, test } from "bun:test";
import {
  calculateSubscriptionTotals,
  formatYen,
  getEffectiveNextBillingDate,
  rolloverSubscriptionBillingDate,
  toMonthlyYen,
  toYearlyYen,
} from "../src/core/subscriptionCalc.ts";
import { MAX_SAFE_YEN_AMOUNT } from "../src/core/validation.ts";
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

  test("[UN-07] 過大な amountYen（1e308 等）が上限クランプされ Infinity へ破綻しない", () => {
    expect(Number.isFinite(toYearlyYen(1e308, "weekly"))).toBe(true);
    expect(toMonthlyYen(1e308, "monthly")).toBe(MAX_SAFE_YEN_AMOUNT);
    const totals = calculateSubscriptionTotals([
      makeSubscription("huge", 1e308, "weekly"),
    ]);
    expect(Number.isFinite(totals.monthlyTotalYen)).toBe(true);
    expect(Number.isFinite(totals.yearlyTotalYen)).toBe(true);
  });

  test("[UN-14] サブスク次回請求日が請求サイクル（月額・週額・年額）に従って自動ロールオーバーされる", () => {
    // 月末クランプ付き月額ロールオーバー (1/31 -> 2/28 -> 3/31)
    expect(
      rolloverSubscriptionBillingDate("2026-01-31", "monthly", "2026-02-01"),
    ).toBe("2026-02-28");
    expect(
      rolloverSubscriptionBillingDate("2026-01-31", "monthly", "2026-03-01"),
    ).toBe("2026-03-31");

    // 週額の複数週ジャンプ
    expect(
      rolloverSubscriptionBillingDate("2026-11-01", "weekly", "2026-12-08"),
    ).toBe("2026-12-13");

    // 閏日契約の年額ロールオーバー (2024-02-29 -> 2026-02-28 -> 2027-02-28)
    expect(
      rolloverSubscriptionBillingDate("2024-02-29", "yearly", "2026-02-01"),
    ).toBe("2026-02-28");
    expect(
      rolloverSubscriptionBillingDate("2024-02-29", "yearly", "2026-03-01"),
    ).toBe("2027-02-28");

    // 停止中（active: false）はロールオーバーしない
    expect(
      getEffectiveNextBillingDate(
        {
          active: false,
          billingCycle: "monthly",
          nextBillingDate: "2026-01-10",
        },
        "2026-12-08",
      ),
    ).toBe("2026-01-10");
  });
});
