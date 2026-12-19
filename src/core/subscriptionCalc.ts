/** サブスクリプションの月額／年額換算・合計金額算出・請求日計算純粋関数群 */

import type {
  BillingCycle,
  SubscriptionMeta,
  SubscriptionTotals,
  UnirkItem,
} from "./types.ts";
import {
  formatCalendarDateFromUtcDays,
  MAX_SAFE_YEN_AMOUNT,
  parseCalendarDateDaysUtc,
} from "./validation.ts";

const WEEKS_PER_YEAR = 52;
const MONTHS_PER_YEAR = 12;

/**
 * 金額を `0 <= v <= MAX_SAFE_YEN_AMOUNT` の有限安全数値へ正規化する
 */
function sanitizeAmount(amountYen: number): number {
  if (!Number.isFinite(amountYen) || amountYen < 0) {
    return 0;
  }
  return Math.min(amountYen, MAX_SAFE_YEN_AMOUNT);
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
    monthlyTotalYen: Number.isFinite(monthlySum) ? Math.round(monthlySum) : 0,
    yearlyTotalYen: Number.isFinite(yearlySum) ? Math.round(yearlySum) : 0,
  };
}

/**
 * 指定された年月へ日数を月末クランプしながら加算し、`YYYY-MM-DD` を生成する
 */
function buildClampedIsoDate(year: number, month: number, day: number): string {
  const totalMonths = year * 12 + (month - 1);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return `${String(targetYear).padStart(4, "0")}-${String(targetMonth).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

/**
 * 過去日になったサブスク次回請求日（`nextBillingDate`）を、
 * 請求サイクル（週額 / 月額 / 年額）に従って基準日以降（`>= referenceDateIso`）へ O(1) 自動ロールオーバーする
 *
 * 日付形式が不正な場合は `null` を返す。
 */
export function rolloverSubscriptionBillingDate(
  nextBillingDate: string,
  billingCycle: BillingCycle,
  referenceDateIso: string,
): string | null {
  const targetDays = parseCalendarDateDaysUtc(nextBillingDate);
  const refDays = parseCalendarDateDaysUtc(referenceDateIso);
  if (targetDays === null || refDays === null) {
    return null;
  }

  const trimmedTarget = nextBillingDate.trim();
  if (targetDays >= refDays) {
    return trimmedTarget;
  }

  if (billingCycle === "weekly") {
    const diffDays = refDays - targetDays;
    const weeksToAdd = Math.ceil(diffDays / 7);
    return formatCalendarDateFromUtcDays(targetDays + weeksToAdd * 7);
  }

  const [yStr, mStr, dStr] = trimmedTarget.split("-");
  const [refYStr, refMStr] = referenceDateIso.trim().split("-");
  const anchorYear = Number(yStr);
  const anchorMonth = Number(mStr);
  const anchorDay = Number(dStr);
  const refYear = Number(refYStr);
  const refMonth = Number(refMStr);

  if (billingCycle === "monthly") {
    let monthsAhead = Math.max(
      0,
      (refYear - anchorYear) * 12 + (refMonth - anchorMonth),
    );
    let candidate = buildClampedIsoDate(
      anchorYear,
      anchorMonth + monthsAhead,
      anchorDay,
    );
    let candidateDays = parseCalendarDateDaysUtc(candidate);
    while (candidateDays !== null && candidateDays < refDays) {
      monthsAhead += 1;
      candidate = buildClampedIsoDate(
        anchorYear,
        anchorMonth + monthsAhead,
        anchorDay,
      );
      candidateDays = parseCalendarDateDaysUtc(candidate);
    }
    return candidate;
  }

  // yearly
  let yearsAhead = Math.max(0, refYear - anchorYear);
  let candidate = buildClampedIsoDate(
    anchorYear + yearsAhead,
    anchorMonth,
    anchorDay,
  );
  let candidateDays = parseCalendarDateDaysUtc(candidate);
  while (candidateDays !== null && candidateDays < refDays) {
    yearsAhead += 1;
    candidate = buildClampedIsoDate(
      anchorYear + yearsAhead,
      anchorMonth,
      anchorDay,
    );
    candidateDays = parseCalendarDateDaysUtc(candidate);
  }
  return candidate;
}

/**
 * サブスクリプションの実効次回請求日（契約中なら基準日以降へ自動ロールオーバー済み）を返す
 */
export function getEffectiveNextBillingDate(
  meta: Pick<SubscriptionMeta, "active" | "billingCycle" | "nextBillingDate">,
  referenceDateIso: string,
): string | undefined {
  if (!meta.nextBillingDate) {
    return undefined;
  }
  if (parseCalendarDateDaysUtc(meta.nextBillingDate) === null) {
    return undefined;
  }
  if (!meta.active) {
    return meta.nextBillingDate.trim();
  }
  return (
    rolloverSubscriptionBillingDate(
      meta.nextBillingDate,
      meta.billingCycle,
      referenceDateIso,
    ) ?? meta.nextBillingDate.trim()
  );
}

/**
 * 金額を日本円表記（例: `¥1,200`）へフォーマットする
 */
export function formatYen(amountYen: number): string {
  const safe = Number.isFinite(amountYen) ? Math.round(amountYen) : 0;
  return `¥${safe.toLocaleString("ja-JP")}`;
}
