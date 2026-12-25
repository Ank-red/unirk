/** 初期プリセットコンテキスト・デフォルト設定・デモサンプルデータ生成 */

import { formatLocalDateIso } from "./privacyFilter.ts";
import type {
  UnirkContext,
  UnirkItem,
  UnirkSettings,
  UnirkTag,
} from "./types.ts";

/** 初回起動時に投入するデフォルトコンテキストプリセット */
export const DEFAULT_CONTEXTS: readonly UnirkContext[] = [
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

/** デフォルトのアプリ全体設定 */
export const DEFAULT_SETTINGS: UnirkSettings = {
  id: "default",
  workModeEnabled: false,
  themeMode: "system",
  themeColor: "#3b5ba9",
  reducedMotion: false,
  activeContextId: null,
};

function addDaysIso(baseDate: Date, offsetDays: number): string {
  const next = new Date(baseDate.getTime());
  next.setDate(next.getDate() + offsetDays);
  return formatLocalDateIso(next);
}

function buildDemoTags(): UnirkTag[] {
  return [
    {
      id: "tag-sprint",
      name: "業務タスク",
      colorHex: "#3b5ba9",
      visibility: "work",
    },
    {
      id: "tag-devtool",
      name: "開発ツール",
      colorHex: "#006a6a",
      visibility: "work",
    },
    {
      id: "tag-home",
      name: "日用品",
      colorHex: "#2e6b3f",
      visibility: "personal",
    },
    {
      id: "tag-secret",
      name: "個人メモ",
      colorHex: "#7d4172",
      visibility: "private",
    },
  ];
}

function buildDemoWorkItems(
  nowIso: string,
  todayIso: string,
  in5DaysIso: string,
): UnirkItem[] {
  return [
    {
      id: "demo-todo-work-1",
      kind: "todo",
      title: "週次レポートの構成をまとめる",
      note: "進捗サマリーと来週のボトルネックを整理して共有する。",
      tags: ["tag-sprint"],
      contextIds: ["ctx-work"],
      visibility: "work",
      pinned: true,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        status: "doing",
        priority: "high",
        dueDate: todayIso,
        estimateMinutes: 45,
      },
    },
    {
      id: "demo-shop-1",
      kind: "shopping",
      title: "USB-C ハブ用予備ケーブル",
      note: "職場デスク持ち込み用の 1m タイプ。",
      tags: ["tag-devtool"],
      contextIds: ["ctx-work"],
      visibility: "work",
      pinned: false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        purchased: false,
        quantity: 2,
        unit: "本",
        estimatedPriceYen: 1800,
        storeName: "家電量販店",
      },
    },
    {
      id: "demo-sub-work-1",
      kind: "subscription",
      title: "業務クラウドドキュメント Pro",
      note: "業務用ナレッジ保管（経費精算対象）。",
      tags: ["tag-devtool"],
      contextIds: ["ctx-work"],
      visibility: "work",
      pinned: false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        active: true,
        amountYen: 1200,
        billingCycle: "monthly",
        nextBillingDate: in5DaysIso,
        paymentMethod: "法人カード",
      },
    },
    {
      id: "demo-idea-work-1",
      kind: "idea",
      title: "ドキュメント検索のショートカット改善案",
      note: "よく使うタグの組み合わせをワンクリックで呼び出す仕組み。",
      tags: ["tag-sprint"],
      contextIds: ["ctx-work"],
      visibility: "work",
      pinned: true,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        category: "業務効率化",
        status: "drafting",
      },
    },
  ];
}

function buildDemoPrivateItems(
  nowIso: string,
  in3DaysIso: string,
): UnirkItem[] {
  return [
    {
      id: "demo-todo-personal-1",
      kind: "todo",
      title: "健康診断の予約を入れる",
      note: "平日の午前中で候補日を確認する（私用タスク）。",
      tags: ["tag-home"],
      contextIds: ["ctx-life"],
      visibility: "personal",
      pinned: false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        status: "todo",
        priority: "medium",
        dueDate: in3DaysIso,
        estimateMinutes: 15,
      },
    },
    {
      id: "demo-shop-private-1",
      kind: "shopping",
      title: "コーヒー豆（深煎り）",
      note: "自宅の在庫が残りわずか。",
      tags: ["tag-home"],
      contextIds: ["ctx-life"],
      visibility: "personal",
      pinned: false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        purchased: false,
        quantity: 200,
        unit: "g",
        estimatedPriceYen: 1400,
        storeName: "近所のロースタリー",
      },
    },
    {
      id: "demo-sub-private-1",
      kind: "subscription",
      title: "動画・音楽エンタメ見放題",
      note: "個人契約のエンタメサブスク（年額プラン）。",
      tags: ["tag-secret"],
      contextIds: ["ctx-hobby"],
      visibility: "private",
      pinned: false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        active: true,
        amountYen: 12000,
        billingCycle: "yearly",
        nextBillingDate: in3DaysIso,
        paymentMethod: "個人カード",
      },
    },
    {
      id: "demo-place-1",
      kind: "place",
      title: "静かな喫茶店（神保町）",
      note: "休日の読書と手帳整理に行きたい場所。",
      tags: ["tag-secret"],
      contextIds: ["ctx-hobby"],
      visibility: "private",
      pinned: false,
      archived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        visited: false,
        area: "千代田区神保町",
        rating: 4.5,
        budgetNote: "¥1,000 前後",
      },
    },
  ];
}

/**
 * 仕事モード検証や使い勝手確認に使えるデモ用サンプルデータセットを生成する
 */
export function createDemoDataset(now: Date = new Date()): {
  contexts: UnirkContext[];
  tags: UnirkTag[];
  items: UnirkItem[];
} {
  const nowIso = now.toISOString();
  const todayIso = formatLocalDateIso(now);
  const in3DaysIso = addDaysIso(now, 3);
  const in5DaysIso = addDaysIso(now, 5);

  const contexts: UnirkContext[] = DEFAULT_CONTEXTS.map((c) => ({ ...c }));
  const tags = buildDemoTags();
  const items = [
    ...buildDemoWorkItems(nowIso, todayIso, in5DaysIso),
    ...buildDemoPrivateItems(nowIso, in3DaysIso),
  ];
  return { contexts, tags, items };
}
