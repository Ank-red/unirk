/** 仕事モード切替・解除保護（PIN / 単体パスキー）・ロックアウト状態のリアクティブ管理 */

import {
  clearWorkModePinLockout,
  loadWorkModePinLockout,
  saveSettings,
  saveWorkModePinLockout,
} from "../core/db.ts";
import {
  readWorkModeCache,
  WORK_MODE_STORAGE_KEY,
  writeWorkModeCache,
} from "../core/privacyFilter.ts";
import type {
  UnirkSettings,
  WorkModePinLockoutState,
  WorkModeUnlockProtection,
} from "../core/types.ts";
import {
  createInitialPinLockoutState,
  createWorkModePinRecord,
  DEFAULT_WORK_MODE_UNLOCK,
  getWorkModePinLockoutRemainingSeconds,
  hasConfiguredWorkModePasskey,
  hasConfiguredWorkModePin,
  isWorkModePinLockedOut,
  isWorkModeUnlockProtected,
  recordWorkModePinFailure,
  resetWorkModePinLockout,
  verifyWorkModePin,
  WORK_MODE_PIN_MAX_FAILED_ATTEMPTS,
} from "../core/workModeLock.ts";
import {
  isWebAuthnAvailable,
  loadSavedPasskeyMeta,
  registerAnkredPasskey,
  resolvePasskeyRpId,
  verifyAnkredPasskeyAssertion,
} from "../core/workModePasskey.ts";
import type { AnkredPasskeyMeta } from "../core/workModePasskey.ts";

function formatErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** 仕事モードスライスが親ストアへ委譲するコールバック契約 */
export interface WorkModeHost {
  isInitialized: () => boolean;
  ensureInitializedForWrite: () => Promise<boolean>;
  getSettings: () => UnirkSettings;
  setSettings: (next: UnirkSettings) => void;
  setError: (msg: string | null) => void;
  notifyStatus: (msg: string) => void;
  setSaving: (saving: boolean) => void;
  isSaving: () => boolean;
  onEnterWorkMode: () => void;
}

/** 仕事モード保護・解除認証を管理するドメインスライス */
export class WorkModeState {
  // 初期描画より前に localStorage から同期判定し、リロード時の私物チラつきをゼロにする
  enabled = $state<boolean>(readWorkModeCache());
  unlockDialogOpen = $state(false);
  unlockPinInput = $state("");
  unlockErrorMessage = $state<string | null>(null);
  unlockBusy = $state(false);
  pinLockout = $state<WorkModePinLockoutState>(createInitialPinLockoutState());
  registeredPasskey = $state<AnkredPasskeyMeta | null>(loadSavedPasskeyMeta());
  changedDuringInit = false;

  private pinLockoutNowMs = $state<number>(Date.now());
  private pinLockoutTimerId: ReturnType<typeof setInterval> | null = null;
  private readonly host: WorkModeHost;

  constructor(host: WorkModeHost) {
    this.host = host;
  }

  /** 仕事モード解除保護が有効かつ認証方式が 1 つ以上設定済みか */
  get unlockProtected(): boolean {
    return isWorkModeUnlockProtected(this.host.getSettings().workModeUnlock);
  }

  /** 仕事モード解除で PIN 認証が利用可能か */
  get canUnlockWithPin(): boolean {
    return hasConfiguredWorkModePin(this.host.getSettings().workModeUnlock);
  }

  /** 仕事モード解除でパスキー認証が利用可能か */
  get canUnlockWithPasskey(): boolean {
    return hasConfiguredWorkModePasskey(this.host.getSettings().workModeUnlock);
  }

  /** 仕事モード解除 PIN ロックアウトの残り秒数（0 なら未ロック） */
  pinLockoutRemainingSeconds = $derived(
    getWorkModePinLockoutRemainingSeconds(
      this.pinLockout,
      this.pinLockoutNowMs,
    ),
  );

  /** 仕事モード解除 PIN が現在ロックアウト中か */
  isPinLockedOut = $derived(this.pinLockoutRemainingSeconds > 0);

  /** 初期化完了時の状態反映 */
  applyInitializedState(
    resolvedWorkMode: boolean,
    pinLockout: WorkModePinLockoutState,
  ): void {
    this.pinLockout = pinLockout;
    this.syncPinLockoutTimer();
    this.enabled = resolvedWorkMode;
    if (resolvedWorkMode) {
      this.wipeUnlockDialog();
    }
  }

