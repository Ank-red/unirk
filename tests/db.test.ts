import { describe, expect, test } from "bun:test";
import { types } from "node:util";
import { clonePlain } from "../src/core/db.ts";
import { DEFAULT_SETTINGS } from "../src/core/seedData.ts";
import type { UnirkItem, UnirkSettings } from "../src/core/types.ts";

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
});
