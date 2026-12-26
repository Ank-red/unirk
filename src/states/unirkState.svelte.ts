/** UNIRK アプリ全体状態ファサード（ドメインスライス統合・初期化・テーマ・バックアップ） */

import { parseAndValidateBackup, serializeBackup } from "../core/backup.ts";
import {
  initializeAndLoadStore,
  resetAllDataToInitial,
  restoreBackupAtomically,
  saveSettings,
  seedDemoDatasetToDb,
} from "../core/db.ts";
import type { ItemDraft } from "../core/itemDraft.ts";
import {
  formatLocalDateIso,
  hasWorkModeCache,
  readWorkModeCache,
  writeWorkModeCache,
} from "../core/privacyFilter.ts";
import { createDemoDataset, DEFAULT_SETTINGS } from "../core/seedData.ts";
import type {
  DashboardSummary,
  DueAlertItem,
  ItemKind,
  ThemeMode,
  UnirkContext,
  UnirkItem,
  UnirkSettings,
  UnirkTag,
  VisibilityLevel,
  WorkModePinLockoutState,
} from "../core/types.ts";
import { runViewTransition } from "@ankred/toolkit-ui/svelte";
import { isValidHexColor, sanitizeHexColor } from "../core/validation.ts";
import { resetWorkModePinLockout } from "../core/workModeLock.ts";
import type { AnkredPasskeyMeta } from "../core/workModePasskey.ts";
import { ItemsState } from "./itemsState.svelte.ts";
import { WorkModeState } from "./workModeState.svelte.ts";

/** 画面ルート識別子 */
export type AppView = "dashboard" | "items" | "settings";

function formatErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * UNIRK のアプリケーション全体状態ファサード
 */
class UnirkState {
  initialized = $state(false);
  loading = $state(true);
  isSaving = $state(false);
  errorMessage = $state<string | null>(null);
  statusMessage = $state<string | null>(null);
  activeView = $state<AppView>("dashboard");

  /** 設定画面のバックアップ JSON テキスト（仕事モード ON で即時クリア） */
  backupJsonText = $state("");

  settings = $state<UnirkSettings>({
    ...DEFAULT_SETTINGS,
    workModeEnabled: readWorkModeCache(),
  });

  readonly workModeState: WorkModeState;
  readonly itemsState: ItemsState;

  private statusTimerId: ReturnType<typeof setTimeout> | null = null;
  private initPromise: Promise<void> | null = null;

  constructor() {
    this.workModeState = new WorkModeState({
      isInitialized: () => this.initialized,
      ensureInitializedForWrite: () => this.ensureInitializedForWrite(),
      getSettings: () => this.settings,
      setSettings: (next) => {
        this.settings = next;
      },
      setError: (msg) => {
        this.errorMessage = msg;
      },
      notifyStatus: (msg) => this.notifyStatus(msg),
      setSaving: (saving) => {
        this.isSaving = saving;
      },
      isSaving: () => this.isSaving,
      onEnterWorkMode: () => {
        this.backupJsonText = "";
        this.itemsState.wipeSensitiveBuffers();
      },
    });

    this.itemsState = new ItemsState({
      isWorkModeEnabled: () => this.workModeState.enabled,
      ensureInitializedForWrite: () => this.ensureInitializedForWrite(),
      getErrorMessage: () => this.errorMessage,
      setError: (msg) => {
        this.errorMessage = msg;
      },
      notifyStatus: (msg) => this.notifyStatus(msg),
      isSaving: () => this.isSaving,
      setSaving: (saving) => {
        this.isSaving = saving;
      },
    });
  }

  // ===========================================================================
  // スライス公開ゲッター・セッター（既存 UI 互換ファサード）
  // ===========================================================================