  /** 解除確認モーダルの一時状態を破棄する */
  wipeUnlockDialog(): void {
    this.unlockDialogOpen = false;
    this.unlockPinInput = "";
    this.unlockErrorMessage = null;
  }

  /** 仕事モードを即座に切り替える（localStorage 同期書込＋非同期 DB 保存） */
  async setWorkMode(enabled: boolean): Promise<void> {
    if (!this.host.isInitialized()) {
      this.changedDuringInit = true;
    }
    writeWorkModeCache(enabled);
    this.enabled = enabled;
    const nextSettings: UnirkSettings = {
      ...this.host.getSettings(),
      workModeEnabled: enabled,
    };
    this.host.setSettings(nextSettings);

    if (enabled) {
      this.wipeUnlockDialog();
      this.host.onEnterWorkMode();
    }

    this.host.notifyStatus(
      enabled
        ? "仕事モードを ON にしました（私的データを完全保護中）"
        : "仕事モードを OFF にしました（すべてのデータを表示中）",
    );

    if (this.host.isInitialized()) {
      try {
        await saveSettings($state.snapshot(nextSettings));
      } catch {
        // キャッシュには反映済み
      }
    }
  }

  /** UI・ショートカットからの仕事モード変更要求を処理する */
  async requestWorkModeChange(enabled: boolean): Promise<void> {
    if (enabled) {
      await this.setWorkMode(true);
      return;
    }
    if (!this.enabled) {
      return;
    }
    if (this.unlockProtected) {
      if (this.host.isInitialized()) {
        try {
          this.pinLockout = await loadWorkModePinLockout();
        } catch {
          // 読み込み失敗時はメモリ上の状態を維持
        }
      }
      this.syncPinLockoutTimer();
      this.unlockPinInput = "";
      this.unlockErrorMessage = this.isPinLockedOut
        ? `暗証番号（PIN）の入力がロックされています。あと ${this.pinLockoutRemainingSeconds} 秒お待ちください。`
        : null;
      this.unlockDialogOpen = true;
      return;
    }
    await this.setWorkMode(false);
  }

  /** 仕事モード解除モーダルを閉じる */
  closeUnlockDialog(): void {
    this.wipeUnlockDialog();
  }

  stopPinLockoutTimer(): void {
    if (this.pinLockoutTimerId !== null) {
      clearInterval(this.pinLockoutTimerId);
      this.pinLockoutTimerId = null;
    }
  }

  syncPinLockoutTimer(): void {
    const nowMs = Date.now();
    this.pinLockoutNowMs = nowMs;
    if (!isWorkModePinLockedOut(this.pinLockout, nowMs)) {
      this.stopPinLockoutTimer();
      if (this.pinLockout.lockedUntilMs !== null) {
        this.pinLockout = resetWorkModePinLockout(nowMs);
      }
      return;
    }
    if (this.pinLockoutTimerId === null) {
      this.pinLockoutTimerId = setInterval(() => {
        const tickNow = Date.now();
        this.pinLockoutNowMs = tickNow;
        if (!isWorkModePinLockedOut(this.pinLockout, tickNow)) {
          this.stopPinLockoutTimer();
          this.pinLockout = resetWorkModePinLockout(tickNow);
          this.unlockErrorMessage = null;
        }
      }, 1000);
    }
  }

  async resetPinLockoutState(): Promise<void> {
    this.pinLockout = resetWorkModePinLockout();
    this.syncPinLockoutTimer();
    if (this.host.isInitialized()) {
      try {
        await clearWorkModePinLockout();
      } catch {
        // 永続化クリア失敗時もメモリ上はリセット済み
      }
    }
  }

