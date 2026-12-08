/**
 * ANKRED Passkey & E2EE Summary Bridge（受信側：UNIRK）
 *
 * Web Crypto API のみ（外部暗号依存ゼロ）を用いて、MoneyKeeper（Stage 4-1）が生成した
 * ゼロ知識 AES-256-GCM 暗号化サマリー封筒（`.mk-summary.json`）を厳格検証・復号する。
 *
 * 【プライバシー・ゼロ知識不変条件】
 * - 永続化（localStorage）するのは暗号化済み封筒 JSON のみとし、復号済み平文サマリーは
 *   メモリ内のみに保持して絶対に永続化しない。
 * - 生 DEK および WebAuthn PRF シークレットは復号処理完了後の `finally` ブロックで
 *   必ずゼロクリア（`.fill(0)`）する。
 */

import {
  containsPrototypePollutionKey,
  isSafePlainRecord,
  isValidCalendarDateIso,
} from "./validation.ts";
import { bytesToBase64, decodeBase64Flexible } from "./workModeLock.ts";

/** E2EE サマリー封筒のスキーマ識別子（MoneyKeeper 送信側と完全一致） */
export const ANKRED_E2EE_SUMMARY_SCHEMA = "ankred-e2ee-summary-v1" as const;

/** MoneyKeeper サマリーペイロードのスキーマ識別子（送信側と完全一致） */
export const MONEY_KEEPER_SUMMARY_PAYLOAD_SCHEMA =
  "money-keeper-summary-payload-v1" as const;

/** ANKRED エコシステム共通パスキーの既定 RP ID */
export const ANKRED_PASSKEY_DEFAULT_RP_ID = "ank.red" as const;

/** ペイロード AES-GCM 暗号化時の追加認証データ（AAD） */
export const ANKRED_SUMMARY_PAYLOAD_AAD =
  "ankred-e2ee-summary-v1:money-keeper" as const;

/** WebAuthn PRF 出力から KEK を導出する際の HKDF info */
export const ANKRED_DEK_WRAP_HKDF_INFO = "ankred-dek-wrap-v1" as const;

/** WebAuthn PRF 経路の DEK ラップ用 AAD */
export const ANKRED_DEK_WRAP_PRF_AAD =
  "ankred-dek-wrap-v1:webauthn-prf" as const;

/** PBKDF2 経路の DEK ラップ用 AAD */
export const ANKRED_DEK_WRAP_PBKDF2_AAD =
  "ankred-dek-wrap-v1:pbkdf2-sha256" as const;

/** PBKDF2 ラップ反復回数の下限・上限 */
export const ANKRED_PBKDF2_MIN_ITERATIONS = 210_000;
export const ANKRED_PBKDF2_MAX_ITERATIONS = 600_000;

/** DEK / IV / Salt のバイト長定数 */
export const ANKRED_DEK_BYTES = 32;
export const ANKRED_GCM_IV_BYTES = 12;
export const ANKRED_GCM_TAG_BYTES = 16;
export const ANKRED_PBKDF2_SALT_BYTES = 16;
export const ANKRED_PRF_SALT_MIN_BYTES = 16;
export const ANKRED_PRF_SALT_MAX_BYTES = 64;
export const ANKRED_PRF_SECRET_BYTES = 32;

/** 受信側 DoS 防御用の封筒サイズ・配列上限 */
export const ANKRED_MAX_ENVELOPE_BYTES = 512 * 1024;
export const ANKRED_MAX_KEY_WRAPS = 16;
export const ANKRED_MAX_SUMMARY_BUDGETS = 64;
export const ANKRED_MAX_SUMMARY_RECURRING_ITEMS = 100;
const MAX_ABS_SUMMARY_YEN = 1_000_000_000_000_000;

/** 暗号化済み封筒 JSON のみを保存する localStorage キー（平文は絶対保存禁止） */
export const MK_SUMMARY_ENVELOPE_STORAGE_KEY = "unirk:mk-summary-envelope:v1";

/** 登録済みパスキー公開メタ情報（秘密鍵非含有）を保存する localStorage キー */
export const UNIRK_PASSKEY_META_STORAGE_KEY = "unirk:ankred-passkey-meta:v1";

/** WebAuthn PRF 拡張による DEK ラップエントリ */
export interface AnkredKeyWrapWebAuthnPrfV1 {
  kind: "webauthn-prf";
  rpId: string;
  credentialId: string;
  prfSalt: string;
  wrapIv: string;
  wrappedDek: string;
}

/** リカバリパスフレーズ（PBKDF2-HMAC-SHA-256）による DEK ラップエントリ */
export interface AnkredKeyWrapPbkdf2V1 {
  kind: "pbkdf2-sha256";
  kdfSalt: string;
  iterations: number;
  wrapIv: string;
  wrappedDek: string;
}

