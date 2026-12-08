/**
 * 仕事モード解除保護（任意 PIN / 登録済み ank.red パスキー）純粋暗号・検証モジュール
 *
 * 【セキュリティ不変条件】
 * - 仕事モード ON（緊急秘匿）は常に認証なし・ワンストロークで即座に発動させる。
 * - 仕事モード OFF（秘匿解除）のみ、本設定が有効な場合に PIN またはパスキー検証を要求する。
 * - PIN は Web Crypto API の PBKDF2-HMAC-SHA-256（16B ソルト・210,000 反復）でハッシュ保存し、
 *   平文 PIN は一切永続化しない。検証時は定数時間比較を行う。
 */

import type { WorkModeUnlockProtection } from "./types.ts";
import { isSafePlainRecord } from "./validation.ts";

/** 仕事モード解除 PIN の最小・最大文字数 */
export const WORK_MODE_PIN_MIN_LENGTH = 4;
export const WORK_MODE_PIN_MAX_LENGTH = 32;

/** ランダムソルト長（16 バイト = 128 bit） */
export const WORK_MODE_PIN_SALT_BYTES = 16;

/** PBKDF2 導出鍵長（32 バイト = 256 bit） */
export const WORK_MODE_PIN_DERIVED_BYTES = 32;

/** PBKDF2 反復回数の既定値・許容範囲 */
export const WORK_MODE_PIN_DEFAULT_ITERATIONS = 210_000;
export const WORK_MODE_PIN_MIN_ITERATIONS = 210_000;
export const WORK_MODE_PIN_MAX_ITERATIONS = 600_000;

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

/** Uint8Array を標準 Base64 文字列へ変換する */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/** 標準 Base64 または Base64URL 文字列を Uint8Array へ安全にデコードする */
export function decodeBase64Flexible(encoded: string): Uint8Array | null {
  if (typeof encoded !== "string" || encoded.trim().length === 0) {
    return null;
  }
  const normalized = encoded.trim().replace(/-/g, "+").replace(/_/g, "/");
  const paddingNeeded = (4 - (normalized.length % 4)) % 4;
  const padded = `${normalized}${"=".repeat(paddingNeeded)}`;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(padded)) {
    return null;
  }
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * 2 つのバイト列を定数時間で比較する
 */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const byteA = i < a.length ? a[i] : 0;
    const byteB = i < b.length ? b[i] : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

/**
 * PBKDF2 反復回数が許容範囲（210,000〜600,000 の整数）内かを判定する
 */
export function isValidWorkModePinIterations(
  iterations: unknown,
): iterations is number {
  return (
    typeof iterations === "number" &&
    Number.isInteger(iterations) &&
    iterations >= WORK_MODE_PIN_MIN_ITERATIONS &&
    iterations <= WORK_MODE_PIN_MAX_ITERATIONS
  );
}

/**
 * PIN 入力文字列の形式を検証する（問題なければ `null`、不備があればエラーメッセージ）
 */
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

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.subtle) {
    throw new Error("Web Crypto API (SubtleCrypto) が利用できない環境です。");
  }
  return globalThis.crypto.subtle;
}

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(bytes.byteLength);
  const view = new Uint8Array(buf);
  view.set(bytes);
  return view;
}

async function derivePinHashBytes(
  pin: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const subtle = getSubtleCrypto();
  const keyMaterial = await subtle.importKey(
    "raw",
    toArrayBufferView(new TextEncoder().encode(pin)),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBufferView(salt),
      iterations,
    },
    keyMaterial,
    WORK_MODE_PIN_DERIVED_BYTES * 8,
  );
  return new Uint8Array(derivedBits);
}

/**
 * 新しい PIN から 16 バイトランダムソルトと PBKDF2-HMAC-SHA-256 ハッシュレコードを生成する
 */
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

/**
 * 入力された PIN を保存済みハッシュレコードと定数時間比較で検証する
 */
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

/**
 * 有効な PIN ハッシュレコードが設定済みか判定する
 */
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

/**
 * 有効なパスキー解除設定が構成済みか判定する
 */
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

/**
 * 現在、仕事モード解除（OFF）時に認証確認が必要かを判定する
 */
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
  if (
    typeof raw.enabled !== "boolean" ||
    typeof raw.pinEnabled !== "boolean" ||
    typeof raw.passkeyEnabled !== "boolean"
  ) {
    return "settings.workModeUnlock のフラグが不正です。";
  }

  let pinHash: string | undefined;
  let pinSalt: string | undefined;
  let pinIterations: number | undefined;

  if (
    raw.pinHash !== undefined ||
    raw.pinSalt !== undefined ||
    raw.pinIterations !== undefined
  ) {
    if (
      typeof raw.pinHash !== "string" ||
      typeof raw.pinSalt !== "string" ||
      !isValidWorkModePinIterations(raw.pinIterations)
    ) {
      return "settings.workModeUnlock の PIN ハッシュ設定が不正です。";
    }
    const hashBytes = decodeBase64Flexible(raw.pinHash);
    const saltBytes = decodeBase64Flexible(raw.pinSalt);
    if (
      !hashBytes ||
      hashBytes.byteLength !== WORK_MODE_PIN_DERIVED_BYTES ||
      !saltBytes ||
      saltBytes.byteLength !== WORK_MODE_PIN_SALT_BYTES
    ) {
      return "settings.workModeUnlock の PIN ハッシュ長またはソルト長が不正です。";
    }
    pinHash = raw.pinHash.trim();
    pinSalt = raw.pinSalt.trim();
    pinIterations = raw.pinIterations;
  }

  if (raw.pinEnabled && (!pinHash || !pinSalt || !pinIterations)) {
    return "settings.workModeUnlock.pinEnabled が有効ですが PIN ハッシュが不足しています。";
  }

  let passkeyCredentialId: string | undefined;
  let passkeyRpId: string | undefined;

  if (raw.passkeyCredentialId !== undefined) {
    if (
      typeof raw.passkeyCredentialId !== "string" ||
      !raw.passkeyCredentialId.trim()
    ) {
      return "settings.workModeUnlock.passkeyCredentialId が不正です。";
    }
    const credBytes = decodeBase64Flexible(raw.passkeyCredentialId);
    if (!credBytes || credBytes.byteLength === 0) {
      return "settings.workModeUnlock.passkeyCredentialId の Base64 形式が不正です。";
    }
    passkeyCredentialId = raw.passkeyCredentialId.trim();
  }

  if (raw.passkeyRpId !== undefined) {
    if (typeof raw.passkeyRpId !== "string" || !raw.passkeyRpId.trim()) {
      return "settings.workModeUnlock.passkeyRpId が不正です。";
    }
    passkeyRpId = raw.passkeyRpId.trim();
  }

  if (raw.passkeyEnabled && !passkeyCredentialId) {
    return "settings.workModeUnlock.passkeyEnabled が有効ですが passkeyCredentialId が不足しています。";
  }

  return {
    enabled: raw.enabled,
    pinEnabled: raw.pinEnabled,
    ...(pinHash ? { pinHash } : {}),
    ...(pinSalt ? { pinSalt } : {}),
    ...(pinIterations !== undefined ? { pinIterations } : {}),
    passkeyEnabled: raw.passkeyEnabled,
    ...(passkeyCredentialId ? { passkeyCredentialId } : {}),
    ...(passkeyRpId ? { passkeyRpId } : {}),
  };
}
