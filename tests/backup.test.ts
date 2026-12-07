import { describe, expect, test } from "bun:test";
import { types } from "node:util";
import {
  createBackupPayload,
  parseAndValidateBackup,
  serializeBackup,
} from "../src/core/backup.ts";
import { createDemoDataset, DEFAULT_SETTINGS } from "../src/core/seedData.ts";

describe("JSON バックアップ＆バリデーション付き復元 (backup)", () => {
  test("全種別を含むバックアップのシリアライズと検証パースが往復一致する", () => {
    const dataset = createDemoDataset(new Date("2026-12-07T09:00:00.000Z"));
    const json = serializeBackup(
      {
        items: dataset.items,
        tags: dataset.tags,
        contexts: dataset.contexts,
        settings: { ...DEFAULT_SETTINGS, workModeEnabled: true },
      },
      "2026-12-07T10:00:00.000Z",
    );

    const result = parseAndValidateBackup(json);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.payload.schemaVersion).toBe(1);
    expect(result.payload.items).toHaveLength(dataset.items.length);
    expect(result.payload.tags).toHaveLength(dataset.tags.length);
    expect(result.payload.contexts).toHaveLength(dataset.contexts.length);
    expect(result.payload.settings.workModeEnabled).toBe(true);
  });

  test("不正な JSON 構文を拒否する", () => {
    const res = parseAndValidateBackup("{ broken json");
    expect(res.ok).toBe(false);
  });

  test("未対応の schemaVersion を拒否する", () => {
    const res = parseAndValidateBackup(
      JSON.stringify({
        schemaVersion: 99,
        exportedAt: "2026-12-07T00:00:00.000Z",
        contexts: [],
        tags: [],
        items: [],
        settings: DEFAULT_SETTINGS,
      }),
    );
    expect(res.ok).toBe(false);
  });

  test("種別と meta の構造が食い違う不正アイテムを拒否する", () => {
    const invalidPayload = {
      schemaVersion: 1,
      exportedAt: "2026-12-07T00:00:00.000Z",
      contexts: [],
      tags: [],
      settings: DEFAULT_SETTINGS,
      items: [
        {
          id: "bad-item",
          kind: "todo",
          title: "壊れたデータ",
          note: "",
          tags: [],
          contextIds: [],
          visibility: "work",
          pinned: false,
          archived: false,
          createdAt: "2026-12-07T00:00:00.000Z",
          updatedAt: "2026-12-07T00:00:00.000Z",
          meta: {
            // todo なのに subscription 用フィールドが渡されている
            active: true,
            amountYen: 1000,
            billingCycle: "monthly",
          },
        },
      ],
    };

    const res = parseAndValidateBackup(JSON.stringify(invalidPayload));
    expect(res.ok).toBe(false);
  });

  test("重複 ID を含むバックアップを拒否する", () => {
    const dupTagPayload = {
      schemaVersion: 1,
      exportedAt: "2026-12-07T00:00:00.000Z",
      contexts: [],
      tags: [
        { id: "t1", name: "タグA", colorHex: "#111111", visibility: "work" },
        { id: "t1", name: "タグB", colorHex: "#222222", visibility: "work" },
      ],
      items: [],
      settings: DEFAULT_SETTINGS,
    };

    const res = parseAndValidateBackup(JSON.stringify(dupTagPayload));
    expect(res.ok).toBe(false);
  });

  test("Proxy ラップされたストア状態を createBackupPayload に渡してもエラーなくプレーン化される", () => {
    const dataset = createDemoDataset(new Date("2026-12-07T09:00:00.000Z"));
    const proxiedItems = new Proxy(
      dataset.items.map((item) => new Proxy(item, {})),
      {},
    );
    const proxiedSettings = new Proxy({ ...DEFAULT_SETTINGS }, {});

    const payload = createBackupPayload(
      {
        items: proxiedItems,
        tags: new Proxy(dataset.tags, {}),
        contexts: new Proxy(dataset.contexts, {}),
        settings: proxiedSettings,
      },
      "2026-12-07T14:20:00.000Z",
    );

    expect(types.isProxy(payload)).toBe(false);
    expect(types.isProxy(payload.items)).toBe(false);
    expect(types.isProxy(payload.settings)).toBe(false);
    expect(payload.items).toHaveLength(dataset.items.length);
  });
});
