import { parseAndValidateBackup, serializeBackup } from "../core/backup.ts";
import {
  clearWorkModePinLockout,
  deleteContextAndDetach,
  deleteItemById,
  deleteTagAndDetach,
  initializeAndLoadStore,
  loadWorkModePinLockout,
  resetAllDataToInitial,
  restoreBackupAtomically,
  saveSettings,
  saveWorkModePinLockout,
  seedDemoDatasetToDb,
  upsertContext,
  upsertItem,
  upsertTag,
} from "../core/db.ts";
import {
  isWebAuthnAvailable,
  loadSavedPasskeyMeta,
  MK_SUMMARY_ENVELOPE_STORAGE_KEY,
  MoneyKeeperSummarySession,
  registerAnkredPasskey,
  resolvePasskeyRpId,
  verifyAnkredPasskeyAssertion,
  type AnkredEncryptedSummaryEnvelopeV1,
  type AnkredPasskeyMeta,
  type MoneyKeeperSummaryPayloadV1,
} from "../core/passkeySummaryReceiver.ts";
import {
  buildDashboardSummary,
  detachContextFromItemSafely,
  detachTagFromItemSafely,
  filterVisibleContexts,
  filterVisibleItems,
  filterVisibleTags,
  formatLocalDateIso,
  hasWorkModeCache,
  readWorkModeCache,
  searchVisibleItems,
  WORK_MODE_STORAGE_KEY,
  writeWorkModeCache,
} from "../core/privacyFilter.ts";
import { createDemoDataset, DEFAULT_SETTINGS } from "../core/seedData.ts";
import {
  ITEM_KIND_LABELS,
  type BillingCycle,
  type DashboardSummary,
  type DueAlertItem,
  type IdeaStatus,
  type ItemKind,
  type ThemeMode,
  type TodoPriority,
  type TodoStatus,
  type UnirkContext,
  type UnirkItem,
  type UnirkSettings,
  type UnirkTag,
  type VisibilityLevel,
  type WorkModePinLockoutState,
  type WorkModeUnlockProtection,
} from "../core/types.ts";
import { runViewTransition } from "../core/ui/viewTransition.ts";
import {
  hasForbiddenUrlScheme,
  isValidCalendarDateIso,
  isValidHexColor,
  MAX_SAFE_ESTIMATE_MINUTES,
  MAX_SAFE_QUANTITY,
  MAX_SAFE_YEN_AMOUNT,
  sanitizeExternalHttpUrl,
  sanitizeHexColor,
} from "../core/validation.ts";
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

/** 画面ルート識別子 */
export type AppView = "dashboard" | "items" | "settings";

/** アイテム作成・編集用ドラフト */
export interface ItemDraft {
  kind: ItemKind;
  title: string;
  note: string;
  tags: string[];
  contextIds: string[];
  visibility: VisibilityLevel;
  pinned: boolean;
  archived: boolean;
  todoStatus: TodoStatus;
  todoPriority: TodoPriority;
  todoDueDate: string;
  todoEstimateMinutes: string;
  shoppingPurchased: boolean;
  shoppingQuantity: string;
  shoppingUnit: string;
  shoppingEstimatedPriceYen: string;
  shoppingStoreName: string;
  subActive: boolean;
  subAmountYen: string;
  subBillingCycle: BillingCycle;
  subNextBillingDate: string;
  subPaymentMethod: string;
  subCancelUrl: string;
  placeVisited: boolean;
  placeArea: string;
  placeAddressOrUrl: string;
  placeRating: string;
  placeBudgetNote: string;
  ideaCategory: string;
  ideaStatus: IdeaStatus;
}

function createId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseOptionalBoundedNumber(
  raw: string,
  maxValue: number,
): { ok: true; value: number | undefined } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: undefined };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > maxValue) {
    return { ok: false };
  }
  return { ok: true, value: num };
}

function formatErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * 新規または編集用の ItemDraft を生成する
 */
export function createItemDraft(
  source: UnirkItem | null,
  defaultKind: ItemKind,
  workModeEnabled: boolean,
  defaultContextId: string | null,
): ItemDraft {
  if (!source) {
    return {
      kind: defaultKind,
      title: "",
      note: "",
      tags: [],
      contextIds: defaultContextId ? [defaultContextId] : [],
      visibility: workModeEnabled ? "work" : "personal",
      pinned: false,
      archived: false,
      todoStatus: "todo",
      todoPriority: "medium",
      todoDueDate: "",
      todoEstimateMinutes: "",
      shoppingPurchased: false,
      shoppingQuantity: "1",
      shoppingUnit: "",
      shoppingEstimatedPriceYen: "",
      shoppingStoreName: "",
      subActive: true,
      subAmountYen: "",
      subBillingCycle: "monthly",
      subNextBillingDate: "",
      subPaymentMethod: "",
      subCancelUrl: "",
      placeVisited: false,
      placeArea: "",
      placeAddressOrUrl: "",
      placeRating: "",
      placeBudgetNote: "",
      ideaCategory: "",
      ideaStatus: "seed",
    };
  }

  return {
    kind: source.kind,
    title: source.title,
    note: source.note,
    tags: [...source.tags],
    contextIds: [...source.contextIds],
    visibility: workModeEnabled ? "work" : source.visibility,
    pinned: source.pinned,
    archived: source.archived,
    todoStatus: source.kind === "todo" ? source.meta.status : "todo",
    todoPriority: source.kind === "todo" ? source.meta.priority : "medium",
    todoDueDate: source.kind === "todo" ? (source.meta.dueDate ?? "") : "",
    todoEstimateMinutes:
      source.kind === "todo" && source.meta.estimateMinutes !== undefined
        ? String(source.meta.estimateMinutes)
        : "",
    shoppingPurchased:
      source.kind === "shopping" ? source.meta.purchased : false,
    shoppingQuantity:
      source.kind === "shopping" ? String(source.meta.quantity) : "1",
    shoppingUnit: source.kind === "shopping" ? (source.meta.unit ?? "") : "",
    shoppingEstimatedPriceYen:
      source.kind === "shopping" && source.meta.estimatedPriceYen !== undefined
        ? String(source.meta.estimatedPriceYen)
        : "",
    shoppingStoreName:
      source.kind === "shopping" ? (source.meta.storeName ?? "") : "",
    subActive: source.kind === "subscription" ? source.meta.active : true,
    subAmountYen:
      source.kind === "subscription" ? String(source.meta.amountYen) : "",
    subBillingCycle:
      source.kind === "subscription" ? source.meta.billingCycle : "monthly",
    subNextBillingDate:
      source.kind === "subscription" ? (source.meta.nextBillingDate ?? "") : "",
    subPaymentMethod:
      source.kind === "subscription" ? (source.meta.paymentMethod ?? "") : "",
    subCancelUrl:
      source.kind === "subscription" ? (source.meta.cancelUrl ?? "") : "",
    placeVisited: source.kind === "place" ? source.meta.visited : false,
    placeArea: source.kind === "place" ? (source.meta.area ?? "") : "",
    placeAddressOrUrl:
      source.kind === "place" ? (source.meta.addressOrUrl ?? "") : "",
    placeRating:
      source.kind === "place" && source.meta.rating !== undefined
        ? String(source.meta.rating)
        : "",
    placeBudgetNote:
      source.kind === "place" ? (source.meta.budgetNote ?? "") : "",
    ideaCategory: source.kind === "idea" ? (source.meta.category ?? "") : "",
    ideaStatus: source.kind === "idea" ? source.meta.status : "seed",
  };
}

