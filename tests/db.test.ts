import { describe, expect, test } from "bun:test";
import { types } from "node:util";
import {
  clonePlain,
  deleteContextAndDetach,
  deleteTagAndDetach,
  seedDemoDatasetToDb,
  type UnirkDatabase,
} from "../src/core/db.ts";
import { createDemoDataset, DEFAULT_SETTINGS } from "../src/core/seedData.ts";
import type {
  UnirkContext,
  UnirkItem,
  UnirkSettings,
  UnirkTag,
} from "../src/core/types.ts";

/**
 * Svelte 5 の深い $state Proxy を模して、オブジェクトと配列を再帰的に Proxy 化する
 */
function wrapDeepProxy<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    const proxiedItems = value.map((entry) => wrapDeepProxy(entry));
    return new Proxy(proxiedItems, {}) as unknown as T;
  }
  const copy: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    copy[key] = wrapDeepProxy(entry);
  }
  return new Proxy(copy, {}) as T;
}

describe("IndexedDB 保存用プレーン複製 (clonePlain)", () => {
  test("深い Proxy でラップした UnirkSettings をエラーなく非 Proxy プレーンオブジェクトへ複製できる", () => {
    const proxiedSettings: UnirkSettings = wrapDeepProxy({
      ...DEFAULT_SETTINGS,
      workModeEnabled: true,
      themeMode: "dark",
      themeColor: "#006a6a",
      reducedMotion: true,
      activeContextId: "ctx-work",
    });

    expect(types.isProxy(proxiedSettings)).toBe(true);

    const cloned = clonePlain(proxiedSettings);

    expect(types.isProxy(cloned)).toBe(false);
    expect(cloned).toEqual({
      id: "default",
      workModeEnabled: true,
      themeMode: "dark",
      themeColor: "#006a6a",
      reducedMotion: true,
      activeContextId: "ctx-work",
    });
    expect(cloned).not.toBe(proxiedSettings);
  });

  test("深い Proxy でラップした UnirkItem（配列・meta含む）をエラーなく非 Proxy プレーンオブジェクトへ複製できる", () => {
    const now = "2026-12-07T14:00:00.000Z";
    const proxiedItem: UnirkItem = wrapDeepProxy({
      id: "item-proxy-test",
      kind: "todo",
      title: "Proxy 複製回帰テスト",
      note: "tags / contextIds / meta もすべて Proxy 化されている",
      tags: ["tag-work", "tag-urgent"],
      contextIds: ["ctx-work"],
      visibility: "work",
      pinned: true,
      archived: false,
      createdAt: now,
      updatedAt: now,
      meta: {
        status: "doing",
        priority: "high",
        dueDate: "2026-12-08",
        estimateMinutes: 30,
      },
    });

    expect(types.isProxy(proxiedItem)).toBe(true);
    expect(types.isProxy(proxiedItem.tags)).toBe(true);
    expect(types.isProxy(proxiedItem.contextIds)).toBe(true);
    expect(types.isProxy(proxiedItem.meta)).toBe(true);

    const cloned = clonePlain(proxiedItem);

    expect(types.isProxy(cloned)).toBe(false);
    expect(types.isProxy(cloned.tags)).toBe(false);
    expect(types.isProxy(cloned.contextIds)).toBe(false);
    expect(types.isProxy(cloned.meta)).toBe(false);
    expect(cloned.id).toBe("item-proxy-test");
    expect(cloned.tags).toEqual(["tag-work", "tag-urgent"]);
    expect(cloned.contextIds).toEqual(["ctx-work"]);
    expect(cloned.kind).toBe("todo");
    if (cloned.kind === "todo") {
      expect(cloned.meta).toEqual({
        status: "doing",
        priority: "high",
        dueDate: "2026-12-08",
        estimateMinutes: 30,
      });
    }
  });

  test("[UN-13] clonePlain は Proxy を解除しつつ NaN を null へ変質させず保持する", () => {
    const proxied = wrapDeepProxy({
      nested: { value: Number.NaN, ok: 42 },
      arr: [1, Number.NaN],
    });
    const cloned = clonePlain(proxied);
    expect(types.isProxy(cloned)).toBe(false);
    expect(Number.isNaN(cloned.nested.value)).toBe(true);
    expect(cloned.nested.ok).toBe(42);
    expect(Number.isNaN(cloned.arr[1])).toBe(true);
  });
});

