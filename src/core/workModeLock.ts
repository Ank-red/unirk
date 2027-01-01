/**
 * 仕事モード解除保護（任意 PIN / 登録済み ank.red パスキー）純粋暗号・検証モジュール
 *
 * 【セキュリティ不変条件】
 *
 * - 仕事モード ON（緊急秘匿）は常に認証なし・ワンストロークで即座に発動させる。
 * - 仕事モード OFF（秘匿解除）のみ、本設定が有効な場合に PIN またはパスキー検証を要求する。
 * - PIN は Web Crypto API の PBKDF2-HMAC-SHA-256（16B ソルト・210,000 反復）でハッシュ保存し、 平文
 *   PIN は一切永続化しない。検証時は定数時間比較を行う。
 */

import {
  base64UrlToBytes,
  bytesToBase64,
  constantTimeEqual,
  derivePbkdf2Bytes,
} from "@ankred/toolkit-dev/crypto";
import type {
  WorkModePinLockoutState,
  WorkModeUnlockProtection,
} from "./types.ts";
import { isSafePlainRecord } from "./validation.ts";

export { bytesToBase64 };

/** 仕事モード解除 PIN の最小・最大文字数 */
const WORK_MODE_PIN_MIN_LENGTH = 4;
const WORK_MODE_PIN_MAX_LENGTH = 32;

/** 仕事モード解除 PIN の連続失敗ロックアウト閾値・クールダウン時間 */
export const WORK_MODE_PIN_MAX_FAILED_ATTEMPTS = 5;
export const WORK_MODE_PIN_LOCKOUT_DURATION_MS = 60_000;
export const WORK_MODE_PIN_LOCKOUT_RECORD_ID = "work-mode-pin-lockout" as const;

/** ランダムソルト長（16 バイト = 128 bit） */
export const WORK_MODE_PIN_SALT_BYTES = 16;

/** PBKDF2 導出鍵長（32 バイト = 256 bit） */
export const WORK_MODE_PIN_DERIVED_BYTES = 32;

/** PBKDF2 反復回数の既定値・許容範囲 */
export const WORK_MODE_PIN_DEFAULT_ITERATIONS = 210_000;
const WORK_MODE_PIN_MIN_ITERATIONS = 210_000;
const WORK_MODE_PIN_MAX_ITERATIONS = 600_000;

/** 未設定時の既定解除保護オブジェクト */
export const DEFAULT_WORK_MODE_UNLOCK: Readonly<WorkModeUnlockProtection> = {
  enabled: false,
  pinEnabled: false,
  passkeyEnabled: false,
};

/** 永続化用の PIN ハッシュレコード */
export interface WorkModePinRecord {
  pinHash: string;
  pinSalt: string;
  pinIterations: number;
}

/** 標準 Base64 または Base64URL 文字列を Uint8Array へ安全にデコードする */
export function decodeBase64Flexible(encoded: string): Uint8Array | null {
  if (typeof encoded !== "string") {
    return null;
  }
  const trimmed = encoded.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
    return null;
  }
  const unpadded = normalized.replace(/=+$/, "");
  if (unpadded.length === 0 || unpadded.length % 4 === 1) {
    return null;
  }
  const paddingLength = normalized.length - unpadded.length;
  if (paddingLength > 0 && normalized.length % 4 !== 0) {
    return null;
  }
  const normalizedBase64Url = unpadded.replace(/\+/g, "-").replace(/\//g, "_");
  try {
    return base64UrlToBytes(normalizedBase64Url);
  } catch {
    return null;
  }
}

/** PBKDF2 反復回数が許容範囲（210,000〜600,000 の整数）内かを判定する */
function isValidWorkModePinIterations(
  iterations: unknown,
): iterations is number {
  return (
    typeof iterations === "number" &&
    Number.isInteger(iterations) &&
    iterations >= WORK_MODE_PIN_MIN_ITERATIONS &&
    iterations <= WORK_MODE_PIN_MAX_ITERATIONS
  );
}