function buildItemFromDraft(
  draft: ItemDraft,
  existing: UnirkItem | null,
  nowIso: string,
  workModeEnabled: boolean,
  allowedTagIds: ReadonlySet<string>,
  allowedContextIds: ReadonlySet<string>,
): { ok: true; item: UnirkItem } | { ok: false; error: string } {
  const safeVisibility: VisibilityLevel = workModeEnabled
    ? "work"
    : draft.visibility;

  const filteredTags = workModeEnabled
    ? draft.tags.filter((id) => allowedTagIds.has(id))
    : [...draft.tags];
  const filteredContexts = workModeEnabled
    ? draft.contextIds.filter((id) => allowedContextIds.has(id))
    : [...draft.contextIds];

  const base = {
    id: existing?.id ?? createId("item"),
    title: draft.title.trim(),
    note: draft.note.trim(),
    tags: [...new Set(filteredTags)],
    contextIds: [...new Set(filteredContexts)],
    visibility: safeVisibility,
    pinned: draft.pinned,
    archived: draft.archived,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };

  switch (draft.kind) {
    case "todo": {
      const estimateRes = parseOptionalBoundedNumber(
        draft.todoEstimateMinutes,
        MAX_SAFE_ESTIMATE_MINUTES,
      );
      if (!estimateRes.ok) {
        return {
          ok: false,
          error: "見積時間（分）は 0 以上の有効な数値で入力してください。",
        };
      }
      const dueDate = draft.todoDueDate.trim();
      if (dueDate && !isValidCalendarDateIso(dueDate)) {
        return {
          ok: false,
          error: "期限日は実在する YYYY-MM-DD 形式で入力してください。",
        };
      }
      return {
        ok: true,
        item: {
          ...base,
          kind: "todo",
          meta: {
            status: draft.todoStatus,
            priority: draft.todoPriority,
            ...(dueDate ? { dueDate } : {}),
            ...(estimateRes.value !== undefined
              ? { estimateMinutes: estimateRes.value }
              : {}),
          },
        },
      };
    }
    case "shopping": {
      const qtyRes = parseOptionalBoundedNumber(
        draft.shoppingQuantity,
        MAX_SAFE_QUANTITY,
      );
      if (!qtyRes.ok) {
        return {
          ok: false,
          error: "数量は 0 以上の有効な数値で入力してください。",
        };
      }
      const priceRes = parseOptionalBoundedNumber(
        draft.shoppingEstimatedPriceYen,
        MAX_SAFE_YEN_AMOUNT,
      );
      if (!priceRes.ok) {
        return {
          ok: false,
          error: "予想価格（円）は 0〜1兆円の範囲で入力してください。",
        };
      }
      const unit = draft.shoppingUnit.trim();
      const storeName = draft.shoppingStoreName.trim();
      return {
        ok: true,
        item: {
          ...base,
          kind: "shopping",
          meta: {
            purchased: draft.shoppingPurchased,
            quantity: qtyRes.value ?? 1,
            ...(unit ? { unit } : {}),
            ...(priceRes.value !== undefined
              ? { estimatedPriceYen: priceRes.value }
              : {}),
            ...(storeName ? { storeName } : {}),
          },
        },
      };
    }
    case "subscription": {
      const amountRes = parseOptionalBoundedNumber(
        draft.subAmountYen,
        MAX_SAFE_YEN_AMOUNT,
      );
      if (!amountRes.ok) {
        return {
          ok: false,
          error: "請求金額（円）は 0〜1兆円の範囲で入力してください。",
        };
      }
      const nextBillingDate = draft.subNextBillingDate.trim();
      if (nextBillingDate && !isValidCalendarDateIso(nextBillingDate)) {
        return {
          ok: false,
          error: "次回請求日は実在する YYYY-MM-DD 形式で入力してください。",
        };
      }
      const paymentMethod = draft.subPaymentMethod.trim();
      const rawCancelUrl = draft.subCancelUrl.trim();
      let safeCancelUrl: string | undefined;
      if (rawCancelUrl) {
        const sanitized = sanitizeExternalHttpUrl(rawCancelUrl);
        if (!sanitized) {
          return {
            ok: false,
            error:
              "管理・解約 URL は http:// または https:// で始まる有効な URL を入力してください。",
          };
        }
        safeCancelUrl = sanitized;
      }
      return {
        ok: true,
        item: {
          ...base,
          kind: "subscription",
          meta: {
            active: draft.subActive,
            amountYen: amountRes.value ?? 0,
            billingCycle: draft.subBillingCycle,
            ...(nextBillingDate ? { nextBillingDate } : {}),
            ...(paymentMethod ? { paymentMethod } : {}),
            ...(safeCancelUrl ? { cancelUrl: safeCancelUrl } : {}),
          },
        },
      };
    }
    case "place": {
      const area = draft.placeArea.trim();
      const rawAddressOrUrl = draft.placeAddressOrUrl.trim();
      if (rawAddressOrUrl && hasForbiddenUrlScheme(rawAddressOrUrl)) {
        return {
          ok: false,
          error:
            "住所または URL に不正なスキーム（javascript: / data: 等）は指定できません。",
        };
      }
      const budgetNote = draft.placeBudgetNote.trim();
      const ratingRes = parseOptionalBoundedNumber(draft.placeRating, 5);
      if (!ratingRes.ok) {
        return {
          ok: false,
          error: "期待度・評価は 0〜5 の範囲で入力してください。",
        };
      }
      return {
        ok: true,
        item: {
          ...base,
          kind: "place",
          meta: {
            visited: draft.placeVisited,
            ...(area ? { area } : {}),
            ...(rawAddressOrUrl ? { addressOrUrl: rawAddressOrUrl } : {}),
            ...(ratingRes.value !== undefined
              ? { rating: ratingRes.value }
              : {}),
            ...(budgetNote ? { budgetNote } : {}),
          },
        },
      };
    }
    case "idea": {
      const category = draft.ideaCategory.trim();
      return {
        ok: true,
        item: {
          ...base,
          kind: "idea",
          meta: {
            status: draft.ideaStatus,
            ...(category ? { category } : {}),
          },
        },
      };
    }
  }
}