/** 封筒に含まれる鍵ラップエントリユニオン型 */
export type AnkredKeyWrapV1 =
  AnkredKeyWrapWebAuthnPrfV1 | AnkredKeyWrapPbkdf2V1;

/** ゼロ知識 E2EE サマリー封筒（`.mk-summary.json`） */
export interface AnkredEncryptedSummaryEnvelopeV1 {
  schema: typeof ANKRED_E2EE_SUMMARY_SCHEMA;
  producer: "money-keeper";
  exportedAt: string;
  keyWraps: AnkredKeyWrapV1[];
  payloadIv: string;
  ciphertext: string;
}

/** サマリーペイロード内の主要予算残高項目 */
export interface MoneyKeeperSummaryBudgetV1 {
  id: string;
  label: string;
  limitYen: number;
  spentYen: number;
  remainingYen: number;
}

/** サマリーペイロード内の定期支出・固定費項目（生加盟店名・メモ非含有） */
export interface MoneyKeeperSummaryRecurringItemV1 {
  label: string;
  estimatedYen: number;
  nextDate?: string;
  cycle: "monthly" | "yearly";
}

/** MoneyKeeper 最小財務サマリーペイロード（v1） */
export interface MoneyKeeperSummaryPayloadV1 {
  schema: typeof MONEY_KEEPER_SUMMARY_PAYLOAD_SCHEMA;
  generatedAt: string;
  yearMonth: string;
  totalAssetsYen: number;
  activeAccountCount: number;
  monthlyIncomeYen: number;
  monthlyExpenseYen: number;
  monthlyNetYen: number;
  budgets: MoneyKeeperSummaryBudgetV1[];
  recurringItems: MoneyKeeperSummaryRecurringItemV1[];
}

/** ブラウザへ保持するパスキー公開メタ情報（秘密鍵は一切含まない） */
export interface AnkredPasskeyMeta {
  credentialId: string;
  rpId: string;
  prfSupported: boolean;
  registeredAt: string;
}

/** ストレージ読書き最小インターフェース */
export interface SummaryStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** WebAuthn 認証要求の最小インターフェース（テスト差し替え可能） */
export interface WebAuthnGetApi {
  get(options?: CredentialRequestOptions): Promise<Credential | null>;
}

/** WebAuthn PRF 復号オプション */
export interface WebAuthnPrfDecryptOptions {
  credentialId?: string;
  rpIdOverride?: string;
  credentialsApi?: WebAuthnGetApi;
}

interface PrfExtensionInputs {
  prf?: {
    eval?: {
      first: BufferSource;
      second?: BufferSource;
    };
  };
}

interface PrfExtensionOutputs {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
      second?: ArrayBuffer;
    };
  };
}

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();
const YEAR_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** PBKDF2 反復回数が許容範囲（210,000〜600,000 の整数）内かを判定する */
export function isValidSummaryPbkdf2Iterations(
  iterations: unknown,
): iterations is number {
  return (
    typeof iterations === "number" &&
    Number.isInteger(iterations) &&
    iterations >= ANKRED_PBKDF2_MIN_ITERATIONS &&
    iterations <= ANKRED_PBKDF2_MAX_ITERATIONS
  );
}

function getCryptoSubtle(): SubtleCrypto {
  if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.subtle) {
    throw new Error("Web Crypto API (SubtleCrypto) が利用できない環境です。");
  }
  return globalThis.crypto.subtle;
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

function utf8Bytes(text: string): Uint8Array<ArrayBuffer> {
  return toArrayBufferView(TEXT_ENCODER.encode(text));
}

function isFiniteSummaryAmount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= MAX_ABS_SUMMARY_YEN
  );
}

/**
 * 封筒 JSON 文字列（またはオブジェクト）の構文・スキーマ・暗号パラメータ長・
 * PBKDF2 反復回数・プロトタイプ汚染キーを厳格検証して返す
 */
