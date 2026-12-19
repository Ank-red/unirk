/** アイテム一覧表示用のステータス判定・ラベル・メタバッジ生成ヘルパー */

import { formatLocalDateIso } from "./privacyFilter.ts";
import {
  formatYen,
  getEffectiveNextBillingDate,
  toMonthlyYen,
} from "./subscriptionCalc.ts";
import type { BillingCycle, UnirkItem } from "./types.ts";

const BILLING_CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly: "月額",
  yearly: "年額",
  weekly: "週額",
};

/**
 * アイテムが完了・購入済・訪問済・停止済などの「完了側」状態か判定する
 */
export function isItemSettled(item: UnirkItem): boolean {
  switch (item.kind) {
    case "todo":
      return item.meta.status === "done";
    case "shopping":
      return item.meta.purchased;
    case "subscription":
      return !item.meta.active;
    case "place":
      return item.meta.visited;
    case "idea":
      return item.meta.status === "archived";
  }
}

/**
 * ワンタップ主アクションボタンの表示ラベルを返す
 */
export function getPrimaryActionLabel(item: UnirkItem): string {
  switch (item.kind) {
    case "todo":
      return item.meta.status === "done" ? "未完了へ" : "完了";
    case "shopping":
      return item.meta.purchased ? "未購入へ" : "購入済";
    case "subscription":
      return item.meta.active ? "契約中" : "停止中";
    case "place":
      return item.meta.visited ? "未訪問へ" : "訪問済";
    case "idea":
      switch (item.meta.status) {
        case "seed":
          return "種 → 下書きへ";
        case "drafting":
          return "下書き → 保管へ";
        case "archived":
          return "保管 → 種へ";
      }
  }
}

/**
 * 種別固有メタデータの簡潔な要約行リストを生成する
 */
export function getItemMetaBadges(
  item: UnirkItem,
  referenceDateIso: string = formatLocalDateIso(),
): string[] {
  const badges: string[] = [];

  switch (item.kind) {
    case "todo": {
      const statusText =
        item.meta.status === "todo"
          ? "未着手"
          : item.meta.status === "doing"
            ? "進行中"
            : "完了";
      const priorityText =
        item.meta.priority === "high"
          ? "優先: 高"
          : item.meta.priority === "medium"
            ? "優先: 中"
            : "優先: 低";
      badges.push(statusText, priorityText);
      if (item.meta.dueDate) {
        badges.push(`期限: ${item.meta.dueDate}`);
      }
      if (item.meta.estimateMinutes !== undefined) {
        badges.push(`約 ${item.meta.estimateMinutes} 分`);
      }
      break;
    }
    case "shopping": {
      const qtyText = item.meta.unit
        ? `${item.meta.quantity}${item.meta.unit}`
        : `数量 ${item.meta.quantity}`;
      badges.push(qtyText);
      if (item.meta.estimatedPriceYen !== undefined) {
        badges.push(`目安 ${formatYen(item.meta.estimatedPriceYen)}`);
      }
      if (item.meta.storeName) {
        badges.push(item.meta.storeName);
      }
      break;
    }
    case "subscription": {
      const cycleLabel = BILLING_CYCLE_LABELS[item.meta.billingCycle];
      badges.push(`${cycleLabel} ${formatYen(item.meta.amountYen)}`);
      if (item.meta.billingCycle !== "monthly") {
        const monthly = Math.round(
          toMonthlyYen(item.meta.amountYen, item.meta.billingCycle),
        );
        badges.push(`月換算 ${formatYen(monthly)}`);
      }
      const effectiveNextBillingDate = getEffectiveNextBillingDate(
        item.meta,
        referenceDateIso,
      );
      if (effectiveNextBillingDate) {
        badges.push(`次回: ${effectiveNextBillingDate}`);
      }
      if (item.meta.paymentMethod) {
        badges.push(item.meta.paymentMethod);
      }
      break;
    }
    case "place": {
      if (item.meta.area) {
        badges.push(item.meta.area);
      }
      if (item.meta.rating !== undefined) {
        badges.push(`★ ${item.meta.rating}`);
      }
      if (item.meta.budgetNote) {
        badges.push(item.meta.budgetNote);
      }
      break;
    }
    case "idea": {
      const ideaStatusLabel =
        item.meta.status === "seed"
          ? "種"
          : item.meta.status === "drafting"
            ? "下書き"
            : "保管済み";
      badges.push(ideaStatusLabel);
      if (item.meta.category) {
        badges.push(item.meta.category);
      }
      break;
    }
  }

  return badges;
}