/** db.ts トランザクション挙動検証用の最小インメモリ UnirkDatabase モック */
function createMockUnirkDb(initial: {
  items?: UnirkItem[];
  tags?: UnirkTag[];
  contexts?: UnirkContext[];
  settings?: UnirkSettings[];
}) {
  const itemMap = new Map<string, UnirkItem>(
    (initial.items ?? []).map((x) => [x.id, structuredClone(x)]),
  );
  const tagMap = new Map<string, UnirkTag>(
    (initial.tags ?? []).map((x) => [x.id, structuredClone(x)]),
  );
  const contextMap = new Map<string, UnirkContext>(
    (initial.contexts ?? []).map((x) => [x.id, structuredClone(x)]),
  );
  const settingsMap = new Map<string, UnirkSettings>(
    (initial.settings ?? []).map((x) => [x.id, structuredClone(x)]),
  );

  const mockDb = {
    items: {
      toArray: async () => [...itemMap.values()],
      put: async (v: UnirkItem) => {
        itemMap.set(v.id, structuredClone(v));
      },
      bulkPut: async (arr: UnirkItem[]) => {
        for (const v of arr) itemMap.set(v.id, structuredClone(v));
      },
      where: (field: "tags" | "contextIds") => ({
        equals: (targetId: string) => ({
          toArray: async () =>
            [...itemMap.values()].filter((i) => i[field].includes(targetId)),
        }),
      }),
    },
    tags: {
      toArray: async () => [...tagMap.values()],
      get: async (id: string) => tagMap.get(id),
      delete: async (id: string) => {
        tagMap.delete(id);
      },
      bulkPut: async (arr: UnirkTag[]) => {
        for (const v of arr) tagMap.set(v.id, structuredClone(v));
      },
    },
    contexts: {
      toArray: async () => [...contextMap.values()],
      get: async (id: string) => contextMap.get(id),
      delete: async (id: string) => {
        contextMap.delete(id);
      },
      bulkPut: async (arr: UnirkContext[]) => {
        for (const v of arr) contextMap.set(v.id, structuredClone(v));
      },
    },
    settings: {
      get: async (id: string) => settingsMap.get(id),
      put: async (v: UnirkSettings) => {
        settingsMap.set(v.id, structuredClone(v));
      },
    },
    transaction: async (...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<unknown>;
      return fn();
    },
  } as unknown as UnirkDatabase;

  return { mockDb, itemMap, tagMap, contextMap };
}

describe("IndexedDB プライバシー境界保護 (db)", () => {
  test("[UN-04] seedDemoDatasetToDb は既存 ctx-work の isWorkSafe=false を上書きしない", async () => {
    const { mockDb, contextMap } = createMockUnirkDb({
      contexts: [
        {
          id: "ctx-work",
          name: "仕事（秘匿設定中）",
          icon: "work",
          isWorkSafe: false,
          sortOrder: 1,
        },
      ],
    });

    await seedDemoDatasetToDb(createDemoDataset(), mockDb);

    expect(contextMap.get("ctx-work")?.isWorkSafe).toBe(false);
    expect(contextMap.get("ctx-work")?.name).toBe("仕事（秘匿設定中）");
    expect(contextMap.has("ctx-life")).toBe(true);
    expect(contextMap.has("ctx-hobby")).toBe(true);
  });

  test("[UN-05] deleteTagAndDetach / deleteContextAndDetach が非安全参照削除時に work アイテムを personal へ降格する", async () => {
    const now = "2026-12-08T00:00:00.000Z";
    const { mockDb, itemMap } = createMockUnirkDb({
      tags: [
        {
          id: "tag-private",
          name: "秘密タグ",
          colorHex: "#7d4172",
          visibility: "private",
        },
      ],
      contexts: [
        {
          id: "ctx-hobby",
          name: "趣味",
          icon: "interests",
          isWorkSafe: false,
          sortOrder: 3,
        },
      ],
      items: [
        {
          id: "item-hidden-by-tag",
          kind: "todo",
          title: "非仕事タグで隠蔽中",
          note: "",
          tags: ["tag-private"],
          contextIds: [],
          visibility: "work",
          pinned: false,
          archived: false,
          createdAt: now,
          updatedAt: now,
          meta: { status: "todo", priority: "low" },
        },
        {
          id: "item-hidden-by-ctx",
          kind: "todo",
          title: "非安全コンテキストで隠蔽中",
          note: "",
          tags: [],
          contextIds: ["ctx-hobby"],
          visibility: "work",
          pinned: false,
          archived: false,
          createdAt: now,
          updatedAt: now,
          meta: { status: "todo", priority: "low" },
        },
      ],
    });

    const tagRes = await deleteTagAndDetach("tag-private", mockDb, now);
    expect(tagRes.demotedItemIds).toEqual(["item-hidden-by-tag"]);
    expect(itemMap.get("item-hidden-by-tag")?.visibility).toBe("personal");
    expect(itemMap.get("item-hidden-by-tag")?.tags).toEqual([]);

    const ctxRes = await deleteContextAndDetach("ctx-hobby", mockDb, now);
    expect(ctxRes.demotedItemIds).toEqual(["item-hidden-by-ctx"]);
    expect(itemMap.get("item-hidden-by-ctx")?.visibility).toBe("personal");
    expect(itemMap.get("item-hidden-by-ctx")?.contextIds).toEqual([]);
  });
});
