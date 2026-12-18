import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addRecentProject,
  clearLastProjectId,
  getRecentProject,
  listRecentProjects,
  readLastProjectId,
  removeRecentProject,
  updateRecentProjectSession,
  writeLastProjectId,
} from './recentProjects';
import type { ProjectSession } from './recentProjects';

/** Directory handle stand-in: structured clone keeps `name`, drops methods. */
class FakeHandle {
  name: string;

  constructor(name: string) {
    this.name = name;
  }

  async isSameEntry(): Promise<boolean> {
    return false;
  }
}

function fakeHandle(name: string): FileSystemDirectoryHandle {
  return new FakeHandle(name) as unknown as FileSystemDirectoryHandle;
}

function session(overrides: Partial<ProjectSession> = {}): ProjectSession {
  return {
    tabs: [
      { path: 'src/a.ts', mode: 'code' },
      { path: 'README.md', mode: 'preview' },
    ],
    activePath: 'src/a.ts',
    savedAt: 1234,
    ...overrides,
  };
}

describe('recent projects', () => {
  beforeEach(() => {
    indexedDB = new IDBFactory();
    localStorage.clear();
  });

  it('remembers a project, lists it and marks it as last opened', async () => {
    const record = await addRecentProject(fakeHandle('demo'));

    expect(record).not.toBeNull();
    expect(record?.name).toBe('demo');
    expect((await listRecentProjects()).map((entry) => entry.name)).toEqual([
      'demo',
    ]);
    expect(readLastProjectId()).toBe(record?.id);
  });

  it('stores a session and reads it back', async () => {
    const record = await addRecentProject(fakeHandle('demo'));
    const saved = session();

    await updateRecentProjectSession(record?.id as string, saved);

    const reopened = await getRecentProject(record?.id as string);
    expect(reopened?.session).toEqual(saved);
  });

  it('removes a project and clears the last-project id when it matches', async () => {
    const record = await addRecentProject(fakeHandle('demo'));

    await removeRecentProject(record?.id as string);

    expect(await getRecentProject(record?.id as string)).toBeNull();
    expect(await listRecentProjects()).toEqual([]);
    expect(readLastProjectId()).toBeNull();
  });

  it('keeps the last-project id when another project is removed', async () => {
    const first = await addRecentProject(fakeHandle('first'));
    const second = await addRecentProject(fakeHandle('second'));
    expect(readLastProjectId()).toBe(second?.id);

    await removeRecentProject(first?.id as string);

    expect(readLastProjectId()).toBe(second?.id);
  });

  it('reads, writes and clears the last-project id', () => {
    expect(readLastProjectId()).toBeNull();

    writeLastProjectId('abc');
    expect(readLastProjectId()).toBe('abc');

    clearLastProjectId();
    expect(readLastProjectId()).toBeNull();
  });
});
