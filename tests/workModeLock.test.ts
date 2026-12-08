import { describe, expect, test } from "bun:test";
import {
  WORK_MODE_PIN_DEFAULT_ITERATIONS,
  WORK_MODE_PIN_DERIVED_BYTES,
  WORK_MODE_PIN_SALT_BYTES,
  createWorkModePinRecord,
  decodeBase64Flexible,
  isWorkModeUnlockProtected,
  validateWorkModePinFormat,
  validateWorkModeUnlockConfig,
  verifyWorkModePin,
} from "../src/core/workModeLock.ts";

describe("仕事モード解除保護 (workModeLock)", () => {
  test("PIN 形式検証が 4〜32 文字のみ許可し、短すぎ・長すぎ・空白のみ・制御文字を拒否する", () => {
    expect(validateWorkModePinFormat("1234")).toBeNull();
    expect(validateWorkModePinFormat("a".repeat(32))).toBeNull();

    expect(validateWorkModePinFormat("123")).not.toBeNull();
    expect(validateWorkModePinFormat("a".repeat(33))).not.toBeNull();
    expect(validateWorkModePinFormat("    ")).not.toBeNull();
    expect(validateWorkModePinFormat("1234\n")).not.toBeNull();
  });

  test("PBKDF2-HMAC-SHA-256（16B ソルト・210,000 反復）で PIN 生成と定数時間検証が往復一致する", async () => {
    const record = await createWorkModePinRecord("unirk-9876");
    expect(record.pinIterations).toBe(WORK_MODE_PIN_DEFAULT_ITERATIONS);

    const hashBytes = decodeBase64Flexible(record.pinHash);
    const saltBytes = decodeBase64Flexible(record.pinSalt);
    expect(hashBytes?.byteLength).toBe(WORK_MODE_PIN_DERIVED_BYTES);
    expect(saltBytes?.byteLength).toBe(WORK_MODE_PIN_SALT_BYTES);

    expect(await verifyWorkModePin("unirk-9876", record)).toBe(true);
    expect(await verifyWorkModePin("unirk-9875", record)).toBe(false);
    expect(await verifyWorkModePin("", record)).toBe(false);

    // 許容範囲外の反復回数は拒否
    expect(
      await verifyWorkModePin("unirk-9876", {
        ...record,
        pinIterations: 1_000,
      }),
    ).toBe(false);
  });

  test("解除保護の有効判定と設定スキーマ検証が正しく機能する", async () => {
    const pinRecord = await createWorkModePinRecord("4321");

    expect(
      isWorkModeUnlockProtected({
        enabled: false,
        pinEnabled: true,
        ...pinRecord,
        passkeyEnabled: false,
      }),
    ).toBe(false);

    expect(
      isWorkModeUnlockProtected({
        enabled: true,
        pinEnabled: false,
        passkeyEnabled: false,
      }),
    ).toBe(false);

    const validPinConfig = {
      enabled: true,
      pinEnabled: true,
      ...pinRecord,
      passkeyEnabled: false,
    };
    expect(isWorkModeUnlockProtected(validPinConfig)).toBe(true);
    expect(typeof validateWorkModeUnlockConfig(validPinConfig)).toBe("object");

    const validPasskeyConfig = {
      enabled: true,
      pinEnabled: false,
      passkeyEnabled: true,
      passkeyCredentialId: "AQIDBAUGBwg=",
      passkeyRpId: "ank.red",
    };
    expect(isWorkModeUnlockProtected(validPasskeyConfig)).toBe(true);
    expect(typeof validateWorkModeUnlockConfig(validPasskeyConfig)).toBe(
      "object",
    );

    // pinEnabled なのにハッシュ欠落はエラー
    expect(
      typeof validateWorkModeUnlockConfig({
        enabled: true,
        pinEnabled: true,
        passkeyEnabled: false,
      }),
    ).toBe("string");
  });
});