/** PIN 入力文字列の形式を検証する（問題なければ `null`、不備があればエラーメッセージ） */
export function validateWorkModePinFormat(pin: string): string | null {
  if (typeof pin !== "string") {
    return "PIN を入力してください。";
  }
  if (pin.length < WORK_MODE_PIN_MIN_LENGTH) {
    return `PIN は ${WORK_MODE_PIN_MIN_LENGTH} 文字以上で入力してください。`;
  }
  if (pin.length > WORK_MODE_PIN_MAX_LENGTH) {
    return `PIN は ${WORK_MODE_PIN_MAX_LENGTH} 文字以下で入力してください。`;
  }
  if (/^\s+$/.test(pin) || /[\u0000-\u001f\u007f]/.test(pin)) {
    return "PIN に空白のみまたは制御文字は使用できません。";
  }
  return null;
}

async function derivePinHashBytes(
  pin: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  return derivePbkdf2Bytes(pin, salt, {
    iterations,
    lengthBits: 256,
  });
}

/** 新しい PIN から 16 バイトランダムソルトと PBKDF2-HMAC-SHA-256 ハッシュレコードを生成する */
export async function createWorkModePinRecord(
  pin: string,
  iterations: number = WORK_MODE_PIN_DEFAULT_ITERATIONS,
): Promise<WorkModePinRecord> {
  const formatError = validateWorkModePinFormat(pin);
  if (formatError) {
    throw new Error(formatError);
  }
  if (!isValidWorkModePinIterations(iterations)) {
    throw new Error(
      `PBKDF2 反復回数は ${WORK_MODE_PIN_MIN_ITERATIONS.toLocaleString()}〜${WORK_MODE_PIN_MAX_ITERATIONS.toLocaleString()} の整数である必要があります。`,
    );
  }

  const salt = new Uint8Array(WORK_MODE_PIN_SALT_BYTES);
  globalThis.crypto.getRandomValues(salt);
  const hashBytes = await derivePinHashBytes(pin, salt, iterations);

  return {
    pinHash: bytesToBase64(hashBytes),
    pinSalt: bytesToBase64(salt),
    pinIterations: iterations,
  };
}

/** 入力された PIN を保存済みハッシュレコードと定数時間比較で検証する */
export async function verifyWorkModePin(
  pin: string,
  config?: Partial<WorkModeUnlockProtection> | null,
): Promise<boolean> {
  if (!config || typeof pin !== "string" || pin.length === 0) {
    return false;
  }
  if (
    typeof config.pinHash !== "string" ||
    typeof config.pinSalt !== "string" ||
    !isValidWorkModePinIterations(config.pinIterations)
  ) {
    return false;
  }

  const expectedHash = decodeBase64Flexible(config.pinHash);
  const salt = decodeBase64Flexible(config.pinSalt);
  if (
    !expectedHash ||
    !salt ||
    expectedHash.byteLength !== WORK_MODE_PIN_DERIVED_BYTES ||
    salt.byteLength !== WORK_MODE_PIN_SALT_BYTES
  ) {
    return false;
  }

  try {
    const candidateHash = await derivePinHashBytes(
      pin,
      salt,
      config.pinIterations,
    );
    return constantTimeEqual(candidateHash, expectedHash);
  } catch {
    return false;
  }
}

/** 有効な PIN ハッシュレコードが設定済みか判定する */
export function hasConfiguredWorkModePin(
  config?: WorkModeUnlockProtection | null,
): boolean {
  if (!config || !config.pinEnabled) {
    return false;
  }
  if (
    typeof config.pinHash !== "string" ||
    typeof config.pinSalt !== "string" ||
    !isValidWorkModePinIterations(config.pinIterations)
  ) {
    return false;
  }
  const hash = decodeBase64Flexible(config.pinHash);
  const salt = decodeBase64Flexible(config.pinSalt);
  return (
    hash !== null &&
    salt !== null &&
    hash.byteLength === WORK_MODE_PIN_DERIVED_BYTES &&
    salt.byteLength === WORK_MODE_PIN_SALT_BYTES
  );
}