/**
 * UNIRK のアプリケーション全体状態（仕事モード Privacy Filter・解除保護・E2EE 受信を統合）
 */
export class UnirkState {
  // 初期描画より前に localStorage から同期判定し、リロード時の私物チラつきをゼロにする
  workModeEnabled = $state<boolean>(readWorkModeCache());
  initialized = $state(false);
  loading = $state(true);
  isSaving = $state(false);
  errorMessage = $state<string | null>(null);
  editorErrorMessage = $state<string | null>(null);
  statusMessage = $state<string | null>(null);

  activeView = $state<AppView>("dashboard");
  selectedKind = $state<ItemKind | "all">("all");
  searchQuery = $state("");
  selectedTagId = $state<string | null>(null);
  selectedContextId = $state<string | null>(null);
  includeArchived = $state(false);
  todayIso = $state<string>(formatLocalDateIso());

  /** 設定画面のバックアップ JSON テキスト（仕事モード ON で即時クリア） */
  backupJsonText = $state("");

  editorOpen = $state(false);
  editingItem = $state<UnirkItem | null>(null);
  defaultNewKind = $state<ItemKind>("todo");

  /** 仕事モード解除保護確認モーダル状態 */
  unlockDialogOpen = $state(false);
  unlockPinInput = $state("");
  unlockErrorMessage = $state<string | null>(null);
  unlockBusy = $state(false);
  pinLockout = $state<WorkModePinLockoutState>(createInitialPinLockoutState());
  private pinLockoutNowMs = $state<number>(Date.now());

  /** MoneyKeeper E2EE サマリー受信状態（復号済み平文はメモリのみ・絶対永続化禁止） */
  private readonly summarySession = new MoneyKeeperSummarySession();
  moneyKeeperEnvelope = $state<AnkredEncryptedSummaryEnvelopeV1 | null>(
    this.summarySession.getEnvelope(),
  );
  moneyKeeperSummary = $state<MoneyKeeperSummaryPayloadV1 | null>(null);
  moneyKeeperPassphraseInput = $state("");
  moneyKeeperError = $state<string | null>(null);
  moneyKeeperDecrypting = $state(false);

  /** 登録済み ank.red パスキー公開メタ情報 */
  registeredPasskey = $state<AnkredPasskeyMeta | null>(loadSavedPasskeyMeta());

  // UI へ直接生データを漏洩させないため private で保持し、必ずフィルタ通過後の $derived のみ公開する
  private rawItems = $state<UnirkItem[]>([]);
  private rawTags = $state<UnirkTag[]>([]);
  private rawContexts = $state<UnirkContext[]>([]);
  settings = $state<UnirkSettings>({
    ...DEFAULT_SETTINGS,
    workModeEnabled: readWorkModeCache(),
  });

  private statusTimerId: ReturnType<typeof setTimeout> | null = null;
  private pinLockoutTimerId: ReturnType<typeof setInterval> | null = null;
  private initPromise: Promise<void> | null = null;
  private workModeChangedDuringInit = false;

  /** 仕事モード状態のエイリアス（テンプレート参照用） */
  get workMode(): boolean {
    return this.workModeEnabled;
  }

  /** 現在の仕事モードで表示可能なコンテキスト一覧 */
  visibleContexts = $derived.by<UnirkContext[]>(() =>
    filterVisibleContexts(this.rawContexts, this.workModeEnabled),
  );

  /** 現在の仕事モードで表示可能なタグ一覧 */
  visibleTags = $derived.by<UnirkTag[]>(() =>
    filterVisibleTags(this.rawTags, this.workModeEnabled),
  );

  /** 現在の仕事モードで表示可能なアイテム一覧 */
  visibleItems = $derived.by<UnirkItem[]>(() =>
    filterVisibleItems(
      this.rawItems,
      this.rawTags,
      this.rawContexts,
      this.workModeEnabled,
    ),
  );

  /** 仕事モード ON 中に非 work タグ選択が残らないよう正規化されたタグ ID */
  effectiveTagId = $derived.by<string | null>(() => {
    if (!this.selectedTagId) {
      return null;
    }
    return this.visibleTags.some((t) => t.id === this.selectedTagId)
      ? this.selectedTagId
      : null;
  });

  /** 仕事モード ON 中に非 isWorkSafe コンテキスト選択が残らないよう正規化されたコンテキスト ID */
  effectiveContextId = $derived.by<string | null>(() => {
    if (!this.selectedContextId) {
      return null;
    }
    return this.visibleContexts.some((c) => c.id === this.selectedContextId)
      ? this.selectedContextId
      : null;
  });

  /** 検索・種別・タグ・コンテキスト絞込適用済みの一覧アイテム */
  filteredItems = $derived.by<UnirkItem[]>(() =>
    searchVisibleItems(
      this.rawItems,
      this.rawTags,
      this.rawContexts,
      this.workModeEnabled,
      {
        query: this.searchQuery,
        kind: this.selectedKind,
        tagId: this.effectiveTagId,
        contextId: this.effectiveContextId,
        includeArchived: this.includeArchived,
      },
    ),
  );

  /** ダッシュボードサマリー（仕事モード時は可視分のみ集計、日付跨ぎ連動） */
  dashboardSummary = $derived.by<DashboardSummary>(() =>
    buildDashboardSummary(
      this.rawItems,
      this.rawTags,
      this.rawContexts,
      this.workModeEnabled,
      this.todayIso,
    ),
  );

  /** 期限通知一覧 */
  dueAlerts = $derived.by<DueAlertItem[]>(
    () => this.dashboardSummary.dueAlerts,
  );

