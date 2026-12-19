/** IndexedDB（Dexie `"unirk-db"` v2）定義とトランザクション永続化操作 */

import { Dexie } from "dexie";
import type { EntityTable } from "dexie";
import {
  detachContextFromItemSafely,
  detachTagFromItemSafely,
  selectDemoContextsToInsert,
  selectDemoItemsToInsert,
  selectDemoTagsToInsert,
} from "./privacyFilter.ts";
import { DEFAULT_CONTEXTS, DEFAULT_SETTINGS } from "./seedData.ts";
import type {
  UnirkBackupPayload,
  UnirkContext,
  UnirkItem,
  UnirkSettings,
  UnirkTag,
  WorkModePinLockoutState,
} from "./types.ts";
import { sanitizeHexColor } from "./validation.ts";
import {
  createInitialPinLockoutState,
  normalizePinLockoutState,
  WORK_MODE_PIN_LOCKOUT_RECORD_ID,
} from "./workModeLock.ts";

/** UNIRK の IndexedDB インスタンス型 */
export type UnirkDatabase = Dexie & {
  items: EntityTable<UnirkItem, "id">;
  tags: EntityTable<UnirkTag, "id">;
  contexts: EntityTable<UnirkContext, "id">;
  settings: EntityTable<UnirkSettings, "id">;
  securityStates: EntityTable<WorkModePinLockoutState, "id">;
};

/**
 * UNIRK の IndexedDB（Dexie `"unirk-db"` v2）を生成・定義する
 */
export function createUnirkDatabase(name = "unirk-db"): UnirkDatabase {
  const database = new Dexie(name) as UnirkDatabase;
  database.version(1).stores({
    items:
      "id, kind, visibility, pinned, archived, updatedAt, *tags, *contextIds",
    tags: "id, name, visibility",
    contexts: "id, sortOrder, isWorkSafe",
    settings: "id",
  });
  database.version(2).stores({
    items:
      "id, kind, visibility, pinned, archived, updatedAt, *tags, *contextIds",
    tags: "id, name, visibility",
    contexts: "id, sortOrder, isWorkSafe",
    settings: "id",
    securityStates: "id",
  });
  return database;
}

/** シングルトン DB インスタンス */
export const unirkDb = createUnirkDatabase();

/** DB から読み込んだ初期データセット */
export interface LoadedUnirkStore {
  items: UnirkItem[];
  tags: UnirkTag[];
  contexts: UnirkContext[];
  settings: UnirkSettings;
  pinLockout: WorkModePinLockoutState;
}

function clonePlainInternal<T>(value: T, seen: WeakMap<object, unknown>): T {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T;
  }
  const obj = value as object;
  if (seen.has(obj)) {
    return seen.get(obj) as T;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    seen.set(obj, out);
    for (let i = 0; i < value.length; i += 1) {
      out.push(clonePlainInternal(value[i], seen));
    }
    return out as unknown as T;
  }
  const copy: Record<string, unknown> = {};
  seen.set(obj, copy);
  for (const key of Object.keys(value as Record<string, unknown>)) {
    const entry = (value as Record<string, unknown>)[key];
    if (entry !== undefined) {
      copy[key] = clonePlainInternal(entry, seen);
    }
  }
  return copy as T;
}

/**
 * Svelte 5 の `$state` Proxy やネスト Proxy を含むオブジェクトを、
 * `JSON.parse(JSON.stringify)` による `NaN` → `null` 変質を起こさずに
 * IndexedDB / `structuredClone` 安全なプレーンオブジェクトへ複製する
 */
export function clonePlain<T>(value: T): T {
  const plain = clonePlainInternal(value, new WeakMap<object, unknown>());
  if (typeof globalThis.structuredClone === "function") {
    try {
      return globalThis.structuredClone(plain);
    } catch {
      return plain;
    }
  }
  return plain;
}

function sanitizeTagRecord(tag: UnirkTag): UnirkTag {
  return {
    ...clonePlain(tag),
    colorHex: sanitizeHexColor(tag.colorHex),
  };
}

function sanitizeSettingsRecord(settings: UnirkSettings): UnirkSettings {
  return {
    ...clonePlain(settings),
    id: "default",
    themeColor: sanitizeHexColor(settings.themeColor),
  };
}

/**
 * IndexedDB を初期化（必要時のみプリセットシード）し、全テーブルを一括取得する
 */
