/** 仕事モード解除保護用の単体 WebAuthn パスキー登録・認証ヘルパー */

import { isSafePlainRecord } from "./validation.ts";
import { bytesToBase64, decodeBase64Flexible } from "./workModeLock.ts";

/** ANKRED エコシステム共通パスキーの既定 RP ID */
export const ANKRED_PASSKEY_DEFAULT_RP_ID = "ank.red" as const;

/** 登録済みパスキー公開メタ情報（秘密鍵非含有）を保存する localStorage キー */
export const UNIRK_PASSKEY_META_STORAGE_KEY = "unirk:ankred-passkey-meta:v1";

/** ブラウザへ保持するパスキー公開メタ情報（秘密鍵は一切含まない） */
export interface AnkredPasskeyMeta {
  credentialId: string;
  rpId: string;
  registeredAt: string;
}

/** ストレージ読書き最小インターフェース */
export interface PasskeyStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** WebAuthn 認証要求の最小インターフェース（テスト差し替え可能） */
export interface WebAuthnGetApi {
  get(options?: CredentialRequestOptions): Promise<Credential | null>;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  if (typeof globalThis.crypto === "undefined") {
    throw new Error(
      "Web Crypto API (getRandomValues) が利用できない環境です。",
    );
  }
  const buf = new ArrayBuffer(length);
  const view = new Uint8Array(buf);
  globalThis.crypto.getRandomValues(view);
  return view;
}

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(bytes.byteLength);
  const view = new Uint8Array(buf);
  view.set(bytes);
  return view;
}

/**
 * 現在の実行ホスト名に応じて WebAuthn RP ID を解決する
 *
 * `ank.red` および `*.ank.red` では既定の `"ank.red"` を使用し、
 * `localhost` 等の開発・プレビュー環境では現在ホスト名を返す。
 */
export function resolvePasskeyRpId(hostname?: string): string {
  const rawHost =
    hostname ?? (typeof window !== "undefined" ? window.location.hostname : "");
  const normalized = rawHost.trim().toLowerCase();
  if (!normalized) {
    return ANKRED_PASSKEY_DEFAULT_RP_ID;
  }
  if (
    normalized === ANKRED_PASSKEY_DEFAULT_RP_ID ||
    normalized.endsWith(`.${ANKRED_PASSKEY_DEFAULT_RP_ID}`)
  ) {
    return ANKRED_PASSKEY_DEFAULT_RP_ID;
  }
  return normalized;
}

/** 実行環境が WebAuthn API（PublicKeyCredential）をサポートしているか判定する */
export function isWebAuthnAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials !== "undefined" &&
    typeof navigator.credentials.create === "function" &&
    typeof navigator.credentials.get === "function"
  );
}

/**
 * 仕事モード解除保護用の `ank.red` 共通パスキーをブラウザで新規登録する
 */
export async function registerAnkredPasskey(
  options: {
    rpId?: string;
    userLabel?: string;
  } = {},
): Promise<AnkredPasskeyMeta> {
  if (!isWebAuthnAvailable()) {
    throw new Error("このブラウザは WebAuthn パスキーに対応していません。");
  }

  const rpId = options.rpId ?? resolvePasskeyRpId();
  const userLabel = options.userLabel?.trim() || "ANKRED User";

  const creationOptions: CredentialCreationOptions = {
    publicKey: {
      challenge: randomBytes(32),
      rp: {
        id: rpId,
        name: "ANKRED",
      },
      user: {
        id: randomBytes(16),
        name: userLabel,
        displayName: userLabel,
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "required",
      },
      timeout: 60_000,
      attestation: "none",
    },
  };

  const credential = (await navigator.credentials.create(
    creationOptions,
  )) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("パスキー登録がキャンセルされました。");
  }

  const meta: AnkredPasskeyMeta = {
    credentialId: bytesToBase64(new Uint8Array(credential.rawId)),
    rpId,
    registeredAt: new Date().toISOString(),
  };
  savePasskeyMeta(meta);
  return meta;
}

/**
 * 登録済みパスキーでユーザー本人確認（仕事モード解除保護用）を実行する
 */
export async function verifyAnkredPasskeyAssertion(
  credentialId: string,
  rpId: string = resolvePasskeyRpId(),
  options: { credentialsApi?: WebAuthnGetApi } = {},
): Promise<boolean> {
  const credentialsApi =
    options.credentialsApi ??
    (isWebAuthnAvailable() ? navigator.credentials : null);
  if (!credentialsApi) {
    throw new Error("このブラウザは WebAuthn パスキーに対応していません。");
  }

  const credIdBytes = decodeBase64Flexible(credentialId);
  if (!credIdBytes || credIdBytes.byteLength === 0) {
    throw new Error("登録済みパスキー ID が不正です。");
  }

  const assertion = (await credentialsApi.get({
    publicKey: {
      challenge: randomBytes(32),
      rpId,
      allowCredentials: [
        {
          type: "public-key",
          id: toArrayBufferView(credIdBytes),
        },
      ],
      userVerification: "required",
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  return assertion !== null;
}

function getDefaultStorage(): PasskeyStorageLike | null {
  try {
    return typeof globalThis.localStorage !== "undefined"
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

/** 登録済みパスキー公開メタ情報を localStorage から読み込む */
export function loadSavedPasskeyMeta(
  storage?: PasskeyStorageLike | null,
): AnkredPasskeyMeta | null {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return null;
  }
  try {
    const raw = target.getItem(UNIRK_PASSKEY_META_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isSafePlainRecord(parsed)) {
      return null;
    }
    if (
      typeof parsed.credentialId !== "string" ||
      !parsed.credentialId.trim() ||
      typeof parsed.rpId !== "string" ||
      !parsed.rpId.trim()
    ) {
      return null;
    }
    return {
      credentialId: parsed.credentialId.trim(),
      rpId: parsed.rpId.trim(),
      registeredAt:
        typeof parsed.registeredAt === "string"
          ? parsed.registeredAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** 登録済みパスキー公開メタ情報を localStorage へ保存する */
export function savePasskeyMeta(
  meta: AnkredPasskeyMeta,
  storage?: PasskeyStorageLike | null,
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return;
  }
  try {
    target.setItem(UNIRK_PASSKEY_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // 無視
  }
}

/** 保存済みパスキー公開メタ情報を削除する */
export function clearSavedPasskeyMeta(
  storage?: PasskeyStorageLike | null,
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return;
  }
  try {
    target.removeItem(UNIRK_PASSKEY_META_STORAGE_KEY);
  } catch {
    // 無視
  }
}