export function parseEncryptedSummaryEnvelope(
  jsonTextOrObject: string | unknown,
): AnkredEncryptedSummaryEnvelopeV1 {
  let raw: unknown;
  if (typeof jsonTextOrObject === "string") {
    const byteLength = TEXT_ENCODER.encode(jsonTextOrObject).byteLength;
    if (byteLength > ANKRED_MAX_ENVELOPE_BYTES) {
      throw new Error("暗号化サマリー封筒のサイズが上限を超えています。");
    }
    try {
      raw = JSON.parse(jsonTextOrObject);
    } catch {
      throw new Error("暗号化サマリー封筒の JSON 構文が不正です。");
    }
  } else {
    raw = jsonTextOrObject;
  }

  if (containsPrototypePollutionKey(raw)) {
    throw new Error(
      "暗号化サマリー封筒に許可されていないキーが含まれています。",
    );
  }
  if (!isSafePlainRecord(raw)) {
    throw new Error("暗号化サマリー封筒の形式が不正です。");
  }
  if (raw.schema !== ANKRED_E2EE_SUMMARY_SCHEMA) {
    throw new Error("未対応のサマリー封筒スキーマです。");
  }
  if (raw.producer !== "money-keeper") {
    throw new Error("未対応のサマリー送信元（producer）です。");
  }
  if (
    typeof raw.exportedAt !== "string" ||
    raw.exportedAt.trim().length === 0
  ) {
    throw new Error("exportedAt が不正です。");
  }
  if (typeof raw.payloadIv !== "string" || typeof raw.ciphertext !== "string") {
    throw new Error("payloadIv または ciphertext が欠落しています。");
  }

  const payloadIvBytes = decodeBase64Flexible(raw.payloadIv);
  const cipherBytes = decodeBase64Flexible(raw.ciphertext);
  if (!payloadIvBytes || payloadIvBytes.byteLength !== ANKRED_GCM_IV_BYTES) {
    throw new Error("payloadIv の長さが不正です（12 バイトが必要です）。");
  }
  if (!cipherBytes || cipherBytes.byteLength < ANKRED_GCM_TAG_BYTES) {
    throw new Error("ciphertext が不正です。");
  }

  if (
    !Array.isArray(raw.keyWraps) ||
    raw.keyWraps.length === 0 ||
    raw.keyWraps.length > ANKRED_MAX_KEY_WRAPS
  ) {
    throw new Error("keyWraps が空または件数上限を超えています。");
  }

  const expectedWrappedDekBytes = ANKRED_DEK_BYTES + ANKRED_GCM_TAG_BYTES;
  const keyWraps: AnkredKeyWrapV1[] = raw.keyWraps.map((entry, idx) => {
    if (!isSafePlainRecord(entry)) {
      throw new Error(`keyWraps[${idx}] がオブジェクトではありません。`);
    }

    if (entry.kind === "webauthn-prf") {
      if (
        typeof entry.rpId !== "string" ||
        !entry.rpId.trim() ||
        typeof entry.credentialId !== "string" ||
        !entry.credentialId.trim() ||
        typeof entry.prfSalt !== "string" ||
        typeof entry.wrapIv !== "string" ||
        typeof entry.wrappedDek !== "string"
      ) {
        throw new Error(
          `keyWraps[${idx}] (webauthn-prf) のフィールドが不正です。`,
        );
      }
      const prfSalt = decodeBase64Flexible(entry.prfSalt);
      const wrapIv = decodeBase64Flexible(entry.wrapIv);
      const wrappedDek = decodeBase64Flexible(entry.wrappedDek);
      if (
        !prfSalt ||
        prfSalt.byteLength < ANKRED_PRF_SALT_MIN_BYTES ||
        prfSalt.byteLength > ANKRED_PRF_SALT_MAX_BYTES ||
        !wrapIv ||
        wrapIv.byteLength !== ANKRED_GCM_IV_BYTES ||
        !wrappedDek ||
        wrappedDek.byteLength !== expectedWrappedDekBytes
      ) {
        throw new Error(
          `keyWraps[${idx}] (webauthn-prf) の暗号パラメータ長が不正です。`,
        );
      }
      return {
        kind: "webauthn-prf",
        rpId: entry.rpId.trim(),
        credentialId: entry.credentialId.trim(),
        prfSalt: entry.prfSalt.trim(),
        wrapIv: entry.wrapIv.trim(),
        wrappedDek: entry.wrappedDek.trim(),
      };
    }

    if (entry.kind === "pbkdf2-sha256") {
      if (
        typeof entry.kdfSalt !== "string" ||
        !isValidSummaryPbkdf2Iterations(entry.iterations) ||
        typeof entry.wrapIv !== "string" ||
        typeof entry.wrappedDek !== "string"
      ) {
        throw new Error(
          `keyWraps[${idx}] (pbkdf2-sha256) の反復回数またはフィールドが許容範囲外です。`,
        );
      }
      const kdfSalt = decodeBase64Flexible(entry.kdfSalt);
      const wrapIv = decodeBase64Flexible(entry.wrapIv);
      const wrappedDek = decodeBase64Flexible(entry.wrappedDek);
      if (
        !kdfSalt ||
        kdfSalt.byteLength !== ANKRED_PBKDF2_SALT_BYTES ||
        !wrapIv ||
        wrapIv.byteLength !== ANKRED_GCM_IV_BYTES ||
        !wrappedDek ||
        wrappedDek.byteLength !== expectedWrappedDekBytes
      ) {
        throw new Error(
          `keyWraps[${idx}] (pbkdf2-sha256) の暗号パラメータ長が不正です。`,
        );
      }
      return {
        kind: "pbkdf2-sha256",
        kdfSalt: entry.kdfSalt.trim(),
        iterations: entry.iterations,
        wrapIv: entry.wrapIv.trim(),
        wrappedDek: entry.wrappedDek.trim(),
      };
    }

    throw new Error(`未対応の keyWrap 種別です（index=${idx}）。`);
  });

  return {
    schema: ANKRED_E2EE_SUMMARY_SCHEMA,
    producer: "money-keeper",
    exportedAt: raw.exportedAt.trim(),
    keyWraps,
    payloadIv: raw.payloadIv.trim(),
    ciphertext: raw.ciphertext.trim(),
  };
}