export async function initializeAndLoadStore(
  db: UnirkDatabase = unirkDb,
): Promise<LoadedUnirkStore> {
  return db.transaction(
    "rw",
    [db.items, db.tags, db.contexts, db.settings, db.securityStates],
    async () => {
      let contexts = await db.contexts.orderBy("sortOrder").toArray();
      if (contexts.length === 0) {
        const seededContexts = DEFAULT_CONTEXTS.map((c) => ({ ...c }));
        await db.contexts.bulkPut(seededContexts);
        contexts = seededContexts;
      }

      let settings = await db.settings.get("default");
      if (!settings) {
        settings = { ...DEFAULT_SETTINGS };
        await db.settings.put(settings);
      } else {
        settings = sanitizeSettingsRecord(settings);
      }

      const [items, rawTags, rawLockout] = await Promise.all([
        db.items.toArray(),
        db.tags.toArray(),
        db.securityStates.get(WORK_MODE_PIN_LOCKOUT_RECORD_ID),
      ]);
      const tags = rawTags.map((tag) => sanitizeTagRecord(tag));
      const pinLockout = normalizePinLockoutState(rawLockout);

      return { items, tags, contexts, settings, pinLockout };
    },
  );
}

/** アイテムを新規作成または更新する */
export async function upsertItem(
  item: UnirkItem,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.items.put(clonePlain(item));
}

/** アイテムを削除する */
export async function deleteItemById(
  id: string,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.items.delete(id);
}

/** タグを新規作成または更新する（HEX カラー検証済み） */
export async function upsertTag(
  tag: UnirkTag,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.tags.put(sanitizeTagRecord(tag));
}

/**
 * タグを削除し、参照中アイテムの `tags` 配列から該当 ID を切り離す
 *
 * 非仕事タグ（`visibility !== "work"`）削除時は、隠蔽条件解除による
 * 仕事モード可視への意図しない昇格を防ぐため、該当アイテムの `visibility` を
 * `"personal"` へ自動降格する。
 */
export async function deleteTagAndDetach(
  tagId: string,
  db: UnirkDatabase = unirkDb,
  nowIso: string = new Date().toISOString(),
): Promise<{ demotedItemIds: string[] }> {
  const demotedItemIds: string[] = [];
  await db.transaction("rw", db.tags, db.items, async () => {
    const deletedTag = await db.tags.get(tagId);
    await db.tags.delete(tagId);
    const affected = await db.items.where("tags").equals(tagId).toArray();
    for (const item of affected) {
      const result = detachTagFromItemSafely(
        clonePlain(item),
        tagId,
        deletedTag,
        nowIso,
      );
      if (result.changed) {
        if (result.demoted) {
          demotedItemIds.push(result.item.id);
        }
        await db.items.put(result.item);
      }
    }
  });
  return { demotedItemIds };
}

/** コンテキストを新規作成または更新する */
export async function upsertContext(
  context: UnirkContext,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.contexts.put(clonePlain(context));
}

/**
 * コンテキストを削除し、参照中アイテムの `contextIds` 配列から該当 ID を切り離す
 *
 * 非仕事安全コンテキスト（`isWorkSafe === false`）削除時は、隠蔽条件解除による
 * 仕事モード可視への意図しない昇格を防ぐため、該当アイテムの `visibility` を
 * `"personal"` へ自動降格する。
 */
export async function deleteContextAndDetach(
  contextId: string,
  db: UnirkDatabase = unirkDb,
  nowIso: string = new Date().toISOString(),
): Promise<{ demotedItemIds: string[] }> {
  const demotedItemIds: string[] = [];
  await db.transaction("rw", db.contexts, db.items, async () => {
    const deletedContext = await db.contexts.get(contextId);
    await db.contexts.delete(contextId);
    const affected = await db.items
      .where("contextIds")
      .equals(contextId)
      .toArray();
    for (const item of affected) {
      const result = detachContextFromItemSafely(
        clonePlain(item),
        contextId,
        deletedContext,
        nowIso,
      );
      if (result.changed) {
        if (result.demoted) {
          demotedItemIds.push(result.item.id);
        }
        await db.items.put(result.item);
      }
    }
  });
  return { demotedItemIds };
}

/** 設定を永続化する（HEX カラー検証済み） */
export async function saveSettings(
  settings: UnirkSettings,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.settings.put(sanitizeSettingsRecord(settings));
}

