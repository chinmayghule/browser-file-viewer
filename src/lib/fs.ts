/** File-system access for opened projects (handle or snapshot mode). */

import type {
  PermissionCapableHandle,
  ProjectFile,
  ProjectSource,
} from './types';

export const MAX_FILE_SIZE = 5 * 1024 * 1024;

/** The directory picker is not part of the standard DOM typings. */
interface DirectoryPickerWindow {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

export const supportsDirectoryPicker =
  typeof window !== 'undefined' &&
  typeof (window as unknown as DirectoryPickerWindow).showDirectoryPicker ===
    'function';

async function resolveDirectory(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<FileSystemDirectoryHandle> {
  let directory = root;
  for (const segment of path.split('/').filter(Boolean)) {
    directory = await directory.getDirectoryHandle(segment);
  }
  return directory;
}

export interface DirectoryListing {
  files: ProjectFile[];
  directories: Array<{ name: string; path: string }>;
}

export async function openProjectWithPicker(): Promise<ProjectSource | null> {
  const picker =
    typeof window === 'undefined'
      ? undefined
      : (window as unknown as DirectoryPickerWindow);
  if (!picker?.showDirectoryPicker) return null;
  const root = await picker.showDirectoryPicker({ mode: 'read' });
  return openProjectFromHandle(root);
}

/** Project over an already granted directory handle (picker or remembered). */
export function openProjectFromHandle(
  root: FileSystemDirectoryHandle,
): ProjectSource {
  // The directory is read lazily: listing happens per expanded folder.
  return {
    name: root.name,
    mode: 'handle',
    root,
    files: new Map(),
    loadedDirectories: new Set(),
  };
}

/** List one directory level. Handle mode only; callers guard other modes. */
export async function listDirectory(
  project: ProjectSource,
  path: string,
): Promise<DirectoryListing> {
  if (project.mode !== 'handle' || !project.root) {
    throw new Error('Listing directories requires a directory handle.');
  }
  const directory = await resolveDirectory(project.root, path);
  const files: ProjectFile[] = [];
  const directories: DirectoryListing['directories'] = [];

  for await (const [name, handle] of directory.entries()) {
    const childPath = path ? `${path}/${name}` : name;
    if (handle.kind === 'directory') {
      directories.push({ name, path: childPath });
    } else {
      files.push({
        path: childPath,
        name,
        handle: handle as FileSystemFileHandle,
      });
    }
  }

  return { files, directories };
}

export function openProjectFromFiles(files: FileList | File[]): ProjectSource {
  const list = Array.isArray(files) ? files : Array.from(files);
  const entries = new Map<string, ProjectFile>();
  let rootName: string | null = null;

  for (const file of list) {
    const relativePath = file.webkitRelativePath || file.name;
    const normalized = relativePath.replace(/\\/g, '/');
    let path = normalized;

    if (file.webkitRelativePath) {
      const segments = normalized.split('/');
      const root = segments.shift();
      if (root && rootName === null) rootName = root;
      path = segments.join('/');
    }

    path = path.replace(/^\/+/, '');
    if (!path || entries.has(path)) continue;
    entries.set(path, {
      path,
      name: file.name,
      file,
      size: file.size,
      lastModified: file.lastModified,
    });
  }

  return { name: rootName ?? 'Project', mode: 'snapshot', root: null, files: entries };
}

export async function readFileText(
  project: ProjectSource,
  path: string,
): Promise<string> {
  const entry = project.files.get(path);
  if (!entry) throw new Error(`File not found: ${path}`);

  if (project.mode === 'snapshot') {
    if (!entry.file) throw new Error(`File not found: ${path}`);
    if (entry.file.size > MAX_FILE_SIZE) {
      throw new Error(
        `File is too large (${entry.file.size} bytes). Limit is ${MAX_FILE_SIZE} bytes.`,
      );
    }
    return entry.file.text();
  }

  if (!entry.handle) throw new Error(`File not found: ${path}`);
  const file = await entry.handle.getFile();
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(
      `File is too large (${file.size} bytes). Limit is ${MAX_FILE_SIZE} bytes.`,
    );
  }
  return file.text();
}

export async function renameProjectFile(
  project: ProjectSource,
  path: string,
  newName: string,
): Promise<ProjectSource> {
  if (project.mode !== 'handle' || !project.root) {
    throw new Error(
      'Renaming requires a Chromium browser with directory access.',
    );
  }

  const entry = project.files.get(path);
  if (!entry) throw new Error(`File not found: ${path}`);

  if (
    !newName ||
    newName === '.' ||
    newName === '..' ||
    newName.includes('/') ||
    newName.includes('\\')
  ) {
    throw new Error(`Invalid file name: "${newName}".`);
  }

  const segments = path.split('/');
  const oldName = segments.pop() ?? path;
  const directorySegments = segments;
  const newPath =
    directorySegments.length > 0
      ? `${directorySegments.join('/')}/${newName}`
      : newName;

  if (project.files.has(newPath)) {
    throw new Error(`A file named "${newName}" already exists.`);
  }

  const root = project.root;
  const permission = await (
    root as PermissionCapableHandle
  ).requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') {
    throw new Error('Write permission was denied.');
  }