/**
 * 復号された MoneyKeeper サマリーペイロードを厳格検証し、余剰フィールドを排除して返す
 */
export function validateMoneyKeeperSummaryPayload(
  raw: unknown,
): MoneyKeeperSummaryPayloadV1 {
  if (containsPrototypePollutionKey(raw) || !isSafePlainRecord(raw)) {
    throw new Error("復号ペイロードの形式が不正です。");
  }
  if (raw.schema !== MONEY_KEEPER_SUMMARY_PAYLOAD_SCHEMA) {
    throw new Error("復号ペイロードのスキーマ識別子が一致しません。");
  }
  if (
    typeof raw.generatedAt !== "string" ||
    !raw.generatedAt.trim() ||
    typeof raw.yearMonth !== "string" ||
    !YEAR_MONTH_PATTERN.test(raw.yearMonth.trim()) ||
    !isFiniteSummaryAmount(raw.totalAssetsYen) ||
    typeof raw.activeAccountCount !== "number" ||
    !Number.isInteger(raw.activeAccountCount) ||
    raw.activeAccountCount < 0 ||
    raw.activeAccountCount > 10_000 ||
    !isFiniteSummaryAmount(raw.monthlyIncomeYen) ||
    !isFiniteSummaryAmount(raw.monthlyExpenseYen) ||
    !isFiniteSummaryAmount(raw.monthlyNetYen) ||
    !Array.isArray(raw.budgets) ||
    raw.budgets.length > ANKRED_MAX_SUMMARY_BUDGETS ||
    !Array.isArray(raw.recurringItems) ||
    raw.recurringItems.length > ANKRED_MAX_SUMMARY_RECURRING_ITEMS
  ) {
    throw new Error("復号ペイロードの必須フィールドが不正です。");
  }

  const budgets: MoneyKeeperSummaryBudgetV1[] = raw.budgets.map(
    (entry, idx) => {
      if (!isSafePlainRecord(entry)) {
        throw new Error(`budgets[${idx}] の形式が不正です。`);
      }
      if (
        typeof entry.id !== "string" ||
        !entry.id.trim() ||
        typeof entry.label !== "string" ||
        !entry.label.trim() ||
        !isFiniteSummaryAmount(entry.limitYen) ||
        !isFiniteSummaryAmount(entry.spentYen) ||
        !isFiniteSummaryAmount(entry.remainingYen)
      ) {
        throw new Error(`budgets[${idx}] のフィールドが不正です。`);
      }
      return {
        id: entry.id.trim(),
        label: entry.label.trim(),
        limitYen: entry.limitYen,
        spentYen: entry.spentYen,
        remainingYen: entry.remainingYen,
      };
    },
  );

  const recurringItems: MoneyKeeperSummaryRecurringItemV1[] =
    raw.recurringItems.map((entry, idx) => {
      if (!isSafePlainRecord(entry)) {
        throw new Error(`recurringItems[${idx}] の形式が不正です。`);
      }
      if (
        typeof entry.label !== "string" ||
        !entry.label.trim() ||
        !isFiniteSummaryAmount(entry.estimatedYen) ||
        entry.estimatedYen < 0 ||
        (entry.cycle !== "monthly" && entry.cycle !== "yearly") ||
        (entry.nextDate !== undefined && typeof entry.nextDate !== "string")
      ) {
        throw new Error(`recurringItems[${idx}] のフィールドが不正です。`);
      }
      const trimmedNextDate = entry.nextDate?.trim();
      if (trimmedNextDate && !isValidCalendarDateIso(trimmedNextDate)) {
        throw new Error(`recurringItems[${idx}].nextDate が不正な日付です。`);
      }
      return {
        label: entry.label.trim(),
        estimatedYen: entry.estimatedYen,
        ...(trimmedNextDate ? { nextDate: trimmedNextDate } : {}),
        cycle: entry.cycle,
      };
    });

  return {
    schema: MONEY_KEEPER_SUMMARY_PAYLOAD_SCHEMA,
    generatedAt: raw.generatedAt.trim(),
    yearMonth: raw.yearMonth.trim(),
    totalAssetsYen: raw.totalAssetsYen,
    activeAccountCount: raw.activeAccountCount,
    monthlyIncomeYen: raw.monthlyIncomeYen,
    monthlyExpenseYen: raw.monthlyExpenseYen,
    monthlyNetYen: raw.monthlyNetYen,
    budgets,
    recurringItems,
  };
}