  /** PIN で仕事モードを解除する（5 回連続失敗で 60 秒ロックアウト・IndexedDB 永続化） */
  async unlockWithPin(pin: string): Promise<boolean> {
    if (this.unlockBusy) {
      return false;
    }
    if (!this.canUnlockWithPin) {
      this.unlockErrorMessage = "PIN 解除は設定されていません。";
      return false;
    }

    const checkNowMs = Date.now();
    if (this.host.isInitialized()) {
      try {
        this.pinLockout = await loadWorkModePinLockout(undefined, checkNowMs);
      } catch {
        // 読み込み失敗時はメモリ上の状態を継続使用
      }
    }
    this.syncPinLockoutTimer();
    if (isWorkModePinLockedOut(this.pinLockout, checkNowMs)) {
      const remainingSeconds = getWorkModePinLockoutRemainingSeconds(
        this.pinLockout,
        checkNowMs,
      );
      this.unlockErrorMessage = `暗証番号（PIN）の入力がロックされています。あと ${remainingSeconds} 秒お待ちください。`;
      return false;
    }

    this.unlockBusy = true;
    this.unlockErrorMessage = null;
    try {
      const ok = await verifyWorkModePin(
        pin,
        this.host.getSettings().workModeUnlock,
      );
      if (!ok) {
        const failure = recordWorkModePinFailure(this.pinLockout, Date.now());
        this.pinLockout = failure.state;
        this.syncPinLockoutTimer();
        if (this.host.isInitialized()) {
          try {
            await saveWorkModePinLockout($state.snapshot(this.pinLockout));
          } catch {
            // DB 保存失敗時もメモリ上のロックアウトは維持
          }
        }
        this.unlockPinInput = "";
        this.unlockErrorMessage = failure.lockedOut
          ? `暗証番号（PIN）の入力に ${WORK_MODE_PIN_MAX_FAILED_ATTEMPTS} 回連続で失敗したため、${failure.remainingSeconds} 秒間ロックしました。`
          : `暗証番号（PIN）が正しくありません（あと ${failure.remainingAttempts} 回失敗すると 60 秒間ロックされます）。`;
        return false;
      }
      await this.resetPinLockoutState();
      this.closeUnlockDialog();
      await this.setWorkMode(false);
      return true;
    } catch (err) {
      this.unlockErrorMessage = `PIN 検証に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.unlockBusy = false;
    }
  }

  /** 登録済み ank.red パスキーで仕事モードを解除する */
  async unlockWithPasskey(): Promise<boolean> {
    if (this.unlockBusy) {
      return false;
    }
    const config = this.host.getSettings().workModeUnlock;
    if (!this.canUnlockWithPasskey || !config?.passkeyCredentialId) {
      this.unlockErrorMessage = "パスキー解除は設定されていません。";
      return false;
    }
    this.unlockBusy = true;
    this.unlockErrorMessage = null;
    try {
      const verified = await verifyAnkredPasskeyAssertion(
        config.passkeyCredentialId,
        config.passkeyRpId ?? resolvePasskeyRpId(),
      );
      if (!verified) {
        this.unlockErrorMessage = "パスキー認証がキャンセルされました。";
        return false;
      }
      await this.resetPinLockoutState();
      this.closeUnlockDialog();
      await this.setWorkMode(false);
      return true;
    } catch (err) {
      this.unlockErrorMessage = `パスキー認証に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.unlockBusy = false;
    }
  }

  /** 別タブの localStorage 変更イベントを即時同期する */
  handleStorageEvent(event: StorageEvent): void {
    if (event.key !== WORK_MODE_STORAGE_KEY) {
      return;
    }
    const nextEnabled = event.newValue === "1";
    this.enabled = nextEnabled;
    this.host.setSettings({
      ...this.host.getSettings(),
      workModeEnabled: nextEnabled,
    });
    if (nextEnabled) {
      this.wipeUnlockDialog();
      this.host.onEnterWorkMode();
    }
  }

  private getCurrentUnlockConfig(): WorkModeUnlockProtection {
    return {
      ...DEFAULT_WORK_MODE_UNLOCK,
      ...(this.host.getSettings().workModeUnlock ?? {}),
    };
  }

  private async persistUnlockConfig(
    nextUnlock: WorkModeUnlockProtection,
  ): Promise<boolean> {
    const nextSettings: UnirkSettings = {
      ...this.host.getSettings(),
      workModeUnlock: nextUnlock,
    };
    try {
      await saveSettings($state.snapshot(nextSettings));
      this.host.setSettings(nextSettings);
      return true;
    } catch (err) {
      this.host.setError(
        `解除保護設定の保存に失敗しました: ${formatErrorMessage(err)}`,
      );
      return false;
    }
  }

  /** 仕事モード解除保護の ON/OFF を切り替える（仕事モード OFF 時のみ） */
  async setUnlockEnabled(enabled: boolean): Promise<boolean> {
    if (this.enabled) {
      this.host.setError("仕事モード ON 中は解除保護設定を変更できません。");
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return false;
    }
    const current = this.getCurrentUnlockConfig();
    if (
      enabled &&
      !hasConfiguredWorkModePin(current) &&
      !hasConfiguredWorkModePasskey(current)
    ) {
      this.host.setError(
        "解除保護を有効にするには、先に PIN またはパスキーを登録してください。",
      );
      return false;
    }
    const ok = await this.persistUnlockConfig({ ...current, enabled });
    if (ok) {
      this.host.notifyStatus(
        enabled
          ? "仕事モード解除保護を ON にしました（OFF 時に認証を要求します）"
          : "仕事モード解除保護を OFF にしました",
      );
    }
    return ok;
  }

