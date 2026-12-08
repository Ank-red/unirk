import { describe, expect, test } from "bun:test";
import {
  ANKRED_DEK_BYTES,
  ANKRED_DEK_WRAP_HKDF_INFO,
  ANKRED_DEK_WRAP_PBKDF2_AAD,
  ANKRED_DEK_WRAP_PRF_AAD,
  ANKRED_E2EE_SUMMARY_SCHEMA,
  ANKRED_GCM_IV_BYTES,
  ANKRED_PBKDF2_MIN_ITERATIONS,
  ANKRED_PBKDF2_SALT_BYTES,
  ANKRED_PRF_SECRET_BYTES,
  ANKRED_SUMMARY_PAYLOAD_AAD,
  MK_SUMMARY_ENVELOPE_STORAGE_KEY,
  MONEY_KEEPER_SUMMARY_PAYLOAD_SCHEMA,
  MoneyKeeperSummarySession,
  decryptSummaryWithPassphrase,
  decryptSummaryWithPrfSecret,
  decryptSummaryWithWebAuthnPasskey,
  parseEncryptedSummaryEnvelope,
  resolvePasskeyRpId,
  type AnkredEncryptedSummaryEnvelopeV1,
  type AnkredKeyWrapV1,
  type MoneyKeeperSummaryPayloadV1,
  type SummaryStorageLike,
  type WebAuthnGetApi,
} from "../src/core/passkeySummaryReceiver.ts";
import { bytesToBase64 } from "../src/core/workModeLock.ts";

const TEXT_ENCODER = new TextEncoder();