  get workModeEnabled(): boolean {
    return this.workModeState.enabled;
  }
  get workMode(): boolean {
    return this.workModeState.enabled;
  }
  get unlockDialogOpen(): boolean {
    return this.workModeState.unlockDialogOpen;
  }
  get unlockPinInput(): string {
    return this.workModeState.unlockPinInput;
  }
  set unlockPinInput(value: string) {
    this.workModeState.unlockPinInput = value;
  }
  get unlockErrorMessage(): string | null {
    return this.workModeState.unlockErrorMessage;
  }
  get unlockBusy(): boolean {
    return this.workModeState.unlockBusy;
  }
  get pinLockout(): WorkModePinLockoutState {
    return this.workModeState.pinLockout;
  }
  get registeredPasskey(): AnkredPasskeyMeta | null {
    return this.workModeState.registeredPasskey;
  }
  get workModeUnlockProtected(): boolean {
    return this.workModeState.unlockProtected;
  }
  get canUnlockWithPin(): boolean {
    return this.workModeState.canUnlockWithPin;
  }
  get canUnlockWithPasskey(): boolean {
    return this.workModeState.canUnlockWithPasskey;
  }
  get pinLockoutRemainingSeconds(): number {
    return this.workModeState.pinLockoutRemainingSeconds;
  }
  get isPinLockedOut(): boolean {
    return this.workModeState.isPinLockedOut;
  }
  get canExportBackup(): boolean {
    return !this.workModeState.enabled;
  }

  get selectedKind(): ItemKind | "all" {
    return this.itemsState.selectedKind;
  }
  set selectedKind(value: ItemKind | "all") {
    this.itemsState.selectedKind = value;
  }
  get searchQuery(): string {
    return this.itemsState.searchQuery;
  }
  set searchQuery(value: string) {
    this.itemsState.searchQuery = value;
  }
  get selectedTagId(): string | null {
    return this.itemsState.selectedTagId;
  }
  set selectedTagId(value: string | null) {
    this.itemsState.selectedTagId = value;
  }
  get selectedContextId(): string | null {
    return this.itemsState.selectedContextId;
  }
  set selectedContextId(value: string | null) {
    this.itemsState.selectedContextId = value;
  }
  get includeArchived(): boolean {
    return this.itemsState.includeArchived;
  }
  set includeArchived(value: boolean) {
    this.itemsState.includeArchived = value;
  }
  get todayIso(): string {
    return this.itemsState.todayIso;
  }
  get editorOpen(): boolean {
    return this.itemsState.editorOpen;
  }
  get editingItem(): UnirkItem | null {
    return this.itemsState.editingItem;
  }
  get defaultNewKind(): ItemKind {
    return this.itemsState.defaultNewKind;
  }
  get editorErrorMessage(): string | null {
    return this.itemsState.editorErrorMessage;
  }
  get visibleContexts(): UnirkContext[] {
    return this.itemsState.visibleContexts;
  }
  get visibleTags(): UnirkTag[] {
    return this.itemsState.visibleTags;
  }
  get visibleItems(): UnirkItem[] {
    return this.itemsState.visibleItems;
  }
  get effectiveTagId(): string | null {
    return this.itemsState.effectiveTagId;
  }
  get effectiveContextId(): string | null {
    return this.itemsState.effectiveContextId;
  }
  get filteredItems(): UnirkItem[] {
    return this.itemsState.filteredItems;
  }
  get dashboardSummary(): DashboardSummary {
    return this.itemsState.dashboardSummary;
  }
  get dueAlerts(): DueAlertItem[] {
    return this.itemsState.dueAlerts;
  }
  get pinnedItems(): UnirkItem[] {
    return this.itemsState.pinnedItems;
  }

  // ===========================================================================
  // 初期化・共通制御
  // ===========================================================================

