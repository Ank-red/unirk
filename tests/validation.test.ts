import { describe, expect, test } from "bun:test";
import {
  DEFAULT_ACCENT_COLOR,
  isValidCalendarDateIso,
  isValidHexColor,
  isValidSafeAmountYen,
  MAX_SAFE_YEN_AMOUNT,
  sanitizeExternalHttpUrl,
  sanitizeHexColor,
} from "../src/core/validation.ts";

describe("入力・境界セキュリティ検証 (validation)", () => {
  test("HEX カラー検証が厳格 #RRGGBB のみ許可し CSS 注入・外部 URL を完全遮断する", () => {
    expect(isValidHexColor("#3b5ba9")).toBe(true);
    expect(isValidHexColor("#ABCDEF")).toBe(true);

    expect(isValidHexColor("#fff")).toBe(false);
    expect(isValidHexColor("3b5ba9")).toBe(false);
    expect(
      isValidHexColor("#3b5ba9; background:url(https://evil.example)"),
    ).toBe(false);
    expect(isValidHexColor("https://evil.example/theme.png")).toBe(false);

    expect(sanitizeHexColor("https://evil.example/beacon.png")).toBe(
      DEFAULT_ACCENT_COLOR,
    );
    expect(sanitizeHexColor("#112233; position:fixed")).toBe(
      DEFAULT_ACCENT_COLOR,
    );
    expect(sanitizeHexColor("  #006a6a  ")).toBe("#006a6a");
  });

  test("外部 URL 検証が http/https のみ許可し javascript: / data: / 住所文字列を拒否する", () => {
    expect(sanitizeExternalHttpUrl("https://example.com/cancel?id=1")).toBe(
      "https://example.com/cancel?id=1",
    );
    expect(sanitizeExternalHttpUrl("http://localhost:5173/test")).toBe(
      "http://localhost:5173/test",
    );

    expect(sanitizeExternalHttpUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalHttpUrl("JaVaScRiPt:alert(1)")).toBeNull();
    expect(
      sanitizeExternalHttpUrl("data:text/html,<script>alert(1)</script>"),
    ).toBeNull();
    expect(sanitizeExternalHttpUrl("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizeExternalHttpUrl("file:///etc/passwd")).toBeNull();
    expect(sanitizeExternalHttpUrl("//evil.example/phish")).toBeNull();
    expect(
      sanitizeExternalHttpUrl("https://user:pass@example.com/"),
    ).toBeNull();
    expect(sanitizeExternalHttpUrl("千代田区神保町 1-1")).toBeNull();
  });

  test("実在カレンダー日付検証が 2026-02-30 等の架空日を拒否し閏年 2024-02-29 を許可する", () => {
    expect(isValidCalendarDateIso("2026-12-08")).toBe(true);
    expect(isValidCalendarDateIso("2024-02-29")).toBe(true);

    expect(isValidCalendarDateIso("2026-02-30")).toBe(false);
    expect(isValidCalendarDateIso("2025-02-29")).toBe(false);
    expect(isValidCalendarDateIso("2026-04-31")).toBe(false);
    expect(isValidCalendarDateIso("2026-13-01")).toBe(false);
    expect(isValidCalendarDateIso("invalid")).toBe(false);
  });

  test("金額上限検証が 0〜1 兆円のみ許可し 1e308 や負数・Infinity を拒否する", () => {
    expect(isValidSafeAmountYen(0)).toBe(true);
    expect(isValidSafeAmountYen(MAX_SAFE_YEN_AMOUNT)).toBe(true);

    expect(isValidSafeAmountYen(-1)).toBe(false);
    expect(isValidSafeAmountYen(MAX_SAFE_YEN_AMOUNT + 1)).toBe(false);
    expect(isValidSafeAmountYen(1e308)).toBe(false);
    expect(isValidSafeAmountYen(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isValidSafeAmountYen(Number.NaN)).toBe(false);
  });
});