  let parent: FileSystemDirectoryHandle = root;
  for (const segment of directorySegments) {
    parent = await parent.getDirectoryHandle(segment);
  }

  const oldHandle = await parent.getFileHandle(oldName);
  const oldFile = await oldHandle.getFile();
  const content = await oldFile.text();

  const newHandle = await parent.getFileHandle(newName, { create: true });
  const writable = await newHandle.createWritable();
  await writable.write(content);
  await writable.close();
  await parent.removeEntry(oldName);

  const files = new Map(project.files);
  files.delete(path);
  files.set(newPath, { ...entry, path: newPath, name: newName, handle: newHandle });
  return { ...project, files };
}

/* ------------------------------------------------------------------------- */
/* Transactional move: copy -> verify -> delete source, rollback on failure. */
/* ------------------------------------------------------------------------- */

export interface MoveProgress {
  filesCopied: number;
  filesTotal: number;
  bytesCopied: number;
  bytesTotal: number;
}

export interface MoveOptions {
  /** Target name; defaults to the source name (move) or a new one (rename). */
  newName?: string;
  onProgress?: (progress: MoveProgress) => void;
  signal?: AbortSignal;
}

export interface MoveResult {
  project: ProjectSource;
  fromPath: string;
  toPath: string;
}

interface PlannedFile {
  relativePath: string;
  size: number;
}

interface CopyPlan {
  files: PlannedFile[];
  directories: string[];
  bytes: number;
}

interface JournalEntry {
  parent: FileSystemDirectoryHandle;
  name: string;
  kind: 'file' | 'directory';
}

interface CopiedFile {
  parent: FileSystemDirectoryHandle;
  name: string;
  expectedSize: number;
}

function assertValidName(name: string): void {
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    name.includes('/') ||
    name.includes('\\')
  ) {
    throw new Error(`Invalid file name: "${name}".`);
  }
}

function isInside(path: string, ancestor: string): boolean {
  return path === ancestor || path.startsWith(`${ancestor}/`);
}

async function findEntry(
  directory: FileSystemDirectoryHandle,
  name: string,
): Promise<FileSystemFileHandle | FileSystemDirectoryHandle | null> {
  for await (const [entryName, handle] of directory.entries()) {
    if (entryName === name) return handle;
  }
  return null;
}

async function planCopy(
  handle: FileSystemFileHandle | FileSystemDirectoryHandle,
  relativePath: string,
  plan: CopyPlan,
): Promise<void> {
  if (handle.kind === 'file') {
    const file = await handle.getFile();
    plan.files.push({ relativePath, size: file.size });
    plan.bytes += file.size;
    return;
  }
  plan.directories.push(relativePath);
  for await (const [name, child] of handle.entries()) {
    await planCopy(child, relativePath ? `${relativePath}/${name}` : name, plan);
  }
}

