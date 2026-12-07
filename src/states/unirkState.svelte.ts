import { parseAndValidateBackup, serializeBackup } from "../core/backup.ts";
import {
  deleteContextAndDetach,
  deleteItemById,
  deleteTagAndDetach,
  initializeAndLoadStore,
  resetAllDataToInitial,
  restoreBackupAtomically,
  saveSettings,
  seedDemoDatasetToDb,
  upsertContext,
  upsertItem,
  upsertTag,
} from "../core/db.ts";
import {
  buildDashboardSummary,
  filterVisibleContexts,
  filterVisibleItems,
  filterVisibleTags,
  hasWorkModeCache,
  readWorkModeCache,
  searchVisibleItems,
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
} from "../core/types.ts";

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

function parseOptionalNonNegativeNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return undefined;
  }
  return num;
}

function parseNonNegativeNumber(raw: string, fallback: number): number {
  const parsed = parseOptionalNonNegativeNumber(raw);
  return parsed === undefined ? fallback : parsed;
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
): UnirkItem {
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
      const estimate = parseOptionalNonNegativeNumber(
        draft.todoEstimateMinutes,
      );
      const dueDate = draft.todoDueDate.trim();
      return {
        ...base,
        kind: "todo",
        meta: {
          status: draft.todoStatus,
          priority: draft.todoPriority,
          ...(dueDate ? { dueDate } : {}),
          ...(estimate !== undefined ? { estimateMinutes: estimate } : {}),
        },
      };
    }
    case "shopping": {
      const estimatedPrice = parseOptionalNonNegativeNumber(
        draft.shoppingEstimatedPriceYen,
      );
      const unit = draft.shoppingUnit.trim();
      const storeName = draft.shoppingStoreName.trim();
      return {
        ...base,
        kind: "shopping",
        meta: {
          purchased: draft.shoppingPurchased,
          quantity: parseNonNegativeNumber(draft.shoppingQuantity, 1),
          ...(unit ? { unit } : {}),
          ...(estimatedPrice !== undefined
            ? { estimatedPriceYen: estimatedPrice }
            : {}),
          ...(storeName ? { storeName } : {}),
        },
      };
    }
    case "subscription": {
      const nextBillingDate = draft.subNextBillingDate.trim();
      const paymentMethod = draft.subPaymentMethod.trim();
      const cancelUrl = draft.subCancelUrl.trim();
      return {
        ...base,
        kind: "subscription",
        meta: {
          active: draft.subActive,
          amountYen: parseNonNegativeNumber(draft.subAmountYen, 0),
          billingCycle: draft.subBillingCycle,
          ...(nextBillingDate ? { nextBillingDate } : {}),
          ...(paymentMethod ? { paymentMethod } : {}),
          ...(cancelUrl ? { cancelUrl } : {}),
        },
      };
    }
    case "place": {
      const area = draft.placeArea.trim();
      const addressOrUrl = draft.placeAddressOrUrl.trim();
      const budgetNote = draft.placeBudgetNote.trim();
      const rawRating = parseOptionalNonNegativeNumber(draft.placeRating);
      const rating =
        rawRating !== undefined
          ? Math.min(5, Math.max(0, rawRating))
          : undefined;
      return {
        ...base,
        kind: "place",
        meta: {
          visited: draft.placeVisited,
          ...(area ? { area } : {}),
          ...(addressOrUrl ? { addressOrUrl } : {}),
          ...(rating !== undefined ? { rating } : {}),
          ...(budgetNote ? { budgetNote } : {}),
        },
      };
    }
    case "idea": {
      const category = draft.ideaCategory.trim();
      return {
        ...base,
        kind: "idea",
        meta: {
          status: draft.ideaStatus,
          ...(category ? { category } : {}),
        },
      };
    }
  }
}

/**
 * UNIRK のアプリケーション全体状態（仕事モード Privacy Filter を中核に統合）
 */
export class UnirkState {
  // 初期描画より前に localStorage から同期判定し、リロード時の私物チラつきをゼロにする
  workModeEnabled = $state<boolean>(readWorkModeCache());
  initialized = $state(false);
  loading = $state(true);
  errorMessage = $state<string | null>(null);
  statusMessage = $state<string | null>(null);

  activeView = $state<AppView>("dashboard");
  selectedKind = $state<ItemKind | "all">("all");
  searchQuery = $state("");
  selectedTagId = $state<string | null>(null);
  selectedContextId = $state<string | null>(null);
  includeArchived = $state(false);

