import type { BillingCycle, SubscriptionTotals, UnirkItem } from "./types.ts";

const WEEKS_PER_YEAR = 52;
const MONTHS_PER_YEAR = 12;

/**
 * 金額を非負の有限数値へ正規化する
 */
function sanitizeAmount(amountYen: number): number {
  if (!Number.isFinite(amountYen) || amountYen < 0) {
    return 0;
  }
  return amountYen;
}

/**
 * 指定された請求サイクルの金額を月額換算（円）へ変換する
 */
export function toMonthlyYen(
  amountYen: number,
  billingCycle: BillingCycle,
): number {
  const safeAmount = sanitizeAmount(amountYen);
  switch (billingCycle) {
    case "monthly":
      return safeAmount;
    case "yearly":
      return safeAmount / MONTHS_PER_YEAR;
    case "weekly":
      return (safeAmount * WEEKS_PER_YEAR) / MONTHS_PER_YEAR;
  }
}

/**
 * 指定された請求サイクルの金額を年額換算（円）へ変換する
 */
export function toYearlyYen(
  amountYen: number,
  billingCycle: BillingCycle,
): number {
  const safeAmount = sanitizeAmount(amountYen);
  switch (billingCycle) {
    case "monthly":
      return safeAmount * MONTHS_PER_YEAR;
    case "yearly":
      return safeAmount;
    case "weekly":
      return safeAmount * WEEKS_PER_YEAR;
  }
}

/**
 * 有効かつ未アーカイブのサブスクリプションアイテム群から月額・年額合計を算出する
 */
export function calculateSubscriptionTotals(
  items: readonly UnirkItem[],
): SubscriptionTotals {
  let activeCount = 0;
  let monthlySum = 0;
  let yearlySum = 0;

  for (const item of items) {
    if (item.kind !== "subscription" || item.archived || !item.meta.active) {
      continue;
    }
    activeCount += 1;
    monthlySum += toMonthlyYen(item.meta.amountYen, item.meta.billingCycle);
    yearlySum += toYearlyYen(item.meta.amountYen, item.meta.billingCycle);
  }

  return {
    activeCount,
    monthlyTotalYen: Math.round(monthlySum),
    yearlyTotalYen: Math.round(yearlySum),
  };
}

/**
 * 金額を日本円表記（例: `¥1,200`）へフォーマットする
 */
export function formatYen(amountYen: number): string {
  const safe = Number.isFinite(amountYen) ? Math.round(amountYen) : 0;
  return `¥${safe.toLocaleString("ja-JP")}`;
}