function createMemoryStorage(): SummaryStorageLike & {
  dump(): Record<string, string>;
} {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

function toArrayBuf(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(bytes.byteLength);
  const view = new Uint8Array(buf);
  view.set(bytes);
  return view;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(length);
  const view = new Uint8Array(buf);
  crypto.getRandomValues(view);
  return view;
}

/**
 * MoneyKeeper（Stage 4-1）送信側と 1 バイトも違わないアルゴリズムで暗号化封筒を構築するヘルパー
 */
async function buildSenderCompatibleEnvelope(
  payload: MoneyKeeperSummaryPayloadV1,
  options: {
    passphrase?: string;
    iterations?: number;
    prf?: {
      rpId: string;
      credentialId: string;
      prfSalt: Uint8Array;
      prfSecret: Uint8Array;
    };
    payloadAadOverride?: string;
    pbkdf2WrapAadOverride?: string;
    prfWrapAadOverride?: string;
  },
): Promise<AnkredEncryptedSummaryEnvelopeV1> {
  const subtle = crypto.subtle;
  const rawDek = randomBytes(ANKRED_DEK_BYTES);
  const dekKey = await subtle.importKey(
    "raw",
    rawDek,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );

  const payloadIv = randomBytes(ANKRED_GCM_IV_BYTES);
  const cipherBuf = await subtle.encrypt(
    {
      name: "AES-GCM",
      iv: payloadIv,
      additionalData: toArrayBuf(
        TEXT_ENCODER.encode(
          options.payloadAadOverride ?? ANKRED_SUMMARY_PAYLOAD_AAD,
        ),
      ),
      tagLength: 128,
    },
    dekKey,
    toArrayBuf(TEXT_ENCODER.encode(JSON.stringify(payload))),
  );

  const keyWraps: AnkredKeyWrapV1[] = [];

  if (options.prf) {
    const ikm = await subtle.importKey(
      "raw",
      toArrayBuf(options.prf.prfSecret),
      { name: "HKDF" },
      false,
      ["deriveKey"],
    );
    const prfKek = await subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: toArrayBuf(options.prf.prfSalt),
        info: toArrayBuf(TEXT_ENCODER.encode(ANKRED_DEK_WRAP_HKDF_INFO)),
      },
      ikm,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"],
    );
    const wrapIv = randomBytes(ANKRED_GCM_IV_BYTES);
    const wrappedBuf = await subtle.encrypt(
      {
        name: "AES-GCM",
        iv: wrapIv,
        additionalData: toArrayBuf(
          TEXT_ENCODER.encode(
            options.prfWrapAadOverride ?? ANKRED_DEK_WRAP_PRF_AAD,
          ),
        ),
        tagLength: 128,
      },
      prfKek,
      rawDek,
    );
    keyWraps.push({
      kind: "webauthn-prf",
      rpId: options.prf.rpId,
      credentialId: options.prf.credentialId,
      prfSalt: bytesToBase64(options.prf.prfSalt),
      wrapIv: bytesToBase64(wrapIv),
      wrappedDek: bytesToBase64(new Uint8Array(wrappedBuf)),
    });
  }

  if (options.passphrase !== undefined) {
    const iterations = options.iterations ?? ANKRED_PBKDF2_MIN_ITERATIONS;
    const kdfSalt = randomBytes(ANKRED_PBKDF2_SALT_BYTES);
    const keyMaterial = await subtle.importKey(
      "raw",
      toArrayBuf(TEXT_ENCODER.encode(options.passphrase)),
      { name: "PBKDF2" },
      false,
      ["deriveKey"],
    );
    const pbkdf2Kek = await subtle.deriveKey(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: kdfSalt,
        iterations,
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"],
    );
    const wrapIv = randomBytes(ANKRED_GCM_IV_BYTES);
    const wrappedBuf = await subtle.encrypt(
      {
        name: "AES-GCM",
        iv: wrapIv,
        additionalData: toArrayBuf(
          TEXT_ENCODER.encode(
            options.pbkdf2WrapAadOverride ?? ANKRED_DEK_WRAP_PBKDF2_AAD,
          ),
        ),
        tagLength: 128,
      },
      pbkdf2Kek,
      rawDek,
    );
    keyWraps.push({
      kind: "pbkdf2-sha256",
      kdfSalt: bytesToBase64(kdfSalt),
      iterations,
      wrapIv: bytesToBase64(wrapIv),
      wrappedDek: bytesToBase64(new Uint8Array(wrappedBuf)),
    });
  }

  return {
    schema: ANKRED_E2EE_SUMMARY_SCHEMA,
    producer: "money-keeper",
    exportedAt: "2026-12-08T01:00:00.000Z",
    keyWraps,
    payloadIv: bytesToBase64(payloadIv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

const samplePayload: MoneyKeeperSummaryPayloadV1 = {
  schema: MONEY_KEEPER_SUMMARY_PAYLOAD_SCHEMA,
  generatedAt: "2026-12-08T01:00:00.000Z",
  yearMonth: "2026-12",
  totalAssetsYen: 1_850_000,
  activeAccountCount: 4,
  monthlyIncomeYen: 380_000,
  monthlyExpenseYen: 215_000,
  monthlyNetYen: 165_000,
  budgets: [
    {
      id: "budget-food",
      label: "食費",
      limitYen: 60_000,
      spentYen: 42_500,
      remainingYen: 17_500,
    },
    {
      id: "budget-hobby",
      label: "趣味",
      limitYen: 20_000,
      spentYen: 23_000,
      remainingYen: -3_000,
    },
  ],
  recurringItems: [
    {
      label: "通信費",
      estimatedYen: 5_280,
      nextDate: "2026-12-27",
      cycle: "monthly",
    },
    {
      label: "クラウド保管",
      estimatedYen: 13_000,
      nextDate: "2027-04-01",
      cycle: "yearly",
    },
  ],
};

describe("ANKRED Passkey & E2EE Summary Bridge 受信側 (passkeySummaryReceiver)", () => {
  test("PBKDF2 経路と WebAuthn PRF 経路の二重鍵ラップ封筒を両方とも完全復号できる", async () => {
    const prfSalt = randomBytes(32);
    const prfSecret = randomBytes(ANKRED_PRF_SECRET_BYTES);
    const credentialId = bytesToBase64(randomBytes(24));

    const envelope = await buildSenderCompatibleEnvelope(samplePayload, {
      passphrase: "correct-horse-battery-staple",
      iterations: 210_000,
      prf: {
        rpId: "ank.red",
        credentialId,
        prfSalt,
        prfSecret,
      },
    });

    const jsonText = JSON.stringify(envelope);
    const parsed = parseEncryptedSummaryEnvelope(jsonText);
    expect(parsed.keyWraps).toHaveLength(2);

    const byPassphrase = await decryptSummaryWithPassphrase(
      jsonText,
      "correct-horse-battery-staple",
    );
    expect(byPassphrase).toEqual(samplePayload);

    const byPrf = await decryptSummaryWithPrfSecret(
      jsonText,
      prfSecret,
      credentialId,
    );
    expect(byPrf).toEqual(samplePayload);
  });

  test("ブラウザ WebAuthn 抽象ラッパーが wrap.rpId と prf.eval.first を正しく渡して復号する", async () => {
    const prfSalt = randomBytes(32);
    const prfSecret = randomBytes(ANKRED_PRF_SECRET_BYTES);
    const credentialId = bytesToBase64(randomBytes(16));

    const envelope = await buildSenderCompatibleEnvelope(samplePayload, {
      prf: {
        rpId: "ank.red",
        credentialId,
        prfSalt,
        prfSecret,
      },
    });

    let capturedRpId: string | undefined;
    let capturedSaltBytes: Uint8Array | undefined;

    const mockCredentialsApi: WebAuthnGetApi = {
      async get(options?: CredentialRequestOptions) {
        const pubKey = options?.publicKey;
        capturedRpId = pubKey?.rpId;
        const ext = pubKey?.extensions as
          { prf?: { eval?: { first?: ArrayBufferView } } } | undefined;
        const first = ext?.prf?.eval?.first;
        if (first) {
          capturedSaltBytes = new Uint8Array(
            first.buffer,
            first.byteOffset,
            first.byteLength,
          );
        }
        return {
          getClientExtensionResults() {
            return {
              prf: {
                results: {
                  first: toArrayBuf(prfSecret).buffer,
                },
              },
            };
          },
        } as unknown as Credential;
      },
    };

    const decrypted = await decryptSummaryWithWebAuthnPasskey(envelope, {
      credentialsApi: mockCredentialsApi,
    });
    expect(capturedRpId).toBe("ank.red");
    expect(capturedSaltBytes).toEqual(new Uint8Array(prfSalt));
    expect(decrypted).toEqual(samplePayload);
  });

  test("ciphertext 改ざん・誤パスフレーズ・誤 PRF シークレットを確実に拒否する", async () => {
    const prfSalt = randomBytes(32);
    const prfSecret = randomBytes(ANKRED_PRF_SECRET_BYTES);
    const wrongPrf = randomBytes(ANKRED_PRF_SECRET_BYTES);
    const credentialId = bytesToBase64(randomBytes(16));

    const envelope = await buildSenderCompatibleEnvelope(samplePayload, {
      passphrase: "my-strong-passphrase",
      prf: {
        rpId: "ank.red",
        credentialId,
        prfSalt,
        prfSecret,
      },
    });

    await expect(
      decryptSummaryWithPassphrase(envelope, "wrong-passphrase"),
    ).rejects.toThrow();

    await expect(
      decryptSummaryWithPrfSecret(envelope, wrongPrf, credentialId),
    ).rejects.toThrow();

    // ciphertext の 1 ビット改ざん
    const tamperedBytes = Buffer.from(envelope.ciphertext, "base64");
    tamperedBytes[0] ^= 0xff;
    const tamperedEnvelope: AnkredEncryptedSummaryEnvelopeV1 = {
      ...envelope,
      ciphertext: tamperedBytes.toString("base64"),
    };

    await expect(
      decryptSummaryWithPassphrase(tamperedEnvelope, "my-strong-passphrase"),
    ).rejects.toThrow();
    await expect(
      decryptSummaryWithPrfSecret(tamperedEnvelope, prfSecret, credentialId),
    ).rejects.toThrow();
  });

  test("AAD 不一致（ペイロード AAD・PBKDF2 ラップ AAD・PRF ラップ AAD）をすべて拒否する", async () => {
    const prfSalt = randomBytes(32);
    const prfSecret = randomBytes(ANKRED_PRF_SECRET_BYTES);
    const credentialId = bytesToBase64(randomBytes(16));

    const wrongPayloadAad = await buildSenderCompatibleEnvelope(samplePayload, {
      passphrase: "pass-1234",
      payloadAadOverride: "ankred-e2ee-summary-v1:wrong-producer",
    });
    await expect(
      decryptSummaryWithPassphrase(wrongPayloadAad, "pass-1234"),
    ).rejects.toThrow();

    const wrongPbkdf2Aad = await buildSenderCompatibleEnvelope(samplePayload, {
      passphrase: "pass-1234",
      pbkdf2WrapAadOverride: "ankred-dek-wrap-v1:wrong-aad",
    });
    await expect(
      decryptSummaryWithPassphrase(wrongPbkdf2Aad, "pass-1234"),
    ).rejects.toThrow();

    const wrongPrfAad = await buildSenderCompatibleEnvelope(samplePayload, {
      prf: {
        rpId: "ank.red",
        credentialId,
        prfSalt,
        prfSecret,
      },
      prfWrapAadOverride: "ankred-dek-wrap-v1:wrong-prf-aad",
    });
    await expect(
      decryptSummaryWithPrfSecret(wrongPrfAad, prfSecret, credentialId),
    ).rejects.toThrow();
  });

  test("許容範囲外の PBKDF2 iterations・プロトタイプ汚染キーを封筒検証段階で拒否する", async () => {
    const valid = await buildSenderCompatibleEnvelope(samplePayload, {
      passphrase: "pass-1234",
      iterations: 210_000,
    });

    const tooLow = structuredClone(valid);
    if (tooLow.keyWraps[0]?.kind === "pbkdf2-sha256") {
      tooLow.keyWraps[0].iterations = 209_999;
    }
    expect(() => parseEncryptedSummaryEnvelope(tooLow)).toThrow();

    const tooHigh = structuredClone(valid);
    if (tooHigh.keyWraps[0]?.kind === "pbkdf2-sha256") {
      tooHigh.keyWraps[0].iterations = 600_001;
    }
    expect(() => parseEncryptedSummaryEnvelope(tooHigh)).toThrow();

    const pollutedJson = `{"__proto__":{"polluted":true},"schema":"${ANKRED_E2EE_SUMMARY_SCHEMA}","producer":"money-keeper","exportedAt":"2026-12-08T00:00:00Z","keyWraps":[],"payloadIv":"","ciphertext":""}`;
    expect(() => parseEncryptedSummaryEnvelope(pollutedJson)).toThrow();
  });

  test("仕事モード ON 切替時に復号済みサマリーとパスフレーズ入力がメモリから即座に破棄され、平文はストレージに永続化されない", async () => {
    const storage = createMemoryStorage();
    const envelope = await buildSenderCompatibleEnvelope(samplePayload, {
      passphrase: "secret-recovery-pass",
    });

    const session = new MoneyKeeperSummarySession(storage);
    session.importEnvelope(JSON.stringify(envelope));
    session.setPassphraseBuffer("secret-recovery-pass");

    // ストレージには暗号化封筒のみ保存され、平文金額や予算名は一切含まれない
    const persisted = storage.dump();
    expect(Object.keys(persisted)).toEqual([MK_SUMMARY_ENVELOPE_STORAGE_KEY]);
    expect(persisted[MK_SUMMARY_ENVELOPE_STORAGE_KEY]).not.toContain("1850000");
    expect(persisted[MK_SUMMARY_ENVELOPE_STORAGE_KEY]).not.toContain("食費");

    const unlocked = await session.unlockWithPassphrase("secret-recovery-pass");
    expect(unlocked.totalAssetsYen).toBe(1_850_000);
    expect(session.getDecryptedSummary()).toEqual(samplePayload);
    expect(session.getPassphraseBuffer()).toBe("");

    // パスフレーズ入力途中＋復号済みの状態で仕事モード ON へ切り替え
    session.setPassphraseBuffer("typing-secret");
    session.handleWorkModeChange(true);

    expect(session.getDecryptedSummary()).toBeNull();
    expect(session.getPassphraseBuffer()).toBe("");
    // 暗号化封筒自体は再復号用に保持されたまま、平文は引き続きストレージへ書かれない
    expect(session.getEnvelope()).not.toBeNull();
    expect(storage.getItem(MK_SUMMARY_ENVELOPE_STORAGE_KEY)).not.toContain(
      "食費",
    );

    session.clearEnvelope();
    expect(session.getEnvelope()).toBeNull();
    expect(storage.getItem(MK_SUMMARY_ENVELOPE_STORAGE_KEY)).toBeNull();
  });

  test("resolvePasskeyRpId が ank.red サブドメインとローカル環境を正しく解決する", () => {
    expect(resolvePasskeyRpId("ank.red")).toBe("ank.red");
    expect(resolvePasskeyRpId("unirk.ank.red")).toBe("ank.red");
    expect(resolvePasskeyRpId("money.ank.red")).toBe("ank.red");
    expect(resolvePasskeyRpId("localhost")).toBe("localhost");
  });
});