async function deriveKekFromPassphrase(
  passphrase: string,
  kdfSalt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  if (!isValidSummaryPbkdf2Iterations(iterations)) {
    throw new Error(
      `PBKDF2 反復回数が許容範囲（${ANKRED_PBKDF2_MIN_ITERATIONS.toLocaleString()}〜${ANKRED_PBKDF2_MAX_ITERATIONS.toLocaleString()}）外です。`,
    );
  }
  const subtle = getCryptoSubtle();
  const keyMaterial = await subtle.importKey(
    "raw",
    utf8Bytes(passphrase),
    { name: "PBKDF2" },
    false,
    ["deriveKey"],
  );
  return subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBufferView(kdfSalt),
      iterations,
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
}

async function deriveKekFromPrfSecret(
  prfSecret: Uint8Array,
  prfSalt: Uint8Array,
): Promise<CryptoKey> {
  const subtle = getCryptoSubtle();
  const ikm = await subtle.importKey(
    "raw",
    toArrayBufferView(prfSecret),
    { name: "HKDF" },
    false,
    ["deriveKey"],
  );
  return subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: toArrayBufferView(prfSalt),
      info: utf8Bytes(ANKRED_DEK_WRAP_HKDF_INFO),
    },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
}

async function decryptPayloadWithRawDek(
  envelope: AnkredEncryptedSummaryEnvelopeV1,
  rawDek: Uint8Array,
): Promise<MoneyKeeperSummaryPayloadV1> {
  if (rawDek.byteLength !== ANKRED_DEK_BYTES) {
    throw new Error("アンラップされた DEK 長が不正です。");
  }
  const payloadIv = decodeBase64Flexible(envelope.payloadIv);
  const ciphertext = decodeBase64Flexible(envelope.ciphertext);
  if (!payloadIv || !ciphertext) {
    throw new Error("封筒の Base64 デコードに失敗しました。");
  }

  const subtle = getCryptoSubtle();
  const dekKey = await subtle.importKey(
    "raw",
    toArrayBufferView(rawDek),
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const plainBuf = await subtle.decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBufferView(payloadIv),
      additionalData: utf8Bytes(ANKRED_SUMMARY_PAYLOAD_AAD),
      tagLength: 128,
    },
    dekKey,
    toArrayBufferView(ciphertext),
  );

  let parsed: unknown;
  try {
    parsed = JSON.parse(TEXT_DECODER.decode(new Uint8Array(plainBuf)));
  } catch {
    throw new Error("復号されたペイロードの JSON 解析に失敗しました。");
  }
  return validateMoneyKeeperSummaryPayload(parsed);
}

/**
 * リカバリパスフレーズ（PBKDF2-HMAC-SHA-256 経路）で E2EE サマリー封筒を復号・検証する
 */
export async function decryptSummaryWithPassphrase(
  envelopeOrJson: AnkredEncryptedSummaryEnvelopeV1 | string,
  passphrase: string,
): Promise<MoneyKeeperSummaryPayloadV1> {
  if (typeof passphrase !== "string" || passphrase.length === 0) {
    throw new Error("リカバリパスフレーズを入力してください。");
  }
  const envelope = parseEncryptedSummaryEnvelope(envelopeOrJson);
  const wrap = envelope.keyWraps.find(
    (entry): entry is AnkredKeyWrapPbkdf2V1 => entry.kind === "pbkdf2-sha256",
  );
  if (!wrap) {
    throw new Error(
      "この封筒にはリカバリパスフレーズ（pbkdf2-sha256）用の鍵ラップが含まれていません。",
    );
  }

  const kdfSalt = decodeBase64Flexible(wrap.kdfSalt);
  const wrapIv = decodeBase64Flexible(wrap.wrapIv);
  const wrappedDek = decodeBase64Flexible(wrap.wrappedDek);
  if (!kdfSalt || !wrapIv || !wrappedDek) {
    throw new Error("PBKDF2 鍵ラップの Base64 データが破損しています。");
  }

  const subtle = getCryptoSubtle();
  const kek = await deriveKekFromPassphrase(
    passphrase,
    kdfSalt,
    wrap.iterations,
  );
  const rawDekBuf = await subtle.decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBufferView(wrapIv),
      additionalData: utf8Bytes(ANKRED_DEK_WRAP_PBKDF2_AAD),
      tagLength: 128,
    },
    kek,
    toArrayBufferView(wrappedDek),
  );

  const rawDek = new Uint8Array(rawDekBuf);
  try {
    return await decryptPayloadWithRawDek(envelope, rawDek);
  } finally {
    rawDek.fill(0);
  }
}

