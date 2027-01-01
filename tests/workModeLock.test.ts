import { describe, expect, test } from "bun:test";
import {
  createInitialPinLockoutState,
  createWorkModePinRecord,
  decodeBase64Flexible,
  getWorkModePinLockoutRemainingMs,
  getWorkModePinLockoutRemainingSeconds,
  isWorkModePinLockedOut,
  isWorkModeUnlockProtected,
  normalizePinLockoutState,
  recordWorkModePinFailure,
  resetWorkModePinLockout,
  validateWorkModePinFormat,
  validateWorkModeUnlockConfig,
  verifyWorkModePin,
  WORK_MODE_PIN_DEFAULT_ITERATIONS,
  WORK_MODE_PIN_DERIVED_BYTES,
  WORK_MODE_PIN_LOCKOUT_DURATION_MS,
  WORK_MODE_PIN_MAX_FAILED_ATTEMPTS,
  WORK_MODE_PIN_SALT_BYTES,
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

  test("5 回連続失敗で 60 秒間ロックアウトし、期限経過後に自動解除される", () => {
    const t0 = Date.parse("2026-12-10T03:00:00.000Z");
    let state = createInitialPinLockoutState(t0);

    // 1〜4 回目の失敗は未ロックで残り試行回数が減算される
    for (
      let attempt = 1;
      attempt < WORK_MODE_PIN_MAX_FAILED_ATTEMPTS;
      attempt += 1
    ) {
      const res = recordWorkModePinFailure(state, t0 + attempt * 1000);
      expect(res.lockedOut).toBe(false);
      expect(res.state.failedAttempts).toBe(attempt);
      expect(res.state.lockedUntilMs).toBeNull();
      expect(res.remainingAttempts).toBe(
        WORK_MODE_PIN_MAX_FAILED_ATTEMPTS - attempt,
      );
      expect(res.remainingSeconds).toBe(0);
      state = res.state;
    }

    // 5 回目の失敗で 60 秒ロックアウト発動
    const tFail5 = t0 + 5_000;
    const lockedRes = recordWorkModePinFailure(state, tFail5);
    expect(lockedRes.lockedOut).toBe(true);
    expect(lockedRes.state.failedAttempts).toBe(
      WORK_MODE_PIN_MAX_FAILED_ATTEMPTS,
    );
    expect(lockedRes.state.lockedUntilMs).toBe(
      tFail5 + WORK_MODE_PIN_LOCKOUT_DURATION_MS,
    );
    expect(lockedRes.remainingAttempts).toBe(0);
    expect(lockedRes.remainingSeconds).toBe(60);
    expect(isWorkModePinLockedOut(lockedRes.state, tFail5)).toBe(true);

    // 30 秒経過時点では依然ロック中・追加失敗でもロック時刻は延長されない
    const tMid = tFail5 + 30_000;
    expect(getWorkModePinLockoutRemainingMs(lockedRes.state, tMid)).toBe(
      30_000,
    );
    expect(getWorkModePinLockoutRemainingSeconds(lockedRes.state, tMid)).toBe(
      30,
    );
    const duringLock = recordWorkModePinFailure(lockedRes.state, tMid);
    expect(duringLock.lockedOut).toBe(true);
    expect(duringLock.state.lockedUntilMs).toBe(lockedRes.state.lockedUntilMs);
    expect(duringLock.remainingSeconds).toBe(30);

    // 59.5 秒経過時点は切り上げで残り 1 秒
    expect(
      getWorkModePinLockoutRemainingSeconds(lockedRes.state, tFail5 + 59_500),
    ).toBe(1);

    // 60 秒経過後はロック解除され、次の失敗は 1 回目から再開
    const tAfter = tFail5 + WORK_MODE_PIN_LOCKOUT_DURATION_MS;
    expect(isWorkModePinLockedOut(lockedRes.state, tAfter)).toBe(false);
    expect(getWorkModePinLockoutRemainingSeconds(lockedRes.state, tAfter)).toBe(
      0,
    );
    const afterLockFail = recordWorkModePinFailure(lockedRes.state, tAfter);
    expect(afterLockFail.lockedOut).toBe(false);
    expect(afterLockFail.state.failedAttempts).toBe(1);
    expect(afterLockFail.remainingAttempts).toBe(4);
  });

  test("リセットおよび異常・破損ロックアウトデータの正規化が安全に機能する", () => {
    const t0 = Date.parse("2026-12-10T03:00:00.000Z");

    // リセット時は失敗回数 0・未ロックに戻る
    const reset = resetWorkModePinLockout(t0);
    expect(reset.failedAttempts).toBe(0);
    expect(reset.lockedUntilMs).toBeNull();
    expect(isWorkModePinLockedOut(reset, t0)).toBe(false);

    // 不正データや期限切れデータは初期化される
    expect(normalizePinLockoutState(null, t0).failedAttempts).toBe(0);
    expect(
      normalizePinLockoutState(
        {
          id: "work-mode-pin-lockout",
          failedAttempts: 5,
          lockedUntilMs: t0 - 1,
          updatedAt: new Date(t0 - 60_000).toISOString(),
        },
        t0,
      ),
    ).toMatchObject({ failedAttempts: 0, lockedUntilMs: null });

    // 上限を超える未来のロック時刻は 60 秒上限へクランプされる
    const clamped = normalizePinLockoutState(
      {
        id: "work-mode-pin-lockout",
        failedAttempts: 5,
        lockedUntilMs: t0 + 999_999_999,
        updatedAt: new Date(t0).toISOString(),
      },
      t0,
    );
    expect(clamped.lockedUntilMs).toBe(t0 + WORK_MODE_PIN_LOCKOUT_DURATION_MS);
  });

  test("decodeBase64Flexible が前後空白付きの標準 Base64・Base64URL を正規化デコードし不正長を拒否する", () => {
    // 0xfb, 0xff, 0xbf -> 標準 Base64 "+/+/" / Base64URL "-_-_"
    const fromStdWithSpaces = decodeBase64Flexible("  +/+/  ");
    const fromUrl = decodeBase64Flexible("-_-_");
    expect(Array.from(fromStdWithSpaces ?? [])).toEqual([0xfb, 0xff, 0xbf]);
    expect(Array.from(fromUrl ?? [])).toEqual([0xfb, 0xff, 0xbf]);

    // 2 バイト (0xfb, 0xff) -> 標準 Base64 "+/8=" / パディング省略 "+/8"
    expect(Array.from(decodeBase64Flexible("  +/8= ") ?? [])).toEqual([
      0xfb, 0xff,
    ]);
    expect(Array.from(decodeBase64Flexible("-_8") ?? [])).toEqual([0xfb, 0xff]);

    // 不正長 (len % 4 === 1) や不正パディングは null
    expect(decodeBase64Flexible("abcde")).toBeNull();
    expect(decodeBase64Flexible("ab=")).toBeNull();
    expect(decodeBase64Flexible("   ")).toBeNull();
  });
});