  editorOpen = $state(false);
  editingItem = $state<UnirkItem | null>(null);
  defaultNewKind = $state<ItemKind>("todo");

  // UI へ直接生データを漏洩させないため private で保持し、必ずフィルタ通過後の $derived のみ公開する
  private rawItems = $state<UnirkItem[]>([]);
  private rawTags = $state<UnirkTag[]>([]);
  private rawContexts = $state<UnirkContext[]>([]);
  settings = $state<UnirkSettings>({
    ...DEFAULT_SETTINGS,
    workModeEnabled: readWorkModeCache(),
  });

  private statusTimerId: ReturnType<typeof setTimeout> | null = null;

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

  /** ダッシュボードサマリー（仕事モード時は可視分のみ集計） */
  dashboardSummary = $derived.by<DashboardSummary>(() =>
    buildDashboardSummary(
      this.rawItems,
      this.rawTags,
      this.rawContexts,
      this.workModeEnabled,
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

  /**
   * IndexedDB から初期データを読み込み、テーマと同期キャッシュを整合させる
   */
  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.loading = true;
    this.errorMessage = null;

    try {
      const loaded = await initializeAndLoadStore();

      const hasCachedFlag = hasWorkModeCache();
      const resolvedWorkMode = hasCachedFlag
        ? readWorkModeCache()
        : loaded.settings.workModeEnabled;

      if (!hasCachedFlag) {
        writeWorkModeCache(resolvedWorkMode);
      }

      const mergedSettings: UnirkSettings = {
        ...loaded.settings,
        workModeEnabled: resolvedWorkMode,
      };

      this.rawContexts = loaded.contexts;
      this.rawTags = loaded.tags;
      this.rawItems = loaded.items;
      this.settings = mergedSettings;
      this.workModeEnabled = resolvedWorkMode;
      this.selectedContextId = mergedSettings.activeContextId;

      if (loaded.settings.workModeEnabled !== resolvedWorkMode) {
        await saveSettings(mergedSettings);
      }

      await this.applyThemeToDom();
      this.initialized = true;
    } catch (err) {
      this.errorMessage = `ローカルデータベースの初期化に失敗しました: ${
        err instanceof Error ? err.message : String(err)
      }`;
    } finally {
      this.loading = false;
    }
  }

  /**
   * 仕事モードを即座に切り替える（localStorage へ同期書込＋非同期 DB 保存）
   */
  async setWorkMode(enabled: boolean): Promise<void> {
    writeWorkModeCache(enabled);
    this.workModeEnabled = enabled;
    this.settings = { ...this.settings, workModeEnabled: enabled };

    if (enabled) {
      // 仕事モード ON 化時に非公開コンテキスト／タグ／編集中エディタが露出しないよう即座に整理する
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
      if (this.editorOpen) {
        this.editorOpen = false;
        this.editingItem = null;
      }
    }

    this.notifyStatus(
      enabled
        ? "仕事モードを ON にしました（私的データを完全保護中）"
        : "仕事モードを OFF にしました（すべてのデータを表示中）",
    );

    try {
      await saveSettings(this.settings);
    } catch {
      // キャッシュには反映済み
    }
  }

  /** 仕事モードをトグルする */
  async toggleWorkMode(): Promise<void> {
    await this.setWorkMode(!this.workModeEnabled);
  }

  /** 画面を切り替える */
  navigateTo(view: AppView, kindFilter?: ItemKind | "all"): void {
    this.activeView = view;
    if (kindFilter !== undefined) {
      this.selectedKind = kindFilter;
    }
  }

  /** 新規作成モーダルを開く */
  openCreateDialog(kind: ItemKind = "todo"): void {
    this.editingItem = null;
    this.defaultNewKind = kind;
    this.editorOpen = true;
  }

  /** 編集モーダルを開く（仕事モード時は可視アイテムのみ許可） */
  openEditDialog(item: UnirkItem): void {
    if (!this.visibleItems.some((v) => v.id === item.id)) {
      return;
    }
    this.editingItem = item;
    this.defaultNewKind = item.kind;
    this.editorOpen = true;
  }

  /** エディタを閉じる */
  closeEditor(): void {
    this.editorOpen = false;
    this.editingItem = null;
  }

  /** エディタからアイテムを新規作成または更新保存する */
  async saveItemFromDraft(draft: ItemDraft): Promise<boolean> {
    if (!draft.title.trim()) {
      this.errorMessage = "タイトルを入力してください。";
      return false;
    }

    const nowIso = new Date().toISOString();
    const allowedTagIds = new Set(this.visibleTags.map((t) => t.id));
    const allowedContextIds = new Set(this.visibleContexts.map((c) => c.id));
    const saved = buildItemFromDraft(
      draft,
      this.editingItem,
      nowIso,
      this.workModeEnabled,
      allowedTagIds,
      allowedContextIds,
    );

    await upsertItem(saved);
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
  }

  /** アイテムを削除する */
  async removeItem(id: string): Promise<void> {
    await deleteItemById(id);
    this.rawItems = this.rawItems.filter((item) => item.id !== id);
    this.notifyStatus("アイテムを削除しました");
  }

  /** 種別ごとのワンタップ主アクション（完了・購入済・有効/停止・訪問済・ステータス進捗）を切り替える */
  async togglePrimaryStatus(item: UnirkItem): Promise<void> {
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

    await upsertItem(updated);
    this.rawItems = this.rawItems.map((i) =>
      i.id === updated.id ? updated : i,
    );
  }

  /** ピン留め状態をトグルする */
  async togglePinned(item: UnirkItem): Promise<void> {
    const updated: UnirkItem = {
      ...item,
      pinned: !item.pinned,
      updatedAt: new Date().toISOString(),
    };
    await upsertItem(updated);
    this.rawItems = this.rawItems.map((i) =>
      i.id === updated.id ? updated : i,
    );
  }

  /** アーカイブ状態をトグルする */
  async toggleArchived(item: UnirkItem): Promise<void> {
    const updated: UnirkItem = {
      ...item,
      archived: !item.archived,
      updatedAt: new Date().toISOString(),
    };
    await upsertItem(updated);
    this.rawItems = this.rawItems.map((i) =>
      i.id === updated.id ? updated : i,
    );
  }

  /** タグを追加・保存する（仕事モード中は visibility を "work" に固定） */
  async createTag(input: {
    name: string;
    colorHex: string;
    visibility: VisibilityLevel;
  }): Promise<boolean> {
    const trimmed = input.name.trim();
    if (!trimmed) {
      this.errorMessage = "タグ名を入力してください。";
      return false;
    }
    const newTag: UnirkTag = {
      id: createId("tag"),
      name: trimmed,
      colorHex: input.colorHex || "#3b5ba9",
      visibility: this.workModeEnabled ? "work" : input.visibility,
    };
    await upsertTag(newTag);
    this.rawTags = [...this.rawTags, newTag];
    this.notifyStatus(`タグ「${newTag.name}」を追加しました`);
    return true;
  }

  /** タグを削除し、アイテムからの紐づけも解除する */
  async removeTag(tagId: string): Promise<void> {
    await deleteTagAndDetach(tagId);
    this.rawTags = this.rawTags.filter((t) => t.id !== tagId);
    this.rawItems = this.rawItems.map((item) => ({
      ...item,
      tags: item.tags.filter((id) => id !== tagId),
    }));
    if (this.selectedTagId === tagId) {
      this.selectedTagId = null;
    }
    this.notifyStatus("タグを削除しました");
  }

  /** コンテキストを追加・保存する（仕事モード中は isWorkSafe を true に固定） */
  async createContext(input: {
    name: string;
    icon: string;
    isWorkSafe: boolean;
  }): Promise<boolean> {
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
    await upsertContext(newContext);
    this.rawContexts = [...this.rawContexts, newContext];
    this.notifyStatus(`コンテキスト「${newContext.name}」を追加しました`);
    return true;
  }

  /** コンテキストの isWorkSafe 属性を切り替える（仕事モード OFF 時のみ操作可） */
  async toggleContextWorkSafe(ctx: UnirkContext): Promise<void> {
    if (this.workModeEnabled) {
      return;
    }
    const updated: UnirkContext = { ...ctx, isWorkSafe: !ctx.isWorkSafe };
    await upsertContext(updated);
    this.rawContexts = this.rawContexts.map((c) =>
      c.id === updated.id ? updated : c,
    );
  }

  /** コンテキストを削除し、アイテムからの紐づけも解除する */
  async removeContext(contextId: string): Promise<void> {
    await deleteContextAndDetach(contextId);
    this.rawContexts = this.rawContexts.filter((c) => c.id !== contextId);
    this.rawItems = this.rawItems.map((item) => ({
      ...item,
      contextIds: item.contextIds.filter((id) => id !== contextId),
    }));
    if (this.selectedContextId === contextId) {
      this.selectedContextId = null;
    }
    this.notifyStatus("コンテキストを削除しました");
  }

  /** テーマモードを変更または循環させる */
  async setThemeMode(mode: ThemeMode): Promise<void> {
    this.settings = { ...this.settings, themeMode: mode };
    await saveSettings(this.settings);
    await this.applyThemeToDom();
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

  /** アクセントカラーを変更する */
  async setThemeColor(colorHex: string): Promise<void> {
    this.settings = { ...this.settings, themeColor: colorHex };
    await saveSettings(this.settings);
    await this.applyThemeToDom();
  }

  /** モーション軽減設定を更新する */
  async setReducedMotion(enabled: boolean): Promise<void> {
    this.settings = { ...this.settings, reducedMotion: enabled };
    await saveSettings(this.settings);
    await this.applyThemeToDom();
  }

  /** JSON バックアップ文字列を生成する（仕事モード中は保護のため拒否） */
  exportBackupJson(): string | null {
    if (this.workModeEnabled) {
      this.errorMessage =
        "仕事モード ON 中はプライベート情報保護のためバックアップ出力できません。仕事モードを OFF にしてから実行してください。";
      return null;
    }
    return serializeBackup({
      items: this.rawItems,
      tags: this.rawTags,
      contexts: this.rawContexts,
      settings: this.settings,
    });
  }

  /** JSON 文字列を検証し、アトミック復元を実行する */
  async importBackupJson(rawJson: string): Promise<boolean> {
    if (this.workModeEnabled) {
      this.errorMessage =
        "仕事モード ON 中はデータ復元を実行できません。仕事モードを OFF にしてから実行してください。";
      return false;
    }
    const result = parseAndValidateBackup(rawJson);
    if (!result.ok) {
      this.errorMessage = `復元に失敗しました: ${result.error}`;
      return false;
    }

    await restoreBackupAtomically(result.payload);
    this.rawContexts = result.payload.contexts;
    this.rawTags = result.payload.tags;
    this.rawItems = result.payload.items;
    this.settings = result.payload.settings;
    this.workModeEnabled = result.payload.settings.workModeEnabled;
    writeWorkModeCache(this.workModeEnabled);
    this.selectedContextId = result.payload.settings.activeContextId;
    this.selectedTagId = null;
    await this.applyThemeToDom();
    this.notifyStatus(
      `バックアップを復元しました（${result.payload.items.length} 件のアイテム）`,
    );
    return true;
  }

  /** デモサンプルデータを投入する */
  async loadDemoSampleData(): Promise<void> {
    const dataset = createDemoDataset();
    await seedDemoDatasetToDb(dataset);
    const loaded = await initializeAndLoadStore();
    this.rawContexts = loaded.contexts;
    this.rawTags = loaded.tags;
    this.rawItems = loaded.items;
    this.notifyStatus(
      "デモサンプルデータを投入しました（仕事モードの切替をお試しください）",
    );
  }

  /** 全データを消去し初期状態へ戻す */
  async clearAllData(): Promise<void> {
    if (this.workModeEnabled) {
      this.errorMessage =
        "仕事モード ON 中は全データ消去を実行できません。仕事モードを OFF にしてから実行してください。";
      return;
    }
    const reset = await resetAllDataToInitial(false);
    this.rawContexts = reset.contexts;
    this.rawTags = reset.tags;
    this.rawItems = reset.items;
    this.settings = reset.settings;
    this.workModeEnabled = false;
    writeWorkModeCache(false);
    this.selectedTagId = null;
    this.selectedContextId = null;
    this.notifyStatus("すべてのローカルデータを消去しました");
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
    const modeArg =
      this.settings.themeMode === "system" ? "auto" : this.settings.themeMode;
    ui("mode", modeArg);
    try {
      await ui("theme", this.settings.themeColor);
    } catch {
      // material-dynamic-colors 未初期化環境でのフォールバック
    }
    document.documentElement.classList.toggle(
      "reduced-motion",
      this.settings.reducedMotion,
    );
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", this.settings.themeColor);
    }
  }
}

export const unirkState = new UnirkState();