/** 有効なパスキー解除設定が構成済みか判定する */
export function hasConfiguredWorkModePasskey(
  config?: WorkModeUnlockProtection | null,
): boolean {
  if (!config || !config.passkeyEnabled) {
    return false;
  }
  if (
    typeof config.passkeyCredentialId !== "string" ||
    config.passkeyCredentialId.trim().length === 0
  ) {
    return false;
  }
  const credBytes = decodeBase64Flexible(config.passkeyCredentialId);
  return credBytes !== null && credBytes.byteLength > 0;
}

/** 現在、仕事モード解除（OFF）時に認証確認が必要かを判定する */
export function isWorkModeUnlockProtected(
  config?: WorkModeUnlockProtection | null,
): boolean {
  if (!config || !config.enabled) {
    return false;
  }
  return (
    hasConfiguredWorkModePin(config) || hasConfiguredWorkModePasskey(config)
  );
}

function validateUnlockPinFields(
  raw: Record<string, unknown>,
  pinEnabled: boolean,
): { pinHash?: string; pinSalt?: string; pinIterations?: number } | string {
  let pinHash: string | undefined;
  let pinSalt: string | undefined;
  let pinIterations: number | undefined;

  const rawPinHash = raw["pinHash"];
  const rawPinSalt = raw["pinSalt"];
  const rawPinIterations = raw["pinIterations"];

  if (
    rawPinHash !== undefined ||
    rawPinSalt !== undefined ||
    rawPinIterations !== undefined
  ) {
    if (
      typeof rawPinHash !== "string" ||
      typeof rawPinSalt !== "string" ||
      !isValidWorkModePinIterations(rawPinIterations)
    ) {
      return "settings.workModeUnlock の PIN ハッシュ設定が不正です。";
    }
    const hashBytes = decodeBase64Flexible(rawPinHash);
    const saltBytes = decodeBase64Flexible(rawPinSalt);
    if (
      !hashBytes ||
      hashBytes.byteLength !== WORK_MODE_PIN_DERIVED_BYTES ||
      !saltBytes ||
      saltBytes.byteLength !== WORK_MODE_PIN_SALT_BYTES
    ) {
      return "settings.workModeUnlock の PIN ハッシュ長またはソルト長が不正です。";
    }
    pinHash = rawPinHash.trim();
    pinSalt = rawPinSalt.trim();
    pinIterations = rawPinIterations;
  }

  if (pinEnabled && (!pinHash || !pinSalt || !pinIterations)) {
    return "settings.workModeUnlock.pinEnabled が有効ですが PIN ハッシュが不足しています。";
  }

  return { pinHash, pinSalt, pinIterations };
}

function validateUnlockPasskeyFields(
  raw: Record<string, unknown>,
  passkeyEnabled: boolean,
): { passkeyCredentialId?: string; passkeyRpId?: string } | string {
  let passkeyCredentialId: string | undefined;
  let passkeyRpId: string | undefined;

  const rawCredId = raw["passkeyCredentialId"];
  if (rawCredId !== undefined) {
    if (typeof rawCredId !== "string" || !rawCredId.trim()) {
      return "settings.workModeUnlock.passkeyCredentialId が不正です。";
    }
    const credBytes = decodeBase64Flexible(rawCredId);
    if (!credBytes || credBytes.byteLength === 0) {
      return "settings.workModeUnlock.passkeyCredentialId の Base64 形式が不正です。";
    }
    passkeyCredentialId = rawCredId.trim();
  }

  const rawRpId = raw["passkeyRpId"];
  if (rawRpId !== undefined) {
    if (typeof rawRpId !== "string" || !rawRpId.trim()) {
      return "settings.workModeUnlock.passkeyRpId が不正です。";
    }
    passkeyRpId = rawRpId.trim();
  }

  if (passkeyEnabled && !passkeyCredentialId) {
    return "settings.workModeUnlock.passkeyEnabled が有効ですが passkeyCredentialId が不足しています。";
  }

  return { passkeyCredentialId, passkeyRpId };
}

