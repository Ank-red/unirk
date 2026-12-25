/** 判別型 ItemDraft の生成・種別切替・検証変換ユニットテスト */

import { describe, expect, it } from "bun:test";
import {
  buildItemFromDraft,
  createItemDraft,
  switchItemDraftKind,
} from "../src/core/itemDraft.ts";

describe("判別型 ItemDraft (itemDraft)", () => {
  it("新規ドラフトは種別に応じた meta 構造を持ち、仕事モード ON 時は visibility が work に固定される", () => {
    const draft = createItemDraft(null, "subscription", true, "ctx-work");
    expect(draft.kind).toBe("subscription");
    expect(draft.visibility).toBe("work");
    expect(draft.contextIds).toEqual(["ctx-work"]);
    if (draft.kind === "subscription") {
      expect(draft.meta.billingCycle).toBe("monthly");
      expect(draft.meta.active).toBe(true);
    }
  });

  it("switchItemDraftKind は共通フィールドを保持したまま meta を対象種別へ切り替える", () => {
    const base = createItemDraft(null, "todo", false, "ctx-life");
    base.title = "テスト項目";
    base.note = "メモ";
    base.tags = ["tag-1"];
    base.pinned = true;

    const switched = switchItemDraftKind(base, "shopping");
    expect(switched.kind).toBe("shopping");
    expect(switched.title).toBe("テスト項目");
    expect(switched.note).toBe("メモ");
    expect(switched.tags).toEqual(["tag-1"]);
    expect(switched.pinned).toBe(true);
    if (switched.kind === "shopping") {
      expect(switched.meta.quantity).toBe("1");
      expect(switched.meta.purchased).toBe(false);
    }
  });

  it("buildItemFromDraft は不正な URL スキーム・架空日付を拒否し正常値を UnirkItem へ変換する", () => {
    const draft = createItemDraft(null, "subscription", false, null);
    draft.title = "動画配信";
    if (draft.kind === "subscription") {
      draft.meta.amountYen = "1200";
      draft.meta.cancelUrl = "javascript:alert(1)";
    }

    const badUrl = buildItemFromDraft(draft, {
      existing: null,
      nowIso: "2026-12-20T00:00:00.000Z",
      workModeEnabled: false,
      allowedTagIds: new Set(),
      allowedContextIds: new Set(),
    });
    expect(badUrl.ok).toBe(false);

    if (draft.kind === "subscription") {
      draft.meta.cancelUrl = "https://example.com/cancel";
      draft.meta.nextBillingDate = "2026-02-30";
    }
    const badDate = buildItemFromDraft(draft, {
      existing: null,
      nowIso: "2026-12-20T00:00:00.000Z",
      workModeEnabled: false,
      allowedTagIds: new Set(),
      allowedContextIds: new Set(),
    });
    expect(badDate.ok).toBe(false);

    if (draft.kind === "subscription") {
      draft.meta.nextBillingDate = "2026-12-31";
    }
    const ok = buildItemFromDraft(draft, {
      existing: null,
      nowIso: "2026-12-20T00:00:00.000Z",
      workModeEnabled: true,
      allowedTagIds: new Set(["allowed-tag"]),
      allowedContextIds: new Set(),
    });
    expect(ok.ok).toBe(true);
    if (ok.ok && ok.item.kind === "subscription") {
      expect(ok.item.visibility).toBe("work");
      expect(ok.item.meta.amountYen).toBe(1200);
      expect(ok.item.meta.nextBillingDate).toBe("2026-12-31");
      expect(ok.item.meta.cancelUrl).toBe("https://example.com/cancel");
    }
  });
});
