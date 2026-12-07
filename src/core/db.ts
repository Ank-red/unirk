import { Dexie, type EntityTable } from "dexie";
import { DEFAULT_CONTEXTS, DEFAULT_SETTINGS } from "./seedData.ts";
import type {
  UnirkBackupPayload,
  UnirkContext,
  UnirkItem,
  UnirkSettings,
  UnirkTag,
} from "./types.ts";

/** UNIRK の IndexedDB インスタンス型 */
export type UnirkDatabase = Dexie & {
  items: EntityTable<UnirkItem, "id">;
  tags: EntityTable<UnirkTag, "id">;
  contexts: EntityTable<UnirkContext, "id">;
  settings: EntityTable<UnirkSettings, "id">;
};

/**
 * UNIRK の IndexedDB（Dexie `"unirk-db"` v1）を生成・定義する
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
}

/**
 * IndexedDB を初期化（必要時のみプリセットシード）し、全テーブルを一括取得する
 */
export async function initializeAndLoadStore(
  db: UnirkDatabase = unirkDb,
): Promise<LoadedUnirkStore> {
  return db.transaction(
    "rw",
    db.items,
    db.tags,
    db.contexts,
    db.settings,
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
      }

      const [items, tags] = await Promise.all([
        db.items.toArray(),
        db.tags.toArray(),
      ]);

      return { items, tags, contexts, settings };
    },
  );
}

/**
 * Svelte 5 の `$state` Proxy 等を含むオブジェクトを IndexedDB 保存可能なプレーンオブジェクトへ複製する
 */
export function clonePlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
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

/** タグを新規作成または更新する */
export async function upsertTag(
  tag: UnirkTag,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.tags.put(clonePlain(tag));
}

/** タグを削除し、参照中アイテムの tags 配列からも該当 ID を切り離す */
export async function deleteTagAndDetach(
  tagId: string,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.transaction("rw", db.tags, db.items, async () => {
    await db.tags.delete(tagId);
    const affected = await db.items.where("tags").equals(tagId).toArray();
    for (const item of affected) {
      const updated: UnirkItem = {
        ...clonePlain(item),
        tags: item.tags.filter((id) => id !== tagId),
      };
      await db.items.put(updated);
    }
  });
}

/** コンテキストを新規作成または更新する */
export async function upsertContext(
  context: UnirkContext,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.contexts.put(clonePlain(context));
}

/** コンテキストを削除し、参照中アイテムの contextIds 配列からも該当 ID を切り離す */
export async function deleteContextAndDetach(
  contextId: string,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.transaction("rw", db.contexts, db.items, async () => {
    await db.contexts.delete(contextId);
    const affected = await db.items
      .where("contextIds")
      .equals(contextId)
      .toArray();
    for (const item of affected) {
      const updated: UnirkItem = {
        ...clonePlain(item),
        contextIds: item.contextIds.filter((id) => id !== contextId),
      };
      await db.items.put(updated);
    }
  });
}

/** 設定を永続化する */
export async function saveSettings(
  settings: UnirkSettings,
  db: UnirkDatabase = unirkDb,
): Promise<void> {
  await db.settings.put(clonePlain(settings));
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
    db.items,
    db.tags,
    db.contexts,
    db.settings,
    async () => {
      await Promise.all([
        db.items.clear(),
        db.tags.clear(),
        db.contexts.clear(),
        db.settings.clear(),
      ]);

      await Promise.all([
        db.contexts.bulkPut(clonePlain(payload.contexts)),
        db.tags.bulkPut(clonePlain(payload.tags)),
        db.items.bulkPut(clonePlain(payload.items)),
        db.settings.put(clonePlain(payload.settings)),
      ]);
    },
  );
}

/**
 * デモサンプルデータを既存データとマージ投入する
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
    await Promise.all([
      db.contexts.bulkPut(clonePlain(dataset.contexts)),
      db.tags.bulkPut(clonePlain(dataset.tags)),
      db.items.bulkPut(clonePlain(dataset.items)),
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
    db.items,
    db.tags,
    db.contexts,
    db.settings,
    async () => {
      await Promise.all([
        db.items.clear(),
        db.tags.clear(),
        db.contexts.clear(),
        db.settings.clear(),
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
  };
}