/**
 * バックアップや外部入力の `workModeUnlock` フィールドを厳格検証・正規化する
 *
 * 問題があればエラーメッセージを文字列で返す。
 */
export function validateWorkModeUnlockConfig(
  raw: unknown,
): WorkModeUnlockProtection | string {
  if (!isSafePlainRecord(raw)) {
    return "settings.workModeUnlock がオブジェクトではありません。";
  }
  const enabled = raw["enabled"];
  const pinEnabled = raw["pinEnabled"];
  const passkeyEnabled = raw["passkeyEnabled"];
  if (
    typeof enabled !== "boolean" ||
    typeof pinEnabled !== "boolean" ||
    typeof passkeyEnabled !== "boolean"
  ) {
    return "settings.workModeUnlock のフラグが不正です。";
  }

  const pinFields = validateUnlockPinFields(raw, pinEnabled);
  if (typeof pinFields === "string") {
    return pinFields;
  }

  const passkeyFields = validateUnlockPasskeyFields(raw, passkeyEnabled);
  if (typeof passkeyFields === "string") {
    return passkeyFields;
  }

  return {
    enabled,
    pinEnabled,
    ...(pinFields.pinHash ? { pinHash: pinFields.pinHash } : {}),
    ...(pinFields.pinSalt ? { pinSalt: pinFields.pinSalt } : {}),
    ...(pinFields.pinIterations !== undefined
      ? { pinIterations: pinFields.pinIterations }
      : {}),
    passkeyEnabled,
    ...(passkeyFields.passkeyCredentialId
      ? { passkeyCredentialId: passkeyFields.passkeyCredentialId }
      : {}),
    ...(passkeyFields.passkeyRpId
      ? { passkeyRpId: passkeyFields.passkeyRpId }
      : {}),
  };
}

/** 失敗記録結果 */
export interface WorkModePinFailureResult {
  state: WorkModePinLockoutState;
  lockedOut: boolean;
  remainingAttempts: number;
  remainingSeconds: number;
}

/** 初期（未ロック・失敗回数 0）の PIN ロックアウト状態を生成する */
export function createInitialPinLockoutState(
  nowMs: number = Date.now(),
): WorkModePinLockoutState {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  return {
    id: WORK_MODE_PIN_LOCKOUT_RECORD_ID,
    failedAttempts: 0,
    lockedUntilMs: null,
    updatedAt: new Date(safeNow).toISOString(),
  };
}

/**
 * IndexedDB 等から読み込んだ PIN ロックアウト状態を安全に正規化する
 *
 * ロックアウト期限切れ・不正データの場合は安全にリセット済み状態へ戻し、 端末時計の巻き戻り等でロック期間が上限を超える場合は上限へクランプする。
 */
export function normalizePinLockoutState(
  raw: unknown,
  nowMs: number = Date.now(),
): WorkModePinLockoutState {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (!isSafePlainRecord(raw)) {
    return createInitialPinLockoutState(safeNow);
  }

  const failedAttemptsField = raw["failedAttempts"];
  const rawAttempts =
    typeof failedAttemptsField === "number" &&
    Number.isInteger(failedAttemptsField) &&
    failedAttemptsField >= 0
      ? Math.min(failedAttemptsField, WORK_MODE_PIN_MAX_FAILED_ATTEMPTS)
      : 0;

  const lockedUntilField = raw["lockedUntilMs"];
  const rawLockedUntil =
    typeof lockedUntilField === "number" && Number.isFinite(lockedUntilField)
      ? lockedUntilField
      : null;

  const updatedAtField = raw["updatedAt"];
  const updatedAt =
    typeof updatedAtField === "string" && updatedAtField.trim().length > 0
      ? updatedAtField
      : new Date(safeNow).toISOString();

  if (rawLockedUntil !== null) {
    if (rawLockedUntil <= safeNow) {
      return createInitialPinLockoutState(safeNow);
    }
    const clampedLockedUntil = Math.min(
      rawLockedUntil,
      safeNow + WORK_MODE_PIN_LOCKOUT_DURATION_MS,
    );
    return {
      id: WORK_MODE_PIN_LOCKOUT_RECORD_ID,
      failedAttempts: WORK_MODE_PIN_MAX_FAILED_ATTEMPTS,
      lockedUntilMs: clampedLockedUntil,
      updatedAt,
    };
  }

  return {
    id: WORK_MODE_PIN_LOCKOUT_RECORD_ID,
    failedAttempts: rawAttempts,
    lockedUntilMs: null,
    updatedAt,
  };
}

