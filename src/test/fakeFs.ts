/**
 * In-memory File System Access handles for tests.
 *
 * Implements the subset the app uses: entries(), getFileHandle(),
 * getDirectoryHandle(), removeEntry(), permission methods, and file
 * read/write with streaming. Faults can be injected per handle.
 */

import type { ProjectFile, ProjectSource } from '../lib/types';

const STREAM_CHUNK_BYTES = 4;

function concatChunks(chunks: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function writableFor(file: FakeFileHandle): FileSystemWritableFileStream {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const stream = new WritableStream<Uint8Array<ArrayBuffer>>({
    write(chunk) {
      if (file.failWrite) throw new Error(`write failed: ${file.name}`);
      chunks.push(chunk);
    },
    close() {
      const merged = concatChunks(chunks);
      file.content =
        file.writeLimit === undefined
          ? merged
          : merged.slice(0, file.writeLimit);
    },
  });
  return stream as unknown as FileSystemWritableFileStream;
}

export class FakeFileHandle {
  readonly kind = 'file' as const;
  name: string;
  content: Uint8Array<ArrayBuffer>;
  /** Throw from the writable stream. */
  failWrite = false;
  /** Write at most this many bytes (simulates a partial copy). */
  writeLimit?: number;

  constructor(name: string, content: string | Uint8Array<ArrayBuffer> = '') {
    this.name = name;
    this.content =
      typeof content === 'string' ? new TextEncoder().encode(content) : content;
  }

  async getFile(): Promise<File> {
    const bytes = this.content;
    const file = new File([bytes], this.name);
    Object.defineProperty(file, 'stream', {
      value: () => {
        let offset = 0;
        return new ReadableStream<Uint8Array<ArrayBuffer>>({
          pull(controller) {
            if (offset >= bytes.length) {
              controller.close();
              return;
            }
            controller.enqueue(bytes.slice(offset, offset + STREAM_CHUNK_BYTES));
            offset += STREAM_CHUNK_BYTES;
          },
        });
      },
    });
    return file;
  }

  async createWritable(): Promise<FileSystemWritableFileStream> {
    return writableFor(this);
  }

  text(): string {
    return new TextDecoder().decode(this.content);
  }
}

export class FakeDirectoryHandle {
  readonly kind = 'directory' as const;
  name: string;
  children = new Map<string, FakeDirectoryHandle | FakeFileHandle>();
  /** Throw from removeEntry(). */
  failRemove = false;
  /** Configure files created through this directory (fault injection). */
  onCreateFile?: (file: FakeFileHandle) => void;

  constructor(name: string) {
    this.name = name;
  }

  addDirectory(name: string): FakeDirectoryHandle {
    const directory = new FakeDirectoryHandle(name);
    this.children.set(name, directory);
    return directory;
  }

  addFile(name: string, content = ''): FakeFileHandle {
    const file = new FakeFileHandle(name, content);
    this.children.set(name, file);
    return file;
  }

  async *entries(): AsyncGenerator<
    [string, FakeDirectoryHandle | FakeFileHandle]
  > {
    for (const entry of this.children) yield entry;
  }

  async getFileHandle(
    name: string,
    options: { create?: boolean } = {},
  ): Promise<FakeFileHandle> {
    const child = this.children.get(name);
    if (child instanceof FakeFileHandle) return child;
    if (child) throw new DOMException('Not a file', 'TypeMismatchError');
    if (options.create) {
      const created = this.addFile(name);
      this.onCreateFile?.(created);
      return created;
    }
    throw new DOMException(`No file: ${name}`, 'NotFoundError');
  }

  async getDirectoryHandle(
    name: string,
    options: { create?: boolean } = {},
  ): Promise<FakeDirectoryHandle> {
    const child = this.children.get(name);
    if (child instanceof FakeDirectoryHandle) return child;
    if (child) throw new DOMException('Not a directory', 'TypeMismatchError');
    if (options.create) {
      const directory = this.addDirectory(name);
      directory.onCreateFile = this.onCreateFile;
      return directory;
    }
    throw new DOMException(`No directory: ${name}`, 'NotFoundError');
  }

  async removeEntry(
    name: string,
    options: { recursive?: boolean } = {},
  ): Promise<void> {
    if (this.failRemove) throw new Error(`remove failed: ${name}`);
    const child = this.children.get(name);
    if (!child) throw new DOMException(`No entry: ${name}`, 'NotFoundError');
    if (
      child instanceof FakeDirectoryHandle &&
      child.children.size > 0 &&
      !options.recursive
    ) {
      throw new DOMException('Directory not empty', 'InvalidModificationError');
    }
    this.children.delete(name);
  }

  async queryPermission(): Promise<PermissionState> {
    return 'granted';
  }

  async requestPermission(): Promise<PermissionState> {
    return 'granted';
  }

  async isSameEntry(other: FileSystemHandle): Promise<boolean> {
    return other === (this as unknown as FileSystemHandle);
  }
}

/** Resolve a POSIX-relative path to a fake handle. */
export function fakeEntryAt(
  root: FakeDirectoryHandle,
  path: string,
): FakeDirectoryHandle | FakeFileHandle {
  let current: FakeDirectoryHandle = root;
  const segments = path.split('/').filter(Boolean);
  for (let index = 0; index < segments.length; index += 1) {
    const next = current.children.get(segments[index]);
    if (!next) throw new Error(`No entry: ${path}`);
    if (index === segments.length - 1) return next;
    if (!(next instanceof FakeDirectoryHandle)) {
      throw new Error(
        `Not a directory: ${segments.slice(0, index + 1).join('/')}`,
      );
    }
    current = next;
  }
  return current;
}

export function fakeTextAt(root: FakeDirectoryHandle, path: string): string {
  const entry = fakeEntryAt(root, path);
  if (!(entry instanceof FakeFileHandle)) throw new Error(`Not a file: ${path}`);
  return entry.text();
}

/** ProjectSource whose file map mirrors a fake directory tree. */
export function projectFromFake(
  root: FakeDirectoryHandle,
  name = 'demo',
): ProjectSource {
  const files = new Map<string, ProjectFile>();
  const walk = (directory: FakeDirectoryHandle, base: string) => {
    for (const [childName, child] of directory.children) {
      const path = base ? `${base}/${childName}` : childName;
      if (child instanceof FakeFileHandle) {
        files.set(path, {
          path,
          name: childName,
          handle: child as unknown as FileSystemFileHandle,
        });
      } else {
        walk(child, path);
      }
    }
  };
  walk(root, '');
  return {
    name,
    mode: 'handle',
    root: root as unknown as FileSystemDirectoryHandle,
    files,
    loadedDirectories: new Set(['']),
  };
}