  /** IndexedDB から初期データを読み込み、テーマと同期キャッシュを整合させる */
  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = this.runInit();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async runInit(): Promise<void> {
    this.loading = true;
    this.errorMessage = null;
    try {
      const loaded = await initializeAndLoadStore();
      const hasCachedFlag = hasWorkModeCache();
      let resolvedWorkMode = loaded.settings.workModeEnabled;
      if (this.workModeState.changedDuringInit) {
        resolvedWorkMode = this.workModeState.enabled;
      } else if (hasCachedFlag) {
        resolvedWorkMode = readWorkModeCache();
      }

      if (!hasCachedFlag && !this.workModeState.changedDuringInit) {
        writeWorkModeCache(resolvedWorkMode);
      }

      const mergedSettings: UnirkSettings = {
        ...loaded.settings,
        themeColor: sanitizeHexColor(loaded.settings.themeColor),
        workModeEnabled: resolvedWorkMode,
      };

      this.itemsState.setRecords(loaded.items, loaded.tags, loaded.contexts);
      this.settings = mergedSettings;
      this.workModeState.applyInitializedState(
        resolvedWorkMode,
        loaded.pinLockout,
      );
      this.itemsState.selectedContextId = mergedSettings.activeContextId;
      this.itemsState.todayIso = formatLocalDateIso();

      if (resolvedWorkMode) {
        this.backupJsonText = "";
        this.itemsState.wipeSensitiveBuffers();
      }
      if (loaded.settings.workModeEnabled !== resolvedWorkMode) {
        await saveSettings($state.snapshot(mergedSettings));
      }

      await this.applyThemeToDom();
      this.initialized = true;
    } catch (err) {
      this.errorMessage = `ローカルデータベースの初期化に失敗しました: ${formatErrorMessage(err)}`;
    } finally {
      this.loading = false;
    }
  }

  private async ensureInitializedForWrite(): Promise<boolean> {
    if (!this.initialized) {
      if (this.initPromise) {
        await this.initPromise;
      } else {
        await this.init();
      }
    }
    if (!this.initialized) {
      this.errorMessage =
        "データベースの初期化が完了していないため操作を実行できません。";
      return false;
    }
    return true;
  }

  /** 画面を切り替える */
  navigateTo(view: AppView, kindFilter?: ItemKind | "all"): void {
    runViewTransition(
      () => {
        this.activeView = view;
        if (kindFilter !== undefined) {
          this.itemsState.selectedKind = kindFilter;
        }
      },
      { reduceMotion: this.settings.reducedMotion },
    );
  }

  refreshTodayIso(): void {
    this.itemsState.refreshTodayIso();
  }
  handleStorageEvent(event: StorageEvent): void {
    this.workModeState.handleStorageEvent(event);
  }
  clearError(): void {
    this.errorMessage = null;
  }

  // 仕事モード委譲メソッド
  setWorkMode(enabled: boolean): Promise<void> {
    return this.workModeState.setWorkMode(enabled);
  }
  requestWorkModeChange(enabled: boolean): Promise<void> {
    return this.workModeState.requestWorkModeChange(enabled);
  }
  requestToggleWorkMode(): Promise<void> {
    return this.workModeState.requestWorkModeChange(
      !this.workModeState.enabled,
    );
  }
  toggleWorkMode(): Promise<void> {
    return this.requestToggleWorkMode();
  }
  closeUnlockDialog(): void {
    this.workModeState.closeUnlockDialog();
  }
  unlockWorkModeWithPin(pin: string): Promise<boolean> {
    return this.workModeState.unlockWithPin(pin);
  }
  unlockWorkModeWithPasskey(): Promise<boolean> {
    return this.workModeState.unlockWithPasskey();
  }
  setWorkModeUnlockEnabled(enabled: boolean): Promise<boolean> {
    return this.workModeState.setUnlockEnabled(enabled);
  }
  configureWorkModePin(pin: string): Promise<boolean> {
    return this.workModeState.configurePin(pin);
  }
  removeWorkModePin(): Promise<boolean> {
    return this.workModeState.removePin();
  }
  registerAndEnablePasskeyUnlock(): Promise<boolean> {
    return this.workModeState.registerAndEnablePasskey();
  }
  disablePasskeyUnlock(): Promise<boolean> {
    return this.workModeState.disablePasskey();
  }