  /** ピン留め済み可視アイテム一覧 */
  pinnedItems = $derived.by<UnirkItem[]>(() =>
    this.visibleItems
      .filter((item) => item.pinned && !item.archived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  );

  /** 仕事モード保護中かつデータ存在有無（バックアップ等案内用） */
  canExportBackup = $derived(!this.workModeEnabled);

  /** 仕事モード解除保護が有効かつ認証方式が 1 つ以上設定済みか */
  workModeUnlockProtected = $derived(
    isWorkModeUnlockProtected(this.settings.workModeUnlock),
  );

  /** 仕事モード解除で PIN 認証が利用可能か */
  canUnlockWithPin = $derived(
    hasConfiguredWorkModePin(this.settings.workModeUnlock),
  );

  /** 仕事モード解除でパスキー認証が利用可能か */
  canUnlockWithPasskey = $derived(
    hasConfiguredWorkModePasskey(this.settings.workModeUnlock),
  );

  /** 仕事モード解除 PIN ロックアウトの残り秒数（0 なら未ロック） */
  pinLockoutRemainingSeconds = $derived(
    getWorkModePinLockoutRemainingSeconds(
      this.pinLockout,
      this.pinLockoutNowMs,
    ),
  );

  /** 仕事モード解除 PIN が現在ロックアウト中か */
  isPinLockedOut = $derived(this.pinLockoutRemainingSeconds > 0);

  /**
   * IndexedDB から初期データを読み込み、テーマと同期キャッシュを整合させる
   */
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
      const resolvedWorkMode = this.workModeChangedDuringInit
        ? this.workModeEnabled
        : hasCachedFlag
          ? readWorkModeCache()
          : loaded.settings.workModeEnabled;

      if (!hasCachedFlag && !this.workModeChangedDuringInit) {
        writeWorkModeCache(resolvedWorkMode);
      }

      const mergedSettings: UnirkSettings = {
        ...loaded.settings,
        themeColor: sanitizeHexColor(loaded.settings.themeColor),
        workModeEnabled: resolvedWorkMode,
      };

      this.rawContexts = loaded.contexts;
      this.rawTags = loaded.tags;
      this.rawItems = loaded.items;
      this.settings = mergedSettings;
      this.pinLockout = loaded.pinLockout;
      this.syncPinLockoutTimer();
      this.workModeEnabled = resolvedWorkMode;
      this.selectedContextId = mergedSettings.activeContextId;
      this.todayIso = formatLocalDateIso();

      if (resolvedWorkMode) {
        this.wipeSensitiveUiAndMemoryBuffers();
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

  /**
   * DB 書込前に初期化完了を保証する（未完了レースを防止）
   */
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

  /**
   * 仕事モード ON 時に検索語・バックアップ生 JSON・復号済み E2EE サマリー・エディタ等を即座にゼロクリアする
   */
  private wipeSensitiveUiAndMemoryBuffers(): void {
    this.searchQuery = "";
    this.backupJsonText = "";

    this.summarySession.handleWorkModeChange(true);
    this.moneyKeeperSummary = null;
    this.moneyKeeperPassphraseInput = "";
    this.moneyKeeperError = null;

    this.editorOpen = false;
    this.editingItem = null;
    this.editorErrorMessage = null;

    this.unlockDialogOpen = false;
    this.unlockPinInput = "";
    this.unlockErrorMessage = null;

    if (
      this.selectedTagId &&
      !this.visibleTags.some((t) => t.id === this.selectedTagId)
    ) {
      this.selectedTagId = null;
    }
    if (
      this.selectedContextId &&
      !this.visibleContexts.some((c) => c.id === this.selectedContextId)
    ) {
      this.selectedContextId = null;
    }
  }

  /**
   * 仕事モードを即座に切り替える（localStorage へ同期書込＋非同期 DB 保存）
   */
  async setWorkMode(enabled: boolean): Promise<void> {
    if (!this.initialized) {
      this.workModeChangedDuringInit = true;
    }
    writeWorkModeCache(enabled);
    this.workModeEnabled = enabled;
    this.settings = { ...this.settings, workModeEnabled: enabled };

    if (enabled) {
      this.wipeSensitiveUiAndMemoryBuffers();
    } else {
      this.summarySession.handleWorkModeChange(false);
    }

    this.notifyStatus(
      enabled
        ? "仕事モードを ON にしました（私的データを完全保護中）"
        : "仕事モードを OFF にしました（すべてのデータを表示中）",
    );

    if (this.initialized) {
      try {
        await saveSettings($state.snapshot(this.settings));
      } catch {
        // キャッシュには反映済み
      }
    }
  }

  /**
   * UI・ショートカットからの仕事モード変更要求を処理する
   *
   * 仕事モード ON（緊急秘匿）は認証なしで即座に発動し、
   * 仕事モード OFF（解除）のみ解除保護が有効な場合に確認モーダルを表示する。
   */
  async requestWorkModeChange(enabled: boolean): Promise<void> {
    if (enabled) {
      await this.setWorkMode(true);
      return;
    }
    if (!this.workModeEnabled) {
      return;
    }
    if (this.workModeUnlockProtected) {
      if (this.initialized) {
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

  /** UI・ショートカットからの仕事モードトグル要求 */
  async requestToggleWorkMode(): Promise<void> {
    await this.requestWorkModeChange(!this.workModeEnabled);
  }

  /** 仕事モードをトグルする（既存互換エイリアス） */
  async toggleWorkMode(): Promise<void> {
    await this.requestToggleWorkMode();
  }

  /** 仕事モード解除モーダルを閉じる */
  closeUnlockDialog(): void {
    this.unlockDialogOpen = false;
    this.unlockPinInput = "";
    this.unlockErrorMessage = null;
  }

  private stopPinLockoutTimer(): void {
    if (this.pinLockoutTimerId !== null) {
      clearInterval(this.pinLockoutTimerId);
      this.pinLockoutTimerId = null;
    }
  }

  private syncPinLockoutTimer(): void {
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

  private async resetPinLockoutState(): Promise<void> {
    this.pinLockout = resetWorkModePinLockout();
    this.syncPinLockoutTimer();
    if (this.initialized) {
      try {
        await clearWorkModePinLockout();
      } catch {
        // 永続化クリア失敗時もメモリ上はリセット済み
      }
    }
  }

  /** PIN で仕事モードを解除する（5 回連続失敗で 60 秒ロックアウト・IndexedDB 永続化） */
  async unlockWorkModeWithPin(pin: string): Promise<boolean> {
    if (this.unlockBusy) {
      return false;
    }
    if (!this.canUnlockWithPin) {
      this.unlockErrorMessage = "PIN 解除は設定されていません。";
      return false;
    }

    const checkNowMs = Date.now();
    if (this.initialized) {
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
      const ok = await verifyWorkModePin(pin, this.settings.workModeUnlock);
      if (!ok) {
        const failure = recordWorkModePinFailure(this.pinLockout, Date.now());
        this.pinLockout = failure.state;
        this.syncPinLockoutTimer();
        if (this.initialized) {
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
  async unlockWorkModeWithPasskey(): Promise<boolean> {
    if (this.unlockBusy) {
      return false;
    }
    const config = this.settings.workModeUnlock;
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

  /**
   * 別タブの `localStorage` 変更イベントを即時同期する
   *
   * 他タブで仕事モードが ON になった場合、本タブでも即座に秘匿化・復号サマリー破棄を行う。
   */
  handleStorageEvent(event: StorageEvent): void {
    if (event.key === WORK_MODE_STORAGE_KEY) {
      const nextEnabled = event.newValue === "1";
      this.workModeEnabled = nextEnabled;
      this.settings = { ...this.settings, workModeEnabled: nextEnabled };
      if (nextEnabled) {
        this.wipeSensitiveUiAndMemoryBuffers();
      } else {
        this.summarySession.handleWorkModeChange(false);
      }
      return;
    }

    if (event.key === MK_SUMMARY_ENVELOPE_STORAGE_KEY) {
      this.moneyKeeperEnvelope =
        this.summarySession.reloadEnvelopeFromStorage();
      this.moneyKeeperSummary = null;
      this.moneyKeeperPassphraseInput = "";
      this.moneyKeeperError = null;
    }
  }

  /** 日付跨ぎ時にローカル日付を更新し、期限通知とサブスク次回請求日を再評価する */
  refreshTodayIso(): void {
    const current = formatLocalDateIso();
    if (current !== this.todayIso) {
      this.todayIso = current;
    }
  }

  /** 画面を切り替える */
  navigateTo(view: AppView, kindFilter?: ItemKind | "all"): void {
    runViewTransition(
      () => {
        this.activeView = view;
        if (kindFilter !== undefined) {
          this.selectedKind = kindFilter;
        }
      },
      { reduceMotion: this.settings.reducedMotion },
    );
  }

  /** 新規作成モーダルを開く */
  openCreateDialog(kind: ItemKind = "todo"): void {
    this.editingItem = null;
    this.defaultNewKind = kind;
    this.editorErrorMessage = null;
    this.editorOpen = true;
  }

  /** 編集モーダルを開く（仕事モード時は可視アイテムのみ許可） */
  openEditDialog(item: UnirkItem): void {
    if (!this.visibleItems.some((v) => v.id === item.id)) {
      return;
    }
    this.editingItem = item;
    this.defaultNewKind = item.kind;
    this.editorErrorMessage = null;
    this.editorOpen = true;
  }

  /** エディタを閉じ、編集対象およびエラー状態を即座にクリアする */
  closeEditor(): void {
    this.editorOpen = false;
    this.editingItem = null;
    this.editorErrorMessage = null;
  }

  /** エディタからアイテムを新規作成または更新保存する */
  async saveItemFromDraft(draft: ItemDraft): Promise<boolean> {
    if (this.isSaving) {
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
      this.editorErrorMessage = this.errorMessage;
      return false;
    }
    if (!draft.title.trim()) {
      this.editorErrorMessage = "タイトルを入力してください。";
      return false;
    }
    if (
      this.editingItem &&
      !this.visibleItems.some((v) => v.id === this.editingItem?.id)
    ) {
      this.editorErrorMessage =
        "現在のモードではこのアイテムを編集できません。";
      return false;
    }

    const nowIso = new Date().toISOString();
    const allowedTagIds = new Set(this.visibleTags.map((t) => t.id));
    const allowedContextIds = new Set(this.visibleContexts.map((c) => c.id));
    const built = buildItemFromDraft(
      draft,
      this.editingItem,
      nowIso,
      this.workModeEnabled,
      allowedTagIds,
      allowedContextIds,
    );
    if (!built.ok) {
      this.editorErrorMessage = built.error;
      return false;
    }

    this.isSaving = true;
    this.editorErrorMessage = null;
    try {
      const saved = built.item;
      await upsertItem($state.snapshot(saved));
      const existsIndex = this.rawItems.findIndex((i) => i.id === saved.id);
      if (existsIndex >= 0) {
        const next = [...this.rawItems];
        next[existsIndex] = saved;
        this.rawItems = next;
      } else {
        this.rawItems = [saved, ...this.rawItems];
      }

      this.closeEditor();
      this.notifyStatus(
        `${ITEM_KIND_LABELS[saved.kind]}「${saved.title}」を保存しました`,
      );
      return true;
    } catch (err) {
      this.editorErrorMessage = `アイテムの保存に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.isSaving = false;
    }
  }

  /** アイテムを削除する（仕事モード中は非可視 ID への操作を拒否） */
  async removeItem(id: string): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleItems.some((v) => v.id === id)) {
      this.errorMessage = "現在のモードではこのアイテムを削除できません。";
      return;
    }
    try {
      await deleteItemById(id);
      this.rawItems = this.rawItems.filter((item) => item.id !== id);
      this.notifyStatus("アイテムを削除しました");
    } catch (err) {
      this.errorMessage = `アイテムの削除に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** 種別ごとのワンタップ主アクションを切り替える（仕事モード中は非可視 ID を拒否） */
  async togglePrimaryStatus(item: UnirkItem): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleItems.some((v) => v.id === item.id)) {
      return;
    }
    const nowIso = new Date().toISOString();
    let updated: UnirkItem;

    switch (item.kind) {
      case "todo": {
        const nextStatus: TodoStatus =
          item.meta.status === "done" ? "todo" : "done";
        updated = {
          ...item,
          updatedAt: nowIso,
          meta: { ...item.meta, status: nextStatus },
        };
        break;
      }
      case "shopping":
        updated = {
          ...item,
          updatedAt: nowIso,
          meta: { ...item.meta, purchased: !item.meta.purchased },
        };
        break;
      case "subscription":
        updated = {
          ...item,
          updatedAt: nowIso,
          meta: { ...item.meta, active: !item.meta.active },
        };
        break;
      case "place":
        updated = {
          ...item,
          updatedAt: nowIso,
          meta: { ...item.meta, visited: !item.meta.visited },
        };
        break;
      case "idea": {
        const nextIdeaStatus: IdeaStatus =
          item.meta.status === "seed"
            ? "drafting"
            : item.meta.status === "drafting"
              ? "archived"
              : "seed";
        updated = {
          ...item,
          updatedAt: nowIso,
          meta: { ...item.meta, status: nextIdeaStatus },
        };
        break;
      }
    }

    try {
      await upsertItem($state.snapshot(updated));
      this.rawItems = this.rawItems.map((i) =>
        i.id === updated.id ? updated : i,
      );
    } catch (err) {
      this.errorMessage = `ステータス更新に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** ピン留め状態をトグルする（仕事モード中は非可視 ID を拒否） */
  async togglePinned(item: UnirkItem): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleItems.some((v) => v.id === item.id)) {
      return;
    }
    const updated: UnirkItem = {
      ...item,
      pinned: !item.pinned,
      updatedAt: new Date().toISOString(),
    };
    try {
      await upsertItem($state.snapshot(updated));
      this.rawItems = this.rawItems.map((i) =>
        i.id === updated.id ? updated : i,
      );
    } catch (err) {
      this.errorMessage = `ピン留め更新に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** アーカイブ状態をトグルする（仕事モード中は非可視 ID を拒否） */
  async toggleArchived(item: UnirkItem): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleItems.some((v) => v.id === item.id)) {
      return;
    }
    const updated: UnirkItem = {
      ...item,
      archived: !item.archived,
      updatedAt: new Date().toISOString(),
    };
    try {
      await upsertItem($state.snapshot(updated));
      this.rawItems = this.rawItems.map((i) =>
        i.id === updated.id ? updated : i,
      );
    } catch (err) {
      this.errorMessage = `アーカイブ更新に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** タグを追加・保存する（仕事モード中は visibility を "work" に固定、HEX カラー検証済み） */
  async createTag(input: {
    name: string;
    colorHex: string;
    visibility: VisibilityLevel;
  }): Promise<boolean> {
    if (this.isSaving) {
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return false;
    }
    const trimmed = input.name.trim();
    if (!trimmed) {
      this.errorMessage = "タグ名を入力してください。";
      return false;
    }
    const safeColor = sanitizeHexColor(input.colorHex);
    const newTag: UnirkTag = {
      id: createId("tag"),
      name: trimmed,
      colorHex: safeColor,
      visibility: this.workModeEnabled ? "work" : input.visibility,
    };

    this.isSaving = true;
    try {
      await upsertTag($state.snapshot(newTag));
      this.rawTags = [...this.rawTags, newTag];
      this.notifyStatus(`タグ「${newTag.name}」を追加しました`);
      return true;
    } catch (err) {
      this.errorMessage = `タグの追加に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.isSaving = false;
    }
  }

  /**
   * タグを削除し、アイテムからの紐づけも安全に解除する
   *
   * 非仕事タグ削除時は、紐づいていた `visibility: "work"` アイテムを `"personal"` へ自動降格する。
   */
  async removeTag(tagId: string): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleTags.some((t) => t.id === tagId)) {
      this.errorMessage = "現在のモードではこのタグを削除できません。";
      return;
    }
    const deletedTag = this.rawTags.find((t) => t.id === tagId);
    const nowIso = new Date().toISOString();
    try {
      const { demotedItemIds } = await deleteTagAndDetach(
        tagId,
        undefined,
        nowIso,
      );
      this.rawTags = this.rawTags.filter((t) => t.id !== tagId);
      this.rawItems = this.rawItems.map(
        (item) => detachTagFromItemSafely(item, tagId, deletedTag, nowIso).item,
      );
      if (this.selectedTagId === tagId) {
        this.selectedTagId = null;
      }
      this.notifyStatus(
        demotedItemIds.length > 0
          ? `タグを削除しました（保護のため ${demotedItemIds.length} 件の公開範囲を「個人・生活」へ変更）`
          : "タグを削除しました",
      );
    } catch (err) {
      this.errorMessage = `タグの削除に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** コンテキストを追加・保存する（仕事モード中は isWorkSafe を true に固定） */
  async createContext(input: {
    name: string;
    icon: string;
    isWorkSafe: boolean;
  }): Promise<boolean> {
    if (this.isSaving) {
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return false;
    }
    const trimmed = input.name.trim();
    if (!trimmed) {
      this.errorMessage = "コンテキスト名を入力してください。";
      return false;
    }
    const maxOrder = this.rawContexts.reduce(
      (max, c) => Math.max(max, c.sortOrder),
      0,
    );
    const newContext: UnirkContext = {
      id: createId("ctx"),
      name: trimmed,
      icon: input.icon.trim() || "folder",
      isWorkSafe: this.workModeEnabled ? true : input.isWorkSafe,
      sortOrder: maxOrder + 1,
    };

    this.isSaving = true;
    try {
      await upsertContext($state.snapshot(newContext));
      this.rawContexts = [...this.rawContexts, newContext];
      this.notifyStatus(`コンテキスト「${newContext.name}」を追加しました`);
      return true;
    } catch (err) {
      this.errorMessage = `コンテキストの追加に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.isSaving = false;
    }
  }

  /** コンテキストの isWorkSafe 属性を切り替える（仕事モード OFF 時のみ操作可） */
  async toggleContextWorkSafe(ctx: UnirkContext): Promise<void> {
    if (this.workModeEnabled) {
      return;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    const updated: UnirkContext = { ...ctx, isWorkSafe: !ctx.isWorkSafe };
    try {
      await upsertContext($state.snapshot(updated));
      this.rawContexts = this.rawContexts.map((c) =>
        c.id === updated.id ? updated : c,
      );
    } catch (err) {
      this.errorMessage = `コンテキスト設定の更新に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /**
   * コンテキストを削除し、アイテムからの紐づけも安全に解除する
   *
   * 非仕事安全コンテキスト削除時は、紐づいていた `visibility: "work"` アイテムを `"personal"` へ自動降格する。
   */
  async removeContext(contextId: string): Promise<void> {
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleContexts.some((c) => c.id === contextId)) {
      this.errorMessage = "現在のモードではこのコンテキストを削除できません。";
      return;
    }
    const deletedContext = this.rawContexts.find((c) => c.id === contextId);
    const nowIso = new Date().toISOString();
    try {
      const { demotedItemIds } = await deleteContextAndDetach(
        contextId,
        undefined,
        nowIso,
      );
      this.rawContexts = this.rawContexts.filter((c) => c.id !== contextId);
      this.rawItems = this.rawItems.map(
        (item) =>
          detachContextFromItemSafely(item, contextId, deletedContext, nowIso)
            .item,
      );
      if (this.selectedContextId === contextId) {
        this.selectedContextId = null;
      }
      this.notifyStatus(
        demotedItemIds.length > 0
          ? `コンテキストを削除しました（保護のため ${demotedItemIds.length} 件の公開範囲を「個人・生活」へ変更）`
          : "コンテキストを削除しました",
      );
    } catch (err) {
      this.errorMessage = `コンテキストの削除に失敗しました: ${formatErrorMessage(err)}`;
    }
  }

  /** テーマモードを変更または循環させる */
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
    const next: ThemeMode =
      this.settings.themeMode === "system"
        ? "light"
        : this.settings.themeMode === "light"
          ? "dark"
          : "system";
    await this.setThemeMode(next);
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
  // 仕事モード解除保護（PIN / ank.red パスキー）設定操作
  // ===========================================================================

  private getCurrentUnlockConfig(): WorkModeUnlockProtection {
    return {
      ...DEFAULT_WORK_MODE_UNLOCK,
      ...(this.settings.workModeUnlock ?? {}),
    };
  }

  private async persistUnlockConfig(
    nextUnlock: WorkModeUnlockProtection,
  ): Promise<boolean> {
    const nextSettings: UnirkSettings = {
      ...this.settings,
      workModeUnlock: nextUnlock,
    };
    try {
      await saveSettings($state.snapshot(nextSettings));
      this.settings = nextSettings;
      return true;
    } catch (err) {
      this.errorMessage = `解除保護設定の保存に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    }
  }

  /** 仕事モード解除保護の ON/OFF を切り替える（仕事モード OFF 時のみ） */
  async setWorkModeUnlockEnabled(enabled: boolean): Promise<boolean> {
    if (this.workModeEnabled) {
      this.errorMessage = "仕事モード ON 中は解除保護設定を変更できません。";
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return false;
    }
    const current = this.getCurrentUnlockConfig();
    if (
      enabled &&
      !hasConfiguredWorkModePin(current) &&
      !hasConfiguredWorkModePasskey(current)
    ) {
      this.errorMessage =
        "解除保護を有効にするには、先に PIN またはパスキーを登録してください。";
      return false;
    }
    const ok = await this.persistUnlockConfig({ ...current, enabled });
    if (ok) {
      this.notifyStatus(
        enabled
          ? "仕事モード解除保護を ON にしました（OFF 時に認証を要求します）"
          : "仕事モード解除保護を OFF にしました",
      );
    }
    return ok;
  }

  /** 仕事モード解除用 PIN を PBKDF2-HMAC-SHA-256 ハッシュ化して登録する */
  async configureWorkModePin(pin: string): Promise<boolean> {
    if (this.workModeEnabled) {
      this.errorMessage = "仕事モード ON 中は PIN 設定を変更できません。";
      return false;
    }
    if (this.isSaving) {
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return false;
    }
    this.isSaving = true;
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
        this.notifyStatus(
          "仕事モード解除用 PIN を登録し、解除保護を有効にしました",
        );
      }
      return ok;
    } catch (err) {
      this.errorMessage = `PIN の登録に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.isSaving = false;
    }
  }

  /** 仕事モード解除用 PIN を削除する */
  async removeWorkModePin(): Promise<boolean> {
    if (this.workModeEnabled) {
      this.errorMessage = "仕事モード ON 中は PIN 設定を変更できません。";
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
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
      this.notifyStatus("仕事モード解除用 PIN を削除しました");
    }
    return ok;
  }

  /** `ank.red` 共通パスキーを登録（または再利用）して仕事モード解除保護へ紐づける */
  async registerAndEnablePasskeyUnlock(): Promise<boolean> {
    if (this.workModeEnabled) {
      this.errorMessage = "仕事モード ON 中はパスキー設定を変更できません。";
      return false;
    }
    if (!isWebAuthnAvailable()) {
      this.errorMessage =
        "このブラウザは WebAuthn パスキーに対応していません。";
      return false;
    }
    if (this.isSaving) {
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return false;
    }
    this.isSaving = true;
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
        this.notifyStatus(
          `パスキー（${meta.rpId}）を登録し、仕事モード解除保護を有効にしました`,
        );
      }
      return ok;
    } catch (err) {
      this.errorMessage = `パスキー登録に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.isSaving = false;
    }
  }

  /** パスキーによる仕事モード解除保護を無効化する */
  async disablePasskeyUnlock(): Promise<boolean> {
    if (this.workModeEnabled) {
      this.errorMessage = "仕事モード ON 中はパスキー設定を変更できません。";
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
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
      this.notifyStatus("パスキーによる仕事モード解除保護を解除しました");
    }
    return ok;
  }

  // ===========================================================================
  // MoneyKeeper E2EE サマリー受信ブリッジ操作
  // ===========================================================================

  /** `.mk-summary.json` 暗号化封筒を取り込み検証する（暗号化封筒のみ保存・平文非永続） */
  importMoneyKeeperEnvelope(rawJson: string): boolean {
    if (this.workModeEnabled) {
      this.moneyKeeperError =
        "仕事モード ON 中は MoneyKeeper サマリーを取り込めません。";
      return false;
    }
    this.moneyKeeperError = null;
    try {
      const envelope = this.summarySession.importEnvelope(rawJson);
      this.moneyKeeperEnvelope = envelope;
      this.moneyKeeperSummary = null;
      this.moneyKeeperPassphraseInput = "";
      this.notifyStatus(
        "MoneyKeeper 暗号化サマリー封筒を取り込みました（復号して内容を確認できます）",
      );
      return true;
    } catch (err) {
      this.moneyKeeperError = `封筒の取り込みに失敗しました: ${formatErrorMessage(err)}`;
      return false;
    }
  }

  /** リカバリパスフレーズで MoneyKeeper サマリー封筒を復号する */
  async decryptMoneyKeeperWithPassphrase(passphrase: string): Promise<boolean> {
    if (this.workModeEnabled || this.moneyKeeperDecrypting) {
      return false;
    }
    this.moneyKeeperDecrypting = true;
    this.moneyKeeperError = null;
    try {
      const payload =
        await this.summarySession.unlockWithPassphrase(passphrase);
      if (this.workModeEnabled) {
        // 復号待機中に仕事モードが ON になった場合は即座に破棄する
        this.summarySession.handleWorkModeChange(true);
        this.moneyKeeperSummary = null;
        this.moneyKeeperPassphraseInput = "";
        return false;
      }
      this.moneyKeeperSummary = payload;
      this.moneyKeeperPassphraseInput = "";
      return true;
    } catch {
      this.moneyKeeperError =
        "復号に失敗しました。リカバリパスフレーズまたは封筒データをご確認ください。";
      return false;
    } finally {
      this.moneyKeeperDecrypting = false;
    }
  }

  /** `ank.red` パスキー（WebAuthn PRF）で MoneyKeeper サマリー封筒を復号する */
  async decryptMoneyKeeperWithPasskey(): Promise<boolean> {
    if (this.workModeEnabled || this.moneyKeeperDecrypting) {
      return false;
    }
    this.moneyKeeperDecrypting = true;
    this.moneyKeeperError = null;
    try {
      const payload = await this.summarySession.unlockWithWebAuthnPasskey();
      if (this.workModeEnabled) {
        this.summarySession.handleWorkModeChange(true);
        this.moneyKeeperSummary = null;
        return false;
      }
      this.moneyKeeperSummary = payload;
      this.moneyKeeperPassphraseInput = "";
      return true;
    } catch (err) {
      this.moneyKeeperError = formatErrorMessage(err);
      return false;
    } finally {
      this.moneyKeeperDecrypting = false;
    }
  }

  /** 復号済み MoneyKeeper サマリーをメモリから即時破棄して再ロックする */
  lockMoneyKeeperSummary(): void {
    this.summarySession.lock();
    this.moneyKeeperSummary = null;
    this.moneyKeeperPassphraseInput = "";
    this.moneyKeeperError = null;
  }

  /** 保存済み MoneyKeeper 暗号化封筒と復号キャッシュをすべて削除する */
  removeMoneyKeeperEnvelope(): void {
    if (this.workModeEnabled) {
      return;
    }
    this.summarySession.clearEnvelope();
    this.moneyKeeperEnvelope = null;
    this.moneyKeeperSummary = null;
    this.moneyKeeperPassphraseInput = "";
    this.moneyKeeperError = null;
    this.notifyStatus("MoneyKeeper サマリー封筒を削除しました");
  }

  // ===========================================================================
  // JSON バックアップ・デモデータ・全データ消去
  // ===========================================================================

  /** JSON バックアップ文字列を生成する（仕事モード中は保護のため拒否） */
  exportBackupJson(): string | null {
    if (this.workModeEnabled) {
      this.errorMessage =
        "仕事モード ON 中はプライベート情報保護のためバックアップ出力できません。仕事モードを OFF にしてから実行してください。";
      return null;
    }
    const json = serializeBackup({
      items: $state.snapshot(this.rawItems),
      tags: $state.snapshot(this.rawTags),
      contexts: $state.snapshot(this.rawContexts),
      settings: $state.snapshot(this.settings),
    });
    this.backupJsonText = json;
    return json;
  }

  /** JSON 文字列を検証し、アトミック復元を実行する */
  async importBackupJson(rawJson: string): Promise<boolean> {
    if (this.workModeEnabled) {
      this.errorMessage =
        "仕事モード ON 中はデータ復元を実行できません。仕事モードを OFF にしてから実行してください。";
      return false;
    }
    if (this.isSaving) {
      return false;
    }
    if (!(await this.ensureInitializedForWrite())) {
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
      this.rawContexts = result.payload.contexts;
      this.rawTags = result.payload.tags;
      this.rawItems = result.payload.items;
      this.settings = result.payload.settings;
      this.pinLockout = resetWorkModePinLockout();
      this.syncPinLockoutTimer();
      this.workModeEnabled = result.payload.settings.workModeEnabled;
      writeWorkModeCache(this.workModeEnabled);
      this.selectedContextId = result.payload.settings.activeContextId;
      this.selectedTagId = null;
      if (this.workModeEnabled) {
        this.wipeSensitiveUiAndMemoryBuffers();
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

  /** デモサンプルデータを安全にマージ投入する（既存コンテキストの isWorkSafe を保持） */
  async loadDemoSampleData(): Promise<void> {
    if (this.isSaving) {
      return;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    this.isSaving = true;
    try {
      const dataset = createDemoDataset();
      await seedDemoDatasetToDb(dataset);
      const loaded = await initializeAndLoadStore();
      this.rawContexts = loaded.contexts;
      this.rawTags = loaded.tags;
      this.rawItems = loaded.items;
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
    if (this.workModeEnabled) {
      this.errorMessage =
        "仕事モード ON 中は全データ消去を実行できません。仕事モードを OFF にしてから実行してください。";
      return;
    }
    if (this.isSaving) {
      return;
    }
    if (!(await this.ensureInitializedForWrite())) {
      return;
    }
    this.isSaving = true;
    try {
      const reset = await resetAllDataToInitial(false);
      this.rawContexts = reset.contexts;
      this.rawTags = reset.tags;
      this.rawItems = reset.items;
      this.settings = reset.settings;
      this.pinLockout = reset.pinLockout;
      this.syncPinLockoutTimer();
      this.workModeEnabled = false;
      writeWorkModeCache(false);
      this.selectedTagId = null;
      this.selectedContextId = null;
      this.backupJsonText = "";
      this.notifyStatus("すべてのローカルデータを消去しました");
    } catch (err) {
      this.errorMessage = `データ消去に失敗しました: ${formatErrorMessage(err)}`;
    } finally {
      this.isSaving = false;
    }
  }

  /** 指定 ID のタグ情報を可視タグの中から引く */
  getVisibleTag(tagId: string): UnirkTag | undefined {
    return this.visibleTags.find((t) => t.id === tagId);
  }

  /** 指定 ID のコンテキスト情報を可視コンテキストの中から引く */
  getVisibleContext(contextId: string): UnirkContext | undefined {
    return this.visibleContexts.find((c) => c.id === contextId);
  }

  /** エラーメッセージをクリアする */
  clearError(): void {
    this.errorMessage = null;
  }

  /** エディタ内エラーメッセージをクリアする */
  clearEditorError(): void {
    this.editorErrorMessage = null;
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
    ui("mode", modeArg);
    try {
      // 厳格 6 桁 HEX (#RRGGBB) のみ渡し、URL 文字列による BeerCSS 外部フェッチを完全遮断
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