/**
 * WebAuthn PRF 32 バイト出力（HKDF-SHA-256 経路）で E2EE サマリー封筒を復号・検証する
 */
export async function decryptSummaryWithPrfSecret(
  envelopeOrJson: AnkredEncryptedSummaryEnvelopeV1 | string,
  prfSecret: Uint8Array,
  credentialId?: string,
): Promise<MoneyKeeperSummaryPayloadV1> {
  const envelope = parseEncryptedSummaryEnvelope(envelopeOrJson);
  if (prfSecret.byteLength !== ANKRED_PRF_SECRET_BYTES) {
    throw new Error("PRF シークレット出力は 32 バイトである必要があります。");
  }

  const wrap = envelope.keyWraps.find(
    (entry): entry is AnkredKeyWrapWebAuthnPrfV1 =>
      entry.kind === "webauthn-prf" &&
      (credentialId === undefined || entry.credentialId === credentialId),
  );
  if (!wrap) {
    throw new Error(
      "一致するパスキー（webauthn-prf）鍵ラップが見つかりません。",
    );
  }

  const prfSalt = decodeBase64Flexible(wrap.prfSalt);
  const wrapIv = decodeBase64Flexible(wrap.wrapIv);
  const wrappedDek = decodeBase64Flexible(wrap.wrappedDek);
  if (!prfSalt || !wrapIv || !wrappedDek) {
    throw new Error("WebAuthn PRF 鍵ラップの Base64 データが破損しています。");
  }

  const subtle = getCryptoSubtle();
  const kek = await deriveKekFromPrfSecret(prfSecret, prfSalt);
  const rawDekBuf = await subtle.decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBufferView(wrapIv),
      additionalData: utf8Bytes(ANKRED_DEK_WRAP_PRF_AAD),
      tagLength: 128,
    },
    kek,
    toArrayBufferView(wrappedDek),
  );

  const rawDek = new Uint8Array(rawDekBuf);
  try {
    return await decryptPayloadWithRawDek(envelope, rawDek);
  } finally {
    rawDek.fill(0);
  }
}

/** 封筒にリカバリパスフレーズ鍵ラップが含まれているか判定する */
export function hasPassphraseKeyWrap(
  envelope: AnkredEncryptedSummaryEnvelopeV1,
): boolean {
  return envelope.keyWraps.some((wrap) => wrap.kind === "pbkdf2-sha256");
}

/** 封筒に WebAuthn パスキー PRF 鍵ラップが含まれているか判定する */
export function hasWebAuthnPrfKeyWrap(
  envelope: AnkredEncryptedSummaryEnvelopeV1,
): boolean {
  return envelope.keyWraps.some((wrap) => wrap.kind === "webauthn-prf");
}

// =============================================================================
// ブラウザ WebAuthn 抽象ラッパー（PRF 評価・パスキー登録・仕事モード解除検証）
// =============================================================================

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
 * ブラウザの `navigator.credentials.get` を用いて WebAuthn PRF 拡張を評価し、
 * 32 バイトの PRF シークレットを取得する
 */
export async function requestWebAuthnPrfSecret(
  wrap: AnkredKeyWrapWebAuthnPrfV1,
  options: {
    rpIdOverride?: string;
    credentialsApi?: WebAuthnGetApi;
  } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const credentialsApi =
    options.credentialsApi ??
    (isWebAuthnAvailable() ? navigator.credentials : null);
  if (!credentialsApi) {
    throw new Error("このブラウザは WebAuthn パスキーに対応していません。");
  }

  const credIdBytes = decodeBase64Flexible(wrap.credentialId);
  const prfSaltBytes = decodeBase64Flexible(wrap.prfSalt);
  if (!credIdBytes || credIdBytes.byteLength === 0 || !prfSaltBytes) {
    throw new Error(
      "封筒内のパスキー情報（credentialId / prfSalt）が不正です。",
    );
  }

  const requestOptions: CredentialRequestOptions = {
    publicKey: {
      challenge: randomBytes(32),
      rpId: options.rpIdOverride ?? wrap.rpId,
      allowCredentials: [
        {
          type: "public-key",
          id: toArrayBufferView(credIdBytes),
        },
      ],
      userVerification: "required",
      timeout: 60_000,
      extensions: {
        prf: {
          eval: {
            first: toArrayBufferView(prfSaltBytes),
          },
        },
      } as AuthenticationExtensionsClientInputs & PrfExtensionInputs,
    },
  };

  const assertion = (await credentialsApi.get(
    requestOptions,
  )) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error("パスキー認証がキャンセルされました。");
  }

  const extResults =
    assertion.getClientExtensionResults() as AuthenticationExtensionsClientOutputs &
      PrfExtensionOutputs;
  const firstResult = extResults.prf?.results?.first;
  if (!firstResult || firstResult.byteLength !== ANKRED_PRF_SECRET_BYTES) {
    throw new Error(
      "この認証器またはブラウザは WebAuthn PRF 鍵導出に非対応です。リカバリパスフレーズで復号してください。",
    );
  }

  return toArrayBufferView(new Uint8Array(firstResult));
}

