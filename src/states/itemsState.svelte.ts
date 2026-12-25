/** アイテム・タグ・コンテキストの状態管理・検索絞込・エディタ開閉スライス */

import {
  deleteContextAndDetach,
  deleteItemById,
  deleteTagAndDetach,
  upsertContext,
  upsertItem,
  upsertTag,
} from "../core/db.ts";
import { buildItemFromDraft } from "../core/itemDraft.ts";
import type { ItemDraft } from "../core/itemDraft.ts";
import {
  buildDashboardSummary,
  detachContextFromItemSafely,
  detachTagFromItemSafely,
  filterVisibleContexts,
  filterVisibleItems,
  filterVisibleTags,
  formatLocalDateIso,
  searchVisibleItems,
} from "../core/privacyFilter.ts";
import { ITEM_KIND_LABELS } from "../core/types.ts";
import type {
  DashboardSummary,
  DueAlertItem,
  IdeaStatus,
  ItemKind,
  TodoStatus,
  UnirkContext,
  UnirkItem,
  UnirkTag,
  VisibilityLevel,
} from "../core/types.ts";
import { sanitizeHexColor } from "../core/validation.ts";

function createId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** アイテムスライスが親ストアへ委譲するコールバック契約 */
export interface ItemsStateHost {
  isWorkModeEnabled: () => boolean;
  ensureInitializedForWrite: () => Promise<boolean>;
  getErrorMessage: () => string | null;
  setError: (msg: string | null) => void;
  notifyStatus: (msg: string) => void;
  isSaving: () => boolean;
  setSaving: (saving: boolean) => void;
}

/** アイテム・タグ・コンテキストの CRUD とフィルタ済みリアクティブ値を提供するスライス */
export class ItemsState {
  selectedKind = $state<ItemKind | "all">("all");
  searchQuery = $state("");
  selectedTagId = $state<string | null>(null);
  selectedContextId = $state<string | null>(null);
  includeArchived = $state(false);
  todayIso = $state<string>(formatLocalDateIso());

  editorOpen = $state(false);
  editingItem = $state<UnirkItem | null>(null);
  defaultNewKind = $state<ItemKind>("todo");
  editorErrorMessage = $state<string | null>(null);

  // UI へ直接生データを漏洩させないため private で保持し、必ずフィルタ通過後の $derived のみ公開する
  private rawItems = $state<UnirkItem[]>([]);
  private rawTags = $state<UnirkTag[]>([]);
  private rawContexts = $state<UnirkContext[]>([]);
  private readonly host: ItemsStateHost;

  constructor(host: ItemsStateHost) {
    this.host = host;
  }

  /** 現在の仕事モードで表示可能なコンテキスト一覧 */
  visibleContexts = $derived.by<UnirkContext[]>(() =>
    filterVisibleContexts(this.rawContexts, this.host.isWorkModeEnabled()),
  );

  /** 現在の仕事モードで表示可能なタグ一覧 */
  visibleTags = $derived.by<UnirkTag[]>(() =>
    filterVisibleTags(this.rawTags, this.host.isWorkModeEnabled()),
  );

