/** structuredClone Proxy トラップ（$state.snapshot() 漏れ検出）回帰テスト */

import { describe, expect, it } from "bun:test";
import { clonePlain } from "../src/core/db.ts";
import { createDemoDataset, DEFAULT_SETTINGS } from "../src/core/seedData.ts";
import { createInitialPinLockoutState } from "../src/core/workModeLock.ts";

/** 深い Proxy を生成して実ブラウザの Svelte 5 $state Proxy を模擬する */
function wrapDeepProxy<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  const target = value as Record<string, unknown>;
  return new Proxy(target, {
    get(obj, prop, receiver) {
      const entry = Reflect.get(obj, prop, receiver);
      return wrapDeepProxy(entry);
    },
  }) as unknown as T;
}

describe("structuredClone Proxy トラップ回帰テスト ($state.snapshot 漏れ防止)", () => {
  it("生の Proxy オブジェクトを structuredClone に渡すと DataCloneError を検知できる", () => {
    const proxiedSettings = wrapDeepProxy({ ...DEFAULT_SETTINGS });
    expect(() => structuredClone(proxiedSettings)).toThrow();
  });

  it("clonePlain を通した UnirkSettings / UnirkItem / PinLockoutState は structuredClone に成功する", () => {
    const demo = createDemoDataset();
    const proxiedSettings = wrapDeepProxy({ ...DEFAULT_SETTINGS });
    const proxiedItem = wrapDeepProxy(demo.items[0]);
    const proxiedLockout = wrapDeepProxy(createInitialPinLockoutState());

    expect(() => structuredClone(clonePlain(proxiedSettings))).not.toThrow();
    expect(() => structuredClone(clonePlain(proxiedItem))).not.toThrow();
    expect(() => structuredClone(clonePlain(proxiedLockout))).not.toThrow();

    const clonedItem = structuredClone(clonePlain(proxiedItem));
    expect(clonedItem.id).toBe(demo.items[0].id);
    expect(clonedItem.kind).toBe(demo.items[0].kind);
    expect(clonedItem.meta).toEqual(demo.items[0].meta);
  });
});