/**
 * ブラウザの WebAuthn パスキー認証で PRF シークレットを取得し、封筒を復号する
 */
export async function decryptSummaryWithWebAuthnPasskey(
  envelopeOrJson: AnkredEncryptedSummaryEnvelopeV1 | string,
  options: WebAuthnPrfDecryptOptions = {},
): Promise<MoneyKeeperSummaryPayloadV1> {
  const envelope = parseEncryptedSummaryEnvelope(envelopeOrJson);
  const wrap = envelope.keyWraps.find(
    (entry): entry is AnkredKeyWrapWebAuthnPrfV1 =>
      entry.kind === "webauthn-prf" &&
      (options.credentialId === undefined ||
        entry.credentialId === options.credentialId),
  );
  if (!wrap) {
    throw new Error(
      "この封筒にはパスキー（webauthn-prf）用の鍵ラップが含まれていません。",
    );
  }

  const prfSecret = await requestWebAuthnPrfSecret(wrap, {
    rpIdOverride: options.rpIdOverride,
    credentialsApi: options.credentialsApi,
  });
  try {
    return await decryptSummaryWithPrfSecret(
      envelope,
      prfSecret,
      wrap.credentialId,
    );
  } finally {
    prfSecret.fill(0);
  }
}

/**
 * `ank.red` 共通パスキー（PRF 拡張付き）をブラウザで新規登録する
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
      extensions: {
        prf: {},
      } as AuthenticationExtensionsClientInputs & PrfExtensionInputs,
    },
  };

  const credential = (await navigator.credentials.create(
    creationOptions,
  )) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("パスキー登録がキャンセルされました。");
  }

  const extResults =
    credential.getClientExtensionResults() as AuthenticationExtensionsClientOutputs &
      PrfExtensionOutputs;
  const meta: AnkredPasskeyMeta = {
    credentialId: bytesToBase64(new Uint8Array(credential.rawId)),
    rpId,
    prfSupported: Boolean(extResults.prf?.enabled),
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

// =============================================================================
// 暗号化封筒・パスキー公開メタの localStorage 永続化（平文は絶対保存禁止）
// =============================================================================

function getDefaultStorage(): SummaryStorageLike | null {
  try {
    return typeof globalThis.localStorage !== "undefined"
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

/**
 * 暗号化済みサマリー封筒 JSON のみを検証後に localStorage へ保存する
 */
export function saveEncryptedSummaryEnvelope(
  envelopeOrJson: AnkredEncryptedSummaryEnvelopeV1 | string,
  storage?: SummaryStorageLike | null,
): AnkredEncryptedSummaryEnvelopeV1 {
  const validated = parseEncryptedSummaryEnvelope(envelopeOrJson);
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (target) {
    try {
      target.setItem(
        MK_SUMMARY_ENVELOPE_STORAGE_KEY,
        JSON.stringify(validated),
      );
    } catch {
      // 容量制限等の環境ではメモリ状態のみ継続する
    }
  }
  return validated;
}

/**
 * 保存済みの暗号化サマリー封筒を読み込み・再検証して返す
 */
export function loadSavedEncryptedSummaryEnvelope(
  storage?: SummaryStorageLike | null,
): AnkredEncryptedSummaryEnvelopeV1 | null {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return null;
  }
  try {
    const raw = target.getItem(MK_SUMMARY_ENVELOPE_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return parseEncryptedSummaryEnvelope(raw);
  } catch {
    return null;
  }
}

/** 保存済みの暗号化サマリー封筒を localStorage から削除する */
export function clearSavedEncryptedSummaryEnvelope(
  storage?: SummaryStorageLike | null,
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) {
    return;
  }
  try {
    target.removeItem(MK_SUMMARY_ENVELOPE_STORAGE_KEY);
  } catch {
    // 無視
  }
}

