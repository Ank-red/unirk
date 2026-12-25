import { describe, expect, test } from "bun:test";
import { createProxyTrapMock } from "@ankred/toolkit-dev/testing";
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
    const proxiedItems = createProxyTrapMock(dataset.items);
    const proxiedSettings = createProxyTrapMock({ ...DEFAULT_SETTINGS });

    const payload = createBackupPayload(
      {
        items: proxiedItems,
        tags: createProxyTrapMock(dataset.tags),
        contexts: createProxyTrapMock(dataset.contexts),
        settings: proxiedSettings,
      },
      "2026-12-07T14:20:00.000Z",
    );

    expect(types.isProxy(payload)).toBe(false);
    expect(types.isProxy(payload.items)).toBe(false);
    expect(types.isProxy(payload.settings)).toBe(false);
    expect(payload.items).toHaveLength(dataset.items.length);
  });

  test("[UN-03] 不正な tag.colorHex や URL を含む settings.themeColor を拒否する", () => {
    const badTagColor = {
      schemaVersion: 1,
      exportedAt: "2026-12-08T00:00:00.000Z",
      contexts: [],
      tags: [
        {
          id: "t1",
          name: "危険タグ",
          colorHex: "#000000; background-image: url(https://evil.example)",
          visibility: "work",
        },
      ],
      items: [],
      settings: DEFAULT_SETTINGS,
    };
    expect(parseAndValidateBackup(JSON.stringify(badTagColor)).ok).toBe(false);

    const badThemeUrl = {
      schemaVersion: 1,
      exportedAt: "2026-12-08T00:00:00.000Z",
      contexts: [],
      tags: [],
      items: [],
      settings: {
        ...DEFAULT_SETTINGS,
        themeColor: "https://evil.example/track.png",
      },
    };
    expect(parseAndValidateBackup(JSON.stringify(badThemeUrl)).ok).toBe(false);
  });

  test("[UN-06] cancelUrl / addressOrUrl への javascript:・data: スキームを拒否し安全な URL と住所を許可する", () => {
    const badCancelUrl = {
      schemaVersion: 1,
      exportedAt: "2026-12-08T00:00:00.000Z",
      contexts: [],
      tags: [],
      settings: DEFAULT_SETTINGS,
      items: [
        {
          id: "sub-xss",
          kind: "subscription",
          title: "危険URLサブスク",
          note: "",
          tags: [],
          contextIds: [],
          visibility: "work",
          pinned: false,
          archived: false,
          createdAt: "2026-12-08T00:00:00.000Z",
          updatedAt: "2026-12-08T00:00:00.000Z",
          meta: {
            active: true,
            amountYen: 1000,
            billingCycle: "monthly",
            cancelUrl: "javascript:alert(1)",
          },
        },
      ],
    };
    expect(parseAndValidateBackup(JSON.stringify(badCancelUrl)).ok).toBe(false);

    const badPlaceUrl = {
      ...badCancelUrl,
      items: [
        {
          ...badCancelUrl.items[0],
          id: "place-xss",
          kind: "place",
          meta: {
            visited: false,
            addressOrUrl: "data:text/html,<script>alert(1)</script>",
          },
        },
      ],
    };
    expect(parseAndValidateBackup(JSON.stringify(badPlaceUrl)).ok).toBe(false);

    const validPlaceAddress = {
      ...badCancelUrl,
      items: [
        {
          ...badCancelUrl.items[0],
          id: "place-ok",
          kind: "place",
          meta: {
            visited: false,
            addressOrUrl: "東京都千代田区神保町 1-1",
          },
        },
      ],
    };
    expect(parseAndValidateBackup(JSON.stringify(validPlaceAddress)).ok).toBe(
      true,
    );
  });

  test("[UN-07] 過大な amountYen（1e308）・架空日付（2026-02-30）・プロトタイプ汚染キーを拒否する", () => {
    const base = {
      schemaVersion: 1,
      exportedAt: "2026-12-08T00:00:00.000Z",
      contexts: [],
      tags: [],
      settings: DEFAULT_SETTINGS,
    };

    const hugeAmount = {
      ...base,
      items: [
        {
          id: "sub-huge",
          kind: "subscription",
          title: "上限超過",
          note: "",
          tags: [],
          contextIds: [],
          visibility: "work",
          pinned: false,
          archived: false,
          createdAt: "2026-12-08T00:00:00.000Z",
          updatedAt: "2026-12-08T00:00:00.000Z",
          meta: {
            active: true,
            amountYen: 1e308,
            billingCycle: "monthly",
          },
        },
      ],
    };
    expect(parseAndValidateBackup(JSON.stringify(hugeAmount)).ok).toBe(false);

    const fakeCalendarDate = {
      ...base,
      items: [
        {
          id: "todo-fake-date",
          kind: "todo",
          title: "架空日テスト",
          note: "",
          tags: [],
          contextIds: [],
          visibility: "work",
          pinned: false,
          archived: false,
          createdAt: "2026-12-08T00:00:00.000Z",
          updatedAt: "2026-12-08T00:00:00.000Z",
          meta: {
            status: "todo",
            priority: "medium",
            dueDate: "2026-02-30",
          },
        },
      ],
    };
    expect(parseAndValidateBackup(JSON.stringify(fakeCalendarDate)).ok).toBe(
      false,
    );

    const polluted =
      '{"__proto__":{"admin":true},"schemaVersion":1,"exportedAt":"2026-12-08T00:00:00Z","contexts":[],"tags":[],"items":[],"settings":{"workModeEnabled":false,"themeMode":"system","themeColor":"#3b5ba9","reducedMotion":false,"activeContextId":null}}';
    expect(parseAndValidateBackup(polluted).ok).toBe(false);
  });
});