/** Stream the bytes when possible; a single write otherwise. */
async function copyContents(
  source: File,
  writable: FileSystemWritableFileStream,
): Promise<void> {
  if (typeof source.stream === 'function') {
    await source.stream().pipeTo(writable);
  } else {
    await writable.write(await source.arrayBuffer());
    await writable.close();
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Move aborted.', 'AbortError');
}

async function rollbackCopy(journal: JournalEntry[]): Promise<void> {
  const failures: string[] = [];
  for (const entry of [...journal].reverse()) {
    try {
      await entry.parent.removeEntry(entry.name, {
        recursive: entry.kind === 'directory',
      });
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `Cleanup after a failed move was incomplete: ${failures.join('; ')}`,
    );
  }
}

/**
 * Move (or rename) a file or directory inside the project root.
 *
 * There is no native directory move in the browser, so this copies the entry,
 * verifies every copied file's size, and only then deletes the source. Any
 * failure before that deletes the partial copy and leaves the source intact;
 * a failure while deleting the source keeps the verified copy.
 */
export async function moveProjectEntry(
  project: ProjectSource,
  sourcePath: string,
  targetDirectory: string,
  options: MoveOptions = {},
): Promise<MoveResult> {
  if (project.mode !== 'handle' || !project.root) {
    throw new Error(
      'Moving requires a Chromium browser with directory access.',
    );
  }

  const root = project.root;
  const segments = sourcePath.split('/').filter(Boolean);
  if (segments.length === 0) throw new Error('Cannot move the project root.');
  const sourceName = segments.pop() ?? sourcePath;
  const sourceParentPath = segments.join('/');
  const target = targetDirectory.replace(/^\/+|\/+$/g, '');
  const newName = options.newName ?? sourceName;
  assertValidName(newName);

  if (isInside(target, sourcePath)) {
    throw new Error('Cannot move a folder into itself.');
  }

  const toPath = target ? `${target}/${newName}` : newName;
  if (toPath === sourcePath) {
    return { project, fromPath: sourcePath, toPath };
  }

  const permission = await (
    root as PermissionCapableHandle
  ).requestPermission({ mode: 'readwrite' });
  if (permission !== 'granted') {
    throw new Error('Write permission was denied.');
  }

  const sourceParent: FileSystemDirectoryHandle = sourceParentPath
    ? await resolveDirectory(root, sourceParentPath)
    : root;
  const source = await findEntry(sourceParent, sourceName);
  if (!source) throw new Error(`File not found: ${sourcePath}`);

  let targetParent: FileSystemDirectoryHandle = root;
  if (target) targetParent = await resolveDirectory(root, target);
  if (await findEntry(targetParent, newName)) {
    throw new Error(`"${newName}" already exists in that folder.`);
  }

  const plan: CopyPlan = { files: [], directories: [], bytes: 0 };
  await planCopy(source, '', plan);
  const progress: MoveProgress = {
    filesCopied: 0,
    filesTotal: plan.files.length,
    bytesCopied: 0,
    bytesTotal: plan.bytes,
  };
  options.onProgress?.({ ...progress });

  const journal: JournalEntry[] = [];
  const copiedFiles: CopiedFile[] = [];
  const copiedHandles = new Map<string, FileSystemFileHandle>();
  const copiedDirectories = new Set<string>();
  let sourceDeleted = false;

  try {
    if (source.kind === 'directory') {
      await targetParent.getDirectoryHandle(newName, { create: true });
      journal.push({ parent: targetParent, name: newName, kind: 'directory' });
      copiedDirectories.add(toPath);
    }

    const copyFile = async (
      handle: FileSystemFileHandle,
      parent: FileSystemDirectoryHandle,
      name: string,
      relativePath: string,
    ): Promise<void> => {
      throwIfAborted(options.signal);
      const file = await handle.getFile();
      const targetHandle = await parent.getFileHandle(name, { create: true });
      journal.push({ parent, name, kind: 'file' });
      const writable = await targetHandle.createWritable();
      try {
        await copyContents(file, writable);
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
      copiedFiles.push({ parent, name, expectedSize: file.size });
      copiedHandles.set(
        relativePath ? `${toPath}/${relativePath}` : toPath,
        targetHandle,
      );
      progress.filesCopied += 1;
      progress.bytesCopied += file.size;
      options.onProgress?.({ ...progress });
    };

    const copyDirectory = async (
      sourceDir: FileSystemDirectoryHandle,
      targetDir: FileSystemDirectoryHandle,
      relativeBase: string,
    ): Promise<void> => {
      for await (const [name, child] of sourceDir.entries()) {
        throwIfAborted(options.signal);
        const relative = relativeBase ? `${relativeBase}/${name}` : name;
        if (child.kind === 'directory') {
          const next = await targetDir.getDirectoryHandle(name, {
            create: true,
          });
          journal.push({ parent: targetDir, name, kind: 'directory' });
          copiedDirectories.add(`${toPath}/${relative}`);
          await copyDirectory(child, next, relative);
        } else {
          await copyFile(child, targetDir, name, relative);
        }
      }
    };

    if (source.kind === 'directory') {
      await copyDirectory(source, await targetParent.getDirectoryHandle(newName), '');
    } else {
      await copyFile(source, targetParent, newName, '');
    }

    // Verify the copy before removing the source.
    for (const copied of copiedFiles) {
      const handle = await copied.parent.getFileHandle(copied.name);
      const file = await handle.getFile();
      if (file.size !== copied.expectedSize) {
        throw new Error(
          `Verification failed for "${copied.name}": expected ${copied.expectedSize} bytes, found ${file.size}.`,
        );
      }
    }

    await sourceParent.removeEntry(sourceName, { recursive: true });
    sourceDeleted = true;
  } catch (error) {
    if (!sourceDeleted) {
      try {
        await rollbackCopy(journal);
      } catch (rollbackError) {
        const original =
          error instanceof Error ? error.message : String(error);
        const cleanup =
          rollbackError instanceof Error
            ? rollbackError.message
            : String(rollbackError);
        throw new Error(`${original} Also: ${cleanup}`);
      }
    }
    throw error;
  }

  const files = new Map<string, ProjectFile>();
  for (const [path, entry] of project.files) {
    if (!isInside(path, sourcePath)) {
      files.set(path, entry);
      continue;
    }
    const suffix = path.slice(sourcePath.length);
    const nextPath = `${toPath}${suffix}`;
    files.set(nextPath, {
      ...entry,
      path: nextPath,
      handle: copiedHandles.get(nextPath) ?? entry.handle,
    });
  }

  const loadedDirectories = new Set<string>();
  for (const path of project.loadedDirectories ?? []) {
    if (!isInside(path, sourcePath)) loadedDirectories.add(path);
  }
  for (const path of copiedDirectories) loadedDirectories.add(path);
  if (target) loadedDirectories.add(target);

  return {
    project: { ...project, files, loadedDirectories },
    fromPath: sourcePath,
    toPath,
  };
}