  /** 仕事モード解除用 PIN を PBKDF2-HMAC-SHA-256 ハッシュ化して登録する */
  async configurePin(pin: string): Promise<boolean> {
    if (this.enabled) {
      this.host.setError("仕事モード ON 中は PIN 設定を変更できません。");
      return false;
    }
    if (this.host.isSaving()) {
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return false;
    }
    this.host.setSaving(true);
    try {
      const record = await createWorkModePinRecord(pin);
      const current = this.getCurrentUnlockConfig();
      const nextUnlock: WorkModeUnlockProtection = {
        ...current,
        enabled: true,
        pinEnabled: true,
        pinHash: record.pinHash,
        pinSalt: record.pinSalt,
        pinIterations: record.pinIterations,
      };
      const ok = await this.persistUnlockConfig(nextUnlock);
      if (ok) {
        await this.resetPinLockoutState();
        this.host.notifyStatus(
          "仕事モード解除用 PIN を登録し、解除保護を有効にしました",
        );
      }
      return ok;
    } catch (err) {
      this.host.setError(
        `PIN の登録に失敗しました: ${formatErrorMessage(err)}`,
      );
      return false;
    } finally {
      this.host.setSaving(false);
    }
  }

  /** 仕事モード解除用 PIN を削除する */
  async removePin(): Promise<boolean> {
    if (this.enabled) {
      this.host.setError("仕事モード ON 中は PIN 設定を変更できません。");
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return false;
    }
    const current = this.getCurrentUnlockConfig();
    const keepEnabled = hasConfiguredWorkModePasskey(current)
      ? current.enabled
      : false;
    const nextUnlock: WorkModeUnlockProtection = {
      enabled: keepEnabled,
      pinEnabled: false,
      passkeyEnabled: current.passkeyEnabled,
      ...(current.passkeyCredentialId
        ? { passkeyCredentialId: current.passkeyCredentialId }
        : {}),
      ...(current.passkeyRpId ? { passkeyRpId: current.passkeyRpId } : {}),
    };
    const ok = await this.persistUnlockConfig(nextUnlock);
    if (ok) {
      await this.resetPinLockoutState();
      this.host.notifyStatus("仕事モード解除用 PIN を削除しました");
    }
    return ok;
  }

  /** ank.red 共通パスキーを登録して仕事モード解除保護へ紐づける */
  async registerAndEnablePasskey(): Promise<boolean> {
    if (this.enabled) {
      this.host.setError("仕事モード ON 中はパスキー設定を変更できません。");
      return false;
    }
    if (!isWebAuthnAvailable()) {
      this.host.setError(
        "このブラウザは WebAuthn パスキーに対応していません。",
      );
      return false;
    }
    if (this.host.isSaving()) {
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return false;
    }
    this.host.setSaving(true);
    try {
      const meta = await registerAnkredPasskey();
      this.registeredPasskey = meta;
      const current = this.getCurrentUnlockConfig();
      const nextUnlock: WorkModeUnlockProtection = {
        ...current,
        enabled: true,
        passkeyEnabled: true,
        passkeyCredentialId: meta.credentialId,
        passkeyRpId: meta.rpId,
      };
      const ok = await this.persistUnlockConfig(nextUnlock);
      if (ok) {
        this.host.notifyStatus(
          `パスキー（${meta.rpId}）を登録し、仕事モード解除保護を有効にしました`,
        );
      }
      return ok;
    } catch (err) {
      this.host.setError(
        `パスキー登録に失敗しました: ${formatErrorMessage(err)}`,
      );
      return false;
    } finally {
      this.host.setSaving(false);
    }
  }

  /** パスキーによる仕事モード解除保護を無効化する */
  async disablePasskey(): Promise<boolean> {
    if (this.enabled) {
      this.host.setError("仕事モード ON 中はパスキー設定を変更できません。");
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return false;
    }
    const current = this.getCurrentUnlockConfig();
    const keepEnabled = hasConfiguredWorkModePin(current)
      ? current.enabled
      : false;
    const nextUnlock: WorkModeUnlockProtection = {
      ...current,
      enabled: keepEnabled,
      passkeyEnabled: false,
    };
    const ok = await this.persistUnlockConfig(nextUnlock);
    if (ok) {
      this.host.notifyStatus("パスキーによる仕事モード解除保護を解除しました");
    }
    return ok;
  }
}