  // アイテム・タグ・コンテキスト委譲メソッド
  openCreateDialog(kind: ItemKind = "todo"): void {
    this.itemsState.openCreateDialog(kind);
  }
  openEditDialog(item: UnirkItem): void {
    this.itemsState.openEditDialog(item);
  }
  closeEditor(): void {
    this.itemsState.closeEditor();
  }
  clearEditorError(): void {
    this.itemsState.clearEditorError();
  }
  saveItemFromDraft(draft: ItemDraft): Promise<boolean> {
    return this.itemsState.saveItemFromDraft(draft);
  }
  removeItem(id: string): Promise<void> {
    return this.itemsState.removeItem(id);
  }
  togglePrimaryStatus(item: UnirkItem): Promise<void> {
    return this.itemsState.togglePrimaryStatus(item);
  }
  togglePinned(item: UnirkItem): Promise<void> {
    return this.itemsState.togglePinned(item);
  }
  toggleArchived(item: UnirkItem): Promise<void> {
    return this.itemsState.toggleArchived(item);
  }
  createTag(input: {
    name: string;
    colorHex: string;
    visibility: VisibilityLevel;
  }): Promise<boolean> {
    return this.itemsState.createTag(input);
  }
  removeTag(tagId: string): Promise<void> {
    return this.itemsState.removeTag(tagId);
  }
  createContext(input: {
    name: string;
    icon: string;
    isWorkSafe: boolean;
  }): Promise<boolean> {
    return this.itemsState.createContext(input);
  }
  toggleContextWorkSafe(ctx: UnirkContext): Promise<void> {
    return this.itemsState.toggleContextWorkSafe(ctx);
  }
  removeContext(contextId: string): Promise<void> {
    return this.itemsState.removeContext(contextId);
  }
  getVisibleTag(tagId: string): UnirkTag | undefined {
    return this.itemsState.getVisibleTag(tagId);
  }
  getVisibleContext(contextId: string): UnirkContext | undefined {
    return this.itemsState.getVisibleContext(contextId);
  }

  // ===========================================================================
  // テーマ・外観設定
  // ===========================================================================

  /** テーマモードを変更する */
  async setThemeMode(mode: ThemeMode): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    const nextSettings: UnirkSettings = { ...this.settings, themeMode: mode };
    try {
      await saveSettings($state.snapshot(nextSettings));
      this.settings = nextSettings;
      await this.applyThemeToDom();
    } catch (err) {
      this.errorMessage = `テーマモードの保存に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** ヘッダーのクイックテーマ切替 */
  async cycleThemeMode(): Promise<void> {
    const nextMap: Record<ThemeMode, ThemeMode> = {
      system: "light",
      light: "dark",
      dark: "system",
    };
    await this.setThemeMode(nextMap[this.settings.themeMode]);
  }

  /** アクセントカラーを変更する（厳格 6 桁 HEX 検証付き） */
  async setThemeColor(colorHex: string): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    const trimmed = colorHex.trim();
    if (!isValidHexColor(trimmed)) {
      this.errorMessage = "アクセントカラーは #RRGGBB 形式で指定してください。";
      return;
    }
    const nextSettings: UnirkSettings = {
      ...this.settings,
      themeColor: trimmed,
    };
    try {
      await saveSettings($state.snapshot(nextSettings));
      this.settings = nextSettings;
      await this.applyThemeToDom();
    } catch (err) {
      this.errorMessage = `アクセントカラーの保存に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** モーション軽減設定を更新する */
  async setReducedMotion(enabled: boolean): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    const nextSettings: UnirkSettings = {
      ...this.settings,
      reducedMotion: enabled,
    };
    try {
      await saveSettings($state.snapshot(nextSettings));
      this.settings = nextSettings;
      await this.applyThemeToDom();
    } catch (err) {
      this.errorMessage = `表示設定の保存に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  // ===========================================================================
  // JSON バックアップ・デモデータ・全データ消去
  // ===========================================================================

  /** JSON バックアップ文字列を生成する（仕事モード中は保護のため拒否） */
  exportBackupJson(): string | null {
    if (this.workModeState.enabled) {
      this.errorMessage =
        "仕事モード ON 中はプライベート情報保護のためバックアップ出力できません。仕事モードを OFF にしてから実行してください。";
      return null;
    }
    const raw = this.itemsState.snapshotRawRecords();
    const json = serializeBackup({
      ...raw,
      settings: $state.snapshot(this.settings),
    });
    this.backupJsonText = json;
    return json;
  }

  /** JSON 文字列を検証し、アトミック復元を実行する */
  async importBackupJson(rawJson: string): Promise<boolean> {
    if (this.workModeState.enabled) {
      this.errorMessage =
        "仕事モード ON 中はデータ復元を実行できません。仕事モードを OFF にしてから実行してください。";
      return false;
    }
    if (this.isSaving || !(await this.ensureInitializedForWrite())) {
      return false;
    }
    const result = parseAndValidateBackup(rawJson);
    if (!result.ok) {
      this.errorMessage = `復元に失敗しました: ${result.error}`;
      return false;
    }

    this.isSaving = true;
    try {
      await restoreBackupAtomically($state.snapshot(result.payload));
      this.itemsState.setRecords(
        result.payload.items,
        result.payload.tags,
        result.payload.contexts,
      );
      this.settings = result.payload.settings;
      this.workModeState.applyInitializedState(
        result.payload.settings.workModeEnabled,
        resetWorkModePinLockout(),
      );
      writeWorkModeCache(result.payload.settings.workModeEnabled);
      this.itemsState.selectedContextId =
        result.payload.settings.activeContextId;
      this.itemsState.selectedTagId = null;
      if (result.payload.settings.workModeEnabled) {
        this.backupJsonText = "";
        this.itemsState.wipeSensitiveBuffers();
      }
      await this.applyThemeToDom();
      this.notifyStatus(
        `バックアップを復元しました（${result.payload.items.length} 件のアイテム）`,
      );
      return true;
    } catch (err) {
      this.errorMessage = `バックアップの復元に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.isSaving = false;
    }
  }