/** 仕事モード解除 PIN のロックアウト状態を IndexedDB から読み込む */
export async function loadWorkModePinLockout(
  db: UnirkDatabase = unirkDb,
  nowMs: number = Date.now(),
): Promise<WorkModePinLockoutState> {
  const raw = await db.securityStates.get(WORK_MODE_PIN_LOCKOUT_RECORD_ID);
  return normalizePinLockoutState(raw, nowMs);
}

/** 仕事モード解除 PIN のロックアウト状態を IndexedDB へ永続化する */
export async function saveWorkModePinLockout(
  state: WorkModePinLockoutState,
  db: UnirkDatabase = unirkDb,
  nowMs: number = Date.now(),
): Promise<void> {
  const normalized = normalizePinLockoutState(clonePlain(state), nowMs);
  await db.securityStates.put(clonePlain(normalized));
}

/** 仕事モード解除 PIN のロックアウト状態を IndexedDB から削除する */
export async function clearWorkModePinLockout(
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.securityStates.delete(WORK_MODE_PIN_LOCKOUT_RECORD_ID);
}

/**
 * 検証済みバックアップペイロードを単一トランザクションでアトミック復元する
 */
export async function restoreBackupAtomically(
  payload: UnirkBackupPayload,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.transaction(
    "rw",
    [db.items, db.tags, db.contexts, db.settings, db.securityStates],
    async () => {
      await Promise.all([
        db.items.clear(),
        db.tags.clear(),
        db.contexts.clear(),
        db.settings.clear(),
        db.securityStates.clear(),
      ]);

      await Promise.all([
        db.contexts.bulkPut(clonePlain(payload.contexts)),
        db.tags.bulkPut(payload.tags.map((t) => sanitizeTagRecord(t))),
        db.items.bulkPut(clonePlain(payload.items)),
        db.settings.put(sanitizeSettingsRecord(payload.settings)),
      ]);
    },
  );
}

/**
 * デモサンプルデータを既存データと安全にマージ投入する
 *
 * 既存のコンテキスト（特にユーザーが `isWorkSafe = false` へ変更済みのもの）、
 * 既存タグの `visibility`、既存アイテムは一切上書きせず、未存在 ID のみ補完投入する。
 */
export async function seedDemoDatasetToDb(
  dataset: {
    contexts: UnirkContext[];
    tags: UnirkTag[];
    items: UnirkItem[];
  },
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.transaction("rw", db.contexts, db.tags, db.items, async () => {
    const [existingContexts, existingTags, existingItems] = await Promise.all([
      db.contexts.toArray(),
      db.tags.toArray(),
      db.items.toArray(),
    ]);

    const contextsToInsert = selectDemoContextsToInsert(
      existingContexts,
      clonePlain(dataset.contexts),
    );
    const tagsToInsert = selectDemoTagsToInsert(
      existingTags,
      dataset.tags.map((t) => sanitizeTagRecord(t)),
    );
    const itemsToInsert = selectDemoItemsToInsert(
      existingItems,
      clonePlain(dataset.items),
    );

    await Promise.all([
      contextsToInsert.length > 0
        ? db.contexts.bulkPut(contextsToInsert)
        : Promise.resolve(),
      tagsToInsert.length > 0
        ? db.tags.bulkPut(tagsToInsert)
        : Promise.resolve(),
      itemsToInsert.length > 0
        ? db.items.bulkPut(itemsToInsert)
        : Promise.resolve(),
    ]);
  });
}

/**
 * すべてのアイテム・タグを削除し、コンテキストと設定を初期状態へ戻す
 */
export async function resetAllDataToInitial(
  workModeEnabled: boolean,
  db: UnirkDatabase = unirkDb,
): Promise<LoadedUnirkStore> {
  const contexts = DEFAULT_CONTEXTS.map((c) => ({ ...c }));
  const settings: UnirkSettings = {
    ...DEFAULT_SETTINGS,
    workModeEnabled,
  };

  await db.transaction(
    "rw",
    [db.items, db.tags, db.contexts, db.settings, db.securityStates],
    async () => {
      await Promise.all([
        db.items.clear(),
        db.tags.clear(),
        db.contexts.clear(),
        db.settings.clear(),
        db.securityStates.clear(),
      ]);
      await Promise.all([
        db.contexts.bulkPut(contexts),
        db.settings.put(settings),
      ]);
    },
  );

  return {
    items: [],
    tags: [],
    contexts,
    settings,
    pinLockout: createInitialPinLockoutState(),
  };
}
