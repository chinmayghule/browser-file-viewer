/** File-system access for opened projects (handle or snapshot mode). */

import type { ProjectFile, ProjectSource } from './types';

export const MAX_FILE_SIZE = 5 * 1024 * 1024;

/** The directory picker is not part of the standard DOM typings. */
interface DirectoryPickerWindow {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

/** `requestPermission` is not part of the standard DOM typings. */
interface PermissionCapableHandle extends FileSystemDirectoryHandle {
  requestPermission(descriptor?: {
    mode?: 'read' | 'readwrite';
  }): Promise<PermissionState>;
}

export const supportsDirectoryPicker =
  typeof window !== 'undefined' &&
  typeof (window as unknown as DirectoryPickerWindow).showDirectoryPicker ===
    'function';

async function collectDirectory(
  directory: FileSystemDirectoryHandle,
  prefix: string,
  files: Map<string, ProjectFile>,
): Promise<void> {
  for await (const [name, handle] of directory.entries()) {
    const path = prefix ? `${prefix}/${name}` : name;
    try {
      if (handle.kind === 'directory') {
        await collectDirectory(handle, path, files);
      } else {
        files.set(path, { path, name, handle });
      }
    } catch {
      // Skip entries that cannot be read.
    }
  }
}

export async function openProjectWithPicker(): Promise<ProjectSource | null> {
  const picker =
    typeof window === 'undefined'
      ? undefined
      : (window as unknown as DirectoryPickerWindow);
  if (!picker?.showDirectoryPicker) return null;
  const root = await picker.showDirectoryPicker({ mode: 'read' });
  const files = new Map<string, ProjectFile>();
  await collectDirectory(root, '', files);
  return { name: root.name, mode: 'handle', root, files };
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