  /** デモサンプルデータを安全にマージ投入する */
  async loadDemoSampleData(): Promise<void> {
    if (this.isSaving || !(await this.ensureInitializedForWrite())) {
      return;
    }
    this.isSaving = true;
    try {
      await seedDemoDatasetToDb(createDemoDataset());
      const loaded = await initializeAndLoadStore();
      this.itemsState.setRecords(loaded.items, loaded.tags, loaded.contexts);
      this.notifyStatus(
        "デモサンプルデータを投入しました（既存のコンテキスト保護設定は保持されています）",
      );
    } catch (err) {
      this.errorMessage = `デモデータの投入に失敗しました: ${formatErrorMessage(err)}`;
    } finally {
      this.isSaving = false;
    }
  }

  /** 全データを消去し初期状態へ戻す */
  async clearAllData(): Promise<void> {
    if (this.workModeState.enabled) {
      this.errorMessage =
        "仕事モード ON 中は全データ消去を実行できません。仕事モードを OFF にしてから実行してください。";
      return;
    }
    if (this.isSaving || !(await this.ensureInitializedForWrite())) {
      return;
    }
    this.isSaving = true;
    try {
      const reset = await resetAllDataToInitial(false);
      this.itemsState.setRecords(reset.items, reset.tags, reset.contexts);
      this.settings = reset.settings;
      this.workModeState.applyInitializedState(false, reset.pinLockout);
      writeWorkModeCache(false);
      this.itemsState.selectedTagId = null;
      this.itemsState.selectedContextId = null;
      this.backupJsonText = "";
      this.notifyStatus("すべてのローカルデータを消去しました");
    } catch (err) {
      this.errorMessage = `データ消去に失敗しました: ${formatErrorMessage(err)}`;
    } finally {
      this.isSaving = false;
    }
  }

  private notifyStatus(message: string): void {
    this.errorMessage = null;
    this.statusMessage = message;
    if (this.statusTimerId !== null) {
      clearTimeout(this.statusTimerId);
    }
    this.statusTimerId = setTimeout(() => {
      this.statusMessage = null;
      this.statusTimerId = null;
    }, 4000);
  }

  private async applyThemeToDom(): Promise<void> {
    if (typeof document === "undefined" || typeof ui !== "function") {
      return;
    }
    const safeColor = sanitizeHexColor(this.settings.themeColor);
    const modeArg =
      this.settings.themeMode === "system" ? "auto" : this.settings.themeMode;
    void ui("mode", modeArg);
    try {
      await ui("theme", safeColor);
    } catch {
      // material-dynamic-colors 未初期化環境でのフォールバック
    }
    document.documentElement.classList.toggle(
      "reduced-motion",
      this.settings.reducedMotion,
    );
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", safeColor);
    }
  }
}

export const unirkState = new UnirkState();