  /** 現在の仕事モードで表示可能なアイテム一覧 */
  visibleItems = $derived.by<UnirkItem[]>(() =>
    filterVisibleItems(
      this.rawItems,
      this.rawTags,
      this.rawContexts,
      this.host.isWorkModeEnabled(),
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
      {
        tags: this.rawTags,
        contexts: this.rawContexts,
        workModeEnabled: this.host.isWorkModeEnabled(),
      },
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
      {
        tags: this.rawTags,
        contexts: this.rawContexts,
        workModeEnabled: this.host.isWorkModeEnabled(),
      },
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

  /** ストア読込結果を反映する */
  setRecords(
    items: UnirkItem[],
    tags: UnirkTag[],
    contexts: UnirkContext[],
  ): void {
    this.rawItems = items;
    this.rawTags = tags;
    this.rawContexts = contexts;
  }

  /** バックアップシリアライズ用に生データのスナップショットを返す（仕事モード OFF 確認済み前提） */
  snapshotRawRecords(): {
    items: UnirkItem[];
    tags: UnirkTag[];
    contexts: UnirkContext[];
  } {
    return {
      items: $state.snapshot(this.rawItems),
      tags: $state.snapshot(this.rawTags),
      contexts: $state.snapshot(this.rawContexts),
    };
  }

  /** 仕事モード ON 時に検索語・エディタ・非安全フィルタ選択を即座に破棄する */
  wipeSensitiveBuffers(): void {
    this.searchQuery = "";
    this.editorOpen = false;
    this.editingItem = null;
    this.editorErrorMessage = null;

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

  /** 日付跨ぎ時にローカル日付を更新する */
  refreshTodayIso(): void {
    const current = formatLocalDateIso();
    if (current !== this.todayIso) {
      this.todayIso = current;
    }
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

  /** エディタ内エラーメッセージをクリアする */
  clearEditorError(): void {
    this.editorErrorMessage = null;
  }

  /** エディタからアイテムを新規作成または更新保存する */
  async saveItemFromDraft(draft: ItemDraft): Promise<boolean> {
    if (this.host.isSaving()) {
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      this.editorErrorMessage = this.host.getErrorMessage();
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
    const built = buildItemFromDraft(draft, {
      existing: this.editingItem,
      nowIso,
      workModeEnabled: this.host.isWorkModeEnabled(),
      allowedTagIds,
      allowedContextIds,
    });
    if (!built.ok) {
      this.editorErrorMessage = built.error;
      return false;
    }

    this.host.setSaving(true);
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
      this.host.notifyStatus(
        `${ITEM_KIND_LABELS[saved.kind]}「${saved.title}」を保存しました`,
      );
      return true;
    } catch (err) {
      this.editorErrorMessage = `アイテムの保存に失敗しました: ${formatErrorMessage(err)}`;
      return false;
    } finally {
      this.host.setSaving(false);
    }
  }

  /** アイテムを削除する（仕事モード中は非可視 ID への操作を拒否） */
  async removeItem(id: string): Promise<void> {
    if (!(await this.host.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleItems.some((v) => v.id === id)) {
      this.host.setError("現在のモードではこのアイテムを削除できません。");
      return;
    }
    try {
      await deleteItemById(id);
      this.rawItems = this.rawItems.filter((item) => item.id !== id);
      this.host.notifyStatus("アイテムを削除しました");
    } catch (err) {
      this.host.setError(
        `アイテムの削除に失敗しました: ${formatErrorMessage(err)}`,
      );
    }
  }

  /** 種別ごとのワンタップ主アクションを切り替える（仕事モード中は非可視 ID を拒否） */
  async togglePrimaryStatus(item: UnirkItem): Promise<void> {
    if (!(await this.host.ensureInitializedForWrite())) {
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
      this.host.setError(
        `ステータス更新に失敗しました: ${formatErrorMessage(err)}`,
      );
    }
  }

  /** ピン留め状態をトグルする（仕事モード中は非可視 ID を拒否） */
  async togglePinned(item: UnirkItem): Promise<void> {
    if (!(await this.host.ensureInitializedForWrite())) {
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
      this.host.setError(
        `ピン留め更新に失敗しました: ${formatErrorMessage(err)}`,
      );
    }
  }

  /** アーカイブ状態をトグルする（仕事モード中は非可視 ID を拒否） */
  async toggleArchived(item: UnirkItem): Promise<void> {
    if (!(await this.host.ensureInitializedForWrite())) {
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
      this.host.setError(
        `アーカイブ更新に失敗しました: ${formatErrorMessage(err)}`,
      );
    }
  }

  /** タグを追加・保存する（仕事モード中は visibility を "work" に固定、HEX カラー検証済み） */
  async createTag(input: {
    name: string;
    colorHex: string;
    visibility: VisibilityLevel;
  }): Promise<boolean> {
    if (this.host.isSaving()) {
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return false;
    }
    const trimmed = input.name.trim();
    if (!trimmed) {
      this.host.setError("タグ名を入力してください。");
      return false;
    }
    const newTag: UnirkTag = {
      id: createId("tag"),
      name: trimmed,
      colorHex: sanitizeHexColor(input.colorHex),
      visibility: this.host.isWorkModeEnabled() ? "work" : input.visibility,
    };

    this.host.setSaving(true);
    try {
      await upsertTag($state.snapshot(newTag));
      this.rawTags = [...this.rawTags, newTag];
      this.host.notifyStatus(`タグ「${newTag.name}」を追加しました`);
      return true;
    } catch (err) {
      this.host.setError(
        `タグの追加に失敗しました: ${formatErrorMessage(err)}`,
      );
      return false;
    } finally {
      this.host.setSaving(false);
    }
  }

  /** タグを削除し、アイテムからの紐づけも安全に解除する */
  async removeTag(tagId: string): Promise<void> {
    if (!(await this.host.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleTags.some((t) => t.id === tagId)) {
      this.host.setError("現在のモードではこのタグを削除できません。");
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
      this.host.notifyStatus(
        demotedItemIds.length > 0
          ? `タグを削除しました（保護のため ${demotedItemIds.length} 件の公開範囲を「個人・生活」へ変更）`
          : "タグを削除しました",
      );
    } catch (err) {
      this.host.setError(
        `タグの削除に失敗しました: ${formatErrorMessage(err)}`,
      );
    }
  }

  /** コンテキストを追加・保存する（仕事モード中は isWorkSafe を true に固定） */
  async createContext(input: {
    name: string;
    icon: string;
    isWorkSafe: boolean;
  }): Promise<boolean> {
    if (this.host.isSaving()) {
      return false;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return false;
    }
    const trimmed = input.name.trim();
    if (!trimmed) {
      this.host.setError("コンテキスト名を入力してください。");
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
      isWorkSafe: this.host.isWorkModeEnabled() ? true : input.isWorkSafe,
      sortOrder: maxOrder + 1,
    };

    this.host.setSaving(true);
    try {
      await upsertContext($state.snapshot(newContext));
      this.rawContexts = [...this.rawContexts, newContext];
      this.host.notifyStatus(
        `コンテキスト「${newContext.name}」を追加しました`,
      );
      return true;
    } catch (err) {
      this.host.setError(
        `コンテキストの追加に失敗しました: ${formatErrorMessage(err)}`,
      );
      return false;
    } finally {
      this.host.setSaving(false);
    }
  }

  /** コンテキストの isWorkSafe 属性を切り替える（仕事モード OFF 時のみ操作可） */
  async toggleContextWorkSafe(ctx: UnirkContext): Promise<void> {
    if (this.host.isWorkModeEnabled()) {
      return;
    }
    if (!(await this.host.ensureInitializedForWrite())) {
      return;
    }
    const updated: UnirkContext = { ...ctx, isWorkSafe: !ctx.isWorkSafe };
    try {
      await upsertContext($state.snapshot(updated));
      this.rawContexts = this.rawContexts.map((c) =>
        c.id === updated.id ? updated : c,
      );
    } catch (err) {
      this.host.setError(
        `コンテキスト設定の更新に失敗しました: ${formatErrorMessage(err)}`,
      );
    }
  }

  /** コンテキストを削除し、アイテムからの紐づけも安全に解除する */
  async removeContext(contextId: string): Promise<void> {
    if (!(await this.host.ensureInitializedForWrite())) {
      return;
    }
    if (!this.visibleContexts.some((c) => c.id === contextId)) {
      this.host.setError("現在のモードではこのコンテキストを削除できません。");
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
      this.host.notifyStatus(
        demotedItemIds.length > 0
          ? `コンテキストを削除しました（保護のため ${demotedItemIds.length} 件の公開範囲を「個人・生活」へ変更）`
          : "コンテキストを削除しました",
      );
    } catch (err) {
      this.host.setError(
        `コンテキストの削除に失敗しました: ${formatErrorMessage(err)}`,
      );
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
}
