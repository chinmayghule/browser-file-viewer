/** Shared domain types. Contracts are frozen; see docs/plan.md. */

export type ViewMode = 'preview' | 'code';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ProjectMode = 'handle' | 'snapshot';

/** A node in the project tree. Paths are POSIX-relative to the project root. */
export interface FileNode {
  name: string;
  path: string;
  kind: 'file' | 'directory';
  children?: FileNode[];
}

/** A file inside an opened project. Handle mode has a handle, snapshot mode a File. */
export interface ProjectFile {
  path: string;
  name: string;
  handle?: FileSystemFileHandle;
  file?: File;
  size?: number;
  lastModified?: number;
}

/** An opened project directory. */
export interface ProjectSource {
  name: string;
  mode: ProjectMode;
  root: FileSystemDirectoryHandle | null;
  files: Map<string, ProjectFile>;
  /** Handle mode: directory paths already listed from disk (lazy loading). */
  loadedDirectories?: Set<string>;
}

/** An open file tab. */
export interface OpenTab {
  path: string;
  name: string;
  mode: ViewMode;
}

/** User settings, persisted. */
export interface Settings {
  theme: ThemeMode;
  appZoom: number;
  fontSize: number;
  fontFamily: string;
  wordWrap: boolean;
}

/** Props for the Viewer component. */
export interface ViewerProps {
  path: string;
  name: string;
  content: string;
  mode: ViewMode;
  fontSize: number;
  wordWrap: boolean;
  onToggleMode: () => void;
}
