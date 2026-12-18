/**
 * Recently opened projects, remembered across visits.
 *
 * Directory handles are structured-cloneable, so they live in IndexedDB;
 * localStorage only holds small JSON. Reopening a remembered project still
 * needs a click and a permission prompt from the browser - that is by design.
 */

import type { PermissionCapableHandle } from './types';

const DB_NAME = 'bfv:recents';const DB_VERSION = 1;
const STORE_NAME = 'projects';
export const MAX_RECENT_PROJECTS = 8;

export interface RecentProject {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
  openedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readAll(db: IDBDatabase): Promise<RecentProject[]> {
  const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
  return requestResult(store.getAll() as IDBRequest<RecentProject[]>);
}

function write(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    run(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function listRecentProjects(): Promise<RecentProject[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openDatabase();
  try {
    const records = await readAll(db);
    return records.sort((a, b) => b.openedAt - a.openedAt);
  } finally {
    db.close();
  }
}

/** Remember a project, moving it to the top; keeps at most MAX entries. */
export async function addRecentProject(
  handle: FileSystemDirectoryHandle,
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDatabase();
  try {
    const existing = await readAll(db);
    let record: RecentProject | undefined;
    for (const candidate of existing) {
      if (await candidate.handle.isSameEntry(handle)) {
        record = candidate;
        break;
      }
    }
    const next: RecentProject = {
      id: record?.id ?? crypto.randomUUID(),
      name: handle.name,
      handle,
      openedAt: Date.now(),
    };
    await write(db, 'readwrite', (store) => store.put(next));
    const stale = existing
      .filter((entry) => entry.id !== next.id)
      .sort((a, b) => b.openedAt - a.openedAt)
      .slice(MAX_RECENT_PROJECTS - 1);
    for (const entry of stale) {
      await write(db, 'readwrite', (store) => store.delete(entry.id));
    }
  } finally {
    db.close();
  }
}

export async function removeRecentProject(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDatabase();
  try {
    await write(db, 'readwrite', (store) => store.delete(id));
  } finally {
    db.close();
  }
}

/** Ask the browser to re-grant access to a remembered handle. */
export async function requestProjectAccess(
  handle: FileSystemDirectoryHandle,
): Promise<boolean> {
  const capable = handle as PermissionCapableHandle;
  const permission = await capable.queryPermission({ mode: 'read' });
  if (permission === 'granted') return true;
  return (await capable.requestPermission({ mode: 'read' })) === 'granted';
}
