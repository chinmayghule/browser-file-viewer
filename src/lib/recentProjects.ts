/**
 * Recently opened projects and their last session, remembered across visits.
 *
 * Directory handles are structured-cloneable, so they live in IndexedDB;
 * localStorage only holds small JSON. Reopening a remembered project still
 * needs a click and a permission prompt from the browser - that is by design.
 */

import type { PermissionCapableHandle, ViewMode } from './types';

const DB_NAME = 'bfv:recents';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const LAST_PROJECT_KEY = 'bfv:last-project';
export const MAX_RECENT_PROJECTS = 8;

/** One open tab, enough to reopen it from disk. */
export interface ProjectSessionTab {
  path: string;
  mode: ViewMode;
}

/** The viewer state restored after re-granting directory access. */
export interface ProjectSession {
  tabs: ProjectSessionTab[];
  activePath: string | null;
  savedAt: number;
}

export interface RecentProject {
  id: string;
  name: string;
  /** Absent for snapshot projects (Firefox/Safari), which have no handle. */
  handle?: FileSystemDirectoryHandle;
  openedAt: number;
  session?: ProjectSession;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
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

async function sameEntry(
  candidate: FileSystemDirectoryHandle,
  handle: FileSystemDirectoryHandle,
): Promise<boolean> {
  if (typeof candidate.isSameEntry !== 'function') return false;
  try {
    return await candidate.isSameEntry(handle);
  } catch {
    return false;
  }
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

export async function getRecentProject(
  id: string,
): Promise<RecentProject | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openDatabase();
  try {
    const store = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
    const record = await requestResult(
      store.get(id) as IDBRequest<RecentProject | undefined>,
    );
    return record ?? null;
  } finally {
    db.close();
  }
}

/** Remember a project, moving it to the top; keeps at most MAX entries. */
export async function addRecentProject(
  handle: FileSystemDirectoryHandle,
): Promise<RecentProject | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openDatabase();
  try {
    const existing = await readAll(db);
    let record: RecentProject | undefined;
    for (const candidate of existing) {
      if (candidate.handle && (await sameEntry(candidate.handle, handle))) {
        record = candidate;
        break;
      }
    }
    const next: RecentProject = {
      id: record?.id ?? crypto.randomUUID(),
      name: handle.name,
      handle,
      openedAt: Date.now(),
      session: record?.session,
    };
    await write(db, 'readwrite', (store) => store.put(next));
    const stale = existing
      .filter((entry) => entry.id !== next.id)
      .sort((a, b) => b.openedAt - a.openedAt)
      .slice(MAX_RECENT_PROJECTS - 1);
    for (const entry of stale) {
      await write(db, 'readwrite', (store) => store.delete(entry.id));
    }
    writeLastProjectId(next.id);
    return next;
  } finally {
    db.close();
  }
}

/**
 * Remember a snapshot project (no directory handle exists outside Chromium).
 * Matching is by folder name; its session restores when the same folder is
 * picked again.
 */
export async function addSnapshotRecentProject(
  name: string,
): Promise<RecentProject | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openDatabase();
  try {
    const existing = await readAll(db);
    const record = existing.find((entry) => !entry.handle && entry.name === name);
    const next: RecentProject = {
      id: record?.id ?? crypto.randomUUID(),
      name,
      openedAt: Date.now(),
      session: record?.session,
    };
    await write(db, 'readwrite', (store) => store.put(next));
    writeLastProjectId(next.id);
    return next;
  } finally {
    db.close();
  }
}

export async function updateRecentProjectSession(
  id: string,
  session: ProjectSession,
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDatabase();
  try {
    const store = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME);
    const record = await requestResult(
      store.get(id) as IDBRequest<RecentProject | undefined>,
    );
    if (!record) return;
    await write(db, 'readwrite', (target) =>
      target.put({ ...record, session, openedAt: Date.now() }),
    );
  } finally {
    db.close();
  }
}

export async function removeRecentProject(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDatabase();
  try {
    await write(db, 'readwrite', (store) => store.delete(id));
    if (readLastProjectId() === id) clearLastProjectId();
  } finally {
    db.close();
  }
}

/** The project the viewer offered to resume last, if any. */
export function readLastProjectId(): string | null {
  try {
    return localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function writeLastProjectId(id: string): void {
  try {
    localStorage.setItem(LAST_PROJECT_KEY, id);
  } catch {
    // Storage can be unavailable (private modes, quota); resume is optional.
  }
}

export function clearLastProjectId(): void {
  try {
    localStorage.removeItem(LAST_PROJECT_KEY);
  } catch {
    // Ignore.
  }
}

/** Whether the browser already trusts this handle (no prompt needed). */
export async function hasProjectPermission(
  handle: FileSystemDirectoryHandle | undefined,
): Promise<boolean> {
  if (!handle) return false;
  const capable = handle as PermissionCapableHandle;
  if (typeof capable.queryPermission !== 'function') return false;
  try {
    return (await capable.queryPermission({ mode: 'read' })) === 'granted';
  } catch {
    return false;
  }
}

/** Ask the browser to re-grant access to a remembered handle. */
export async function requestProjectAccess(
  handle: FileSystemDirectoryHandle,
): Promise<boolean> {
  const capable = handle as PermissionCapableHandle;
  if (typeof capable.queryPermission !== 'function') return true;
  const permission = await capable.queryPermission({ mode: 'read' });
  if (permission === 'granted') return true;
  return (await capable.requestPermission({ mode: 'read' })) === 'granted';
}