/** 登録済みパスキー公開メタ情報を localStorage から読み込む */
export function loadSavedPasskeyMeta(
  storage?: SummaryStorageLike | null,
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
      prfSupported: Boolean(parsed.prfSupported),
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
  storage?: SummaryStorageLike | null,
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
  storage?: SummaryStorageLike | null,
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

/**
 * MoneyKeeper E2EE サマリーのメモリ内復号セッション管理クラス
 *
 * 暗号化封筒のみをストレージへ永続化し、復号済み平文サマリーおよびパスフレーズ入力は
 * メモリ内に限定する。仕事モード ON 通知を受けた瞬間、平文サマリーと入力バッファを
 * 即座に破棄（`null` / `""`）する。
 */
export class MoneyKeeperSummarySession {
  private envelope: AnkredEncryptedSummaryEnvelopeV1 | null = null;
  private decryptedSummary: MoneyKeeperSummaryPayloadV1 | null = null;
  private passphraseBuffer = "";
  private readonly storage: SummaryStorageLike | null | undefined;

  constructor(storage?: SummaryStorageLike | null) {
    this.storage = storage;
    this.envelope = loadSavedEncryptedSummaryEnvelope(this.storage);
  }

  getEnvelope(): AnkredEncryptedSummaryEnvelopeV1 | null {
    return this.envelope;
  }

  getDecryptedSummary(): MoneyKeeperSummaryPayloadV1 | null {
    return this.decryptedSummary;
  }

  getPassphraseBuffer(): string {
    return this.passphraseBuffer;
  }

  setPassphraseBuffer(value: string): void {
    this.passphraseBuffer = value;
  }

  /** 暗号化封筒を取り込み検証し、暗号化 JSON のみ永続化する（平文は破棄） */
  importEnvelope(rawJson: string): AnkredEncryptedSummaryEnvelopeV1 {
    const validated = saveEncryptedSummaryEnvelope(rawJson, this.storage);
    this.envelope = validated;
    this.decryptedSummary = null;
    this.passphraseBuffer = "";
    return validated;
  }

  /** 外部タブ更新等に合わせてストレージから暗号化封筒を再読込し、平文をロックする */
  reloadEnvelopeFromStorage(): AnkredEncryptedSummaryEnvelopeV1 | null {
    this.envelope = loadSavedEncryptedSummaryEnvelope(this.storage);
    this.decryptedSummary = null;
    this.passphraseBuffer = "";
    return this.envelope;
  }

  /** リカバリパスフレーズで復号し、成功後にパスフレーズ入力バッファをクリアする */
  async unlockWithPassphrase(
    passphrase: string,
  ): Promise<MoneyKeeperSummaryPayloadV1> {
    if (!this.envelope) {
      throw new Error("暗号化サマリー封筒が取り込まれていません。");
    }
    const payload = await decryptSummaryWithPassphrase(
      this.envelope,
      passphrase,
    );
    this.decryptedSummary = payload;
    this.passphraseBuffer = "";
    return payload;
  }

  /** WebAuthn PRF 32 バイトシークレットで復号する */
  async unlockWithPrfSecret(
    prfSecret: Uint8Array,
    credentialId?: string,
  ): Promise<MoneyKeeperSummaryPayloadV1> {
    if (!this.envelope) {
      throw new Error("暗号化サマリー封筒が取り込まれていません。");
    }
    const payload = await decryptSummaryWithPrfSecret(
      this.envelope,
      prfSecret,
      credentialId,
    );
    this.decryptedSummary = payload;
    this.passphraseBuffer = "";
    return payload;
  }

  /** ブラウザの WebAuthn パスキー認証経由で復号する */
  async unlockWithWebAuthnPasskey(
    options?: WebAuthnPrfDecryptOptions,
  ): Promise<MoneyKeeperSummaryPayloadV1> {
    if (!this.envelope) {
      throw new Error("暗号化サマリー封筒が取り込まれていません。");
    }
    const payload = await decryptSummaryWithWebAuthnPasskey(
      this.envelope,
      options,
    );
    this.decryptedSummary = payload;
    this.passphraseBuffer = "";
    return payload;
  }

  /** メモリ上の復号済み平文サマリーとパスフレーズ入力を即座に破棄する */
  lock(): void {
    this.decryptedSummary = null;
    this.passphraseBuffer = "";
  }

  /** 仕事モード切替通知を反映する（ON 時は平文サマリー・入力を即時ゼロクリア） */
  handleWorkModeChange(workModeEnabled: boolean): void {
    if (workModeEnabled) {
      this.lock();
    }
  }

  /** 保存済み暗号化封筒とメモリ上の平文をすべて削除する */
  clearEnvelope(): void {
    this.lock();
    this.envelope = null;
    clearSavedEncryptedSummaryEnvelope(this.storage);
  }
}