/** PIN ロックアウトの残り時間（ミリ秒）を返す（未ロックまたは期限切れ時は 0） */
export function getWorkModePinLockoutRemainingMs(
  state?: WorkModePinLockoutState | null,
  nowMs: number = Date.now(),
): number {
  if (
    !state ||
    typeof state.lockedUntilMs !== "number" ||
    !Number.isFinite(state.lockedUntilMs)
  ) {
    return 0;
  }
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  return Math.max(0, state.lockedUntilMs - safeNow);
}

/** 現在 PIN 検証がロックアウト中かを判定する */
export function isWorkModePinLockedOut(
  state?: WorkModePinLockoutState | null,
  nowMs: number = Date.now(),
): boolean {
  return getWorkModePinLockoutRemainingMs(state, nowMs) > 0;
}

/** PIN ロックアウトの残り時間（秒・切り上げ）を返す（未ロック時は 0） */
export function getWorkModePinLockoutRemainingSeconds(
  state?: WorkModePinLockoutState | null,
  nowMs: number = Date.now(),
): number {
  const remainingMs = getWorkModePinLockoutRemainingMs(state, nowMs);
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

/** PIN 検証失敗を 1 回記録し、5 回連続失敗で 60 秒間のロックアウト状態へ遷移させる */
export function recordWorkModePinFailure(
  current?: WorkModePinLockoutState | null,
  nowMs: number = Date.now(),
): WorkModePinFailureResult {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const normalized = normalizePinLockoutState(current, safeNow);

  if (isWorkModePinLockedOut(normalized, safeNow)) {
    return {
      state: normalized,
      lockedOut: true,
      remainingAttempts: 0,
      remainingSeconds: getWorkModePinLockoutRemainingSeconds(
        normalized,
        safeNow,
      ),
    };
  }

  const nextAttempts = Math.min(
    normalized.failedAttempts + 1,
    WORK_MODE_PIN_MAX_FAILED_ATTEMPTS,
  );
  const nowIso = new Date(safeNow).toISOString();

  if (nextAttempts >= WORK_MODE_PIN_MAX_FAILED_ATTEMPTS) {
    const lockedState: WorkModePinLockoutState = {
      id: WORK_MODE_PIN_LOCKOUT_RECORD_ID,
      failedAttempts: WORK_MODE_PIN_MAX_FAILED_ATTEMPTS,
      lockedUntilMs: safeNow + WORK_MODE_PIN_LOCKOUT_DURATION_MS,
      updatedAt: nowIso,
    };
    return {
      state: lockedState,
      lockedOut: true,
      remainingAttempts: 0,
      remainingSeconds: getWorkModePinLockoutRemainingSeconds(
        lockedState,
        safeNow,
      ),
    };
  }

  const nextState: WorkModePinLockoutState = {
    id: WORK_MODE_PIN_LOCKOUT_RECORD_ID,
    failedAttempts: nextAttempts,
    lockedUntilMs: null,
    updatedAt: nowIso,
  };
  return {
    state: nextState,
    lockedOut: false,
    remainingAttempts: WORK_MODE_PIN_MAX_FAILED_ATTEMPTS - nextAttempts,
    remainingSeconds: 0,
  };
}

/** PIN 認証成功・PIN 変更・初期化時にロックアウト状態をリセットする */
export function resetWorkModePinLockout(
  nowMs: number = Date.now(),
): WorkModePinLockoutState {
  return createInitialPinLockoutState(nowMs);
}
