# Spec

What the app must do, as a checklist. A box is ticked only when the behavior is
implemented and verified (tests or browser). Why: `intent.md`. What is in flight:
`plan.md`.

## Project and files

- [x] FR1 Open a project: directory picker on Chromium (handle mode), otherwise
      `<input webkitdirectory>` (snapshot mode).
- [x] FR2 Handle mode lists directories lazily; only an expanded directory is read.
- [x] FR3 Snapshot mode builds the tree from the picked files; it is read-only.
- [x] FR4 Tree sorted directories-first, then case-insensitive by name.
- [x] FR5 Search filters by path/name; while searching, unloaded directories are
      listed in the background and matching branches are open with file names visible.
- [x] FR6 Tabs: open several files, activate, close; closing the active tab activates
      a neighbor.
- [x] FR7 Tabs reorder by drag; the order persists.
- [x] FR8 The file open in the viewer is highlighted in the tree.
- [ ] FR9 Rename a file or folder from the tree (handle mode; read-write permission;
      snapshot mode explains why not).
- [ ] FR10 Drag a file or folder onto another folder to move it on disk (handle mode):
      copy, verify, then delete the source; progress shown; partial copies rolled back.

## Reading

- [x] FR11 Markdown opens in preview; the toolbar toggles preview and raw.
- [x] FR12 Markdown is sanitized; fenced code is highlighted.
- [x] FR13 Markdown blocks (table, code, mermaid, svg) get block chrome: scrollbars on
      top and bottom while overflowing (sticky at the viewport edges), word-wrap toggle
      for code, copy button for code, fullscreen overlay, zoom/pan in fullscreen for
      mermaid and svg. Ordinary prose is not wrapped in chrome.
- [ ] FR14 Mermaid diagrams render lazily; inline SVG renders safely.
- [x] FR15 Code view: highlighting, line numbers, optional wrap, plain-text fallback.
- [x] FR16 Binary files are not previewed; a clear note is shown instead.
- [ ] FR17 TS/JS language intelligence from a web worker (diagnostics, hover,
      completion), loaded lazily; can be switched off in settings.

## Comfort

- [x] FR18 Themes light/dark/system; system follows the OS live.
- [x] FR19 App zoom (`Ctrl` `+/-/0`) and per-file zoom, remembered per file.
- [x] FR20 Zoom widget `[+] [ 75% ] [-]`: click the percentage to type a value;
      `+`/`-` step 5%.
- [x] FR21 The file-zoom shortcut is configurable in settings.
- [x] FR22 Settings: theme, app zoom, font size, font family, word wrap; persisted.
- [x] FR23 Fonts: Inter for UI and reading, Cascadia Code for code.
- [x] FR24 Status bar: path, lines, words, chars, mode, font size, app zoom, read-only.
- [x] FR25 Persistence: settings and per-file zoom survive reloads (`bfv:state`).
- [ ] FR26 Home page: recent projects, reopen with one click (permission prompt), close
      the current project safely. Reopening restores the last session: open tabs in
      their saved order, the active file, per-file modes and zooms, sidebar side and
      width - the workflow survives a reload once the directory is re-trusted.

## Shell

- [x] FR27 Sidebar sits left or right and resizes by dragging (min/max clamped); both
      persist.
- [x] FR28 Keyboard: `Ctrl+B` sidebar, `Ctrl+,` settings, `Ctrl+P` search, `Alt+W` close
      tab, `Ctrl+O` open project.
- [x] FR29 Keyboard-reachable controls, focus styles, ARIA tree/tabs, resize separator.

## Non-functional

- [x] NFR1 No network calls from the app, no backend, no telemetry; files stay local.
- [x] NFR2 Lean: small bundle; heavy features (mermaid, LSP) are lazy-loaded.
- [x] NFR3 Feature detection, never UA sniffing.
- [x] NFR4 Large input: highlighting skipped past 512 KB / 20k lines; reads capped at
      5 MB with a clear message.
- [x] NFR5 Unit tests for pure logic; Testing Library tests for the shell.
- [ ] NFR6 No hardcoded values in components: colors, sizes and limits live in tokens
      or named constants.
- [ ] NFR7 Large snapshot projects (thousands of files) open without freezing Firefox.
- [ ] NFR8 Cross-browser: every UI feature is verified in Firefox as well as Chromium
      before it counts as done. Chromium-only capabilities (File System Access API) are
      feature-detected and get a working fallback or a visible explanation in the same
      change - never a silently missing control. No API or CSS trick ships because it
      happens to work in Chrome.

## Data model and persistence

- Types in `src/lib/types.ts`: `ProjectSource` (`handle` | `snapshot`), `ProjectFile`,
  `FileNode`, `OpenTab`, `Settings`, `ViewMode`.
- localStorage `bfv:state` (zustand persist): `settings`, `fileZooms`, `sidebarOpen`.
  IndexedDB `bfv:recents` holds directory handles plus each project's last session
  (`tabs` with paths, modes and order, `activePath`); localStorage `bfv:last-project`
  points at the project to resume. No file contents persisted - restored tabs are
  re-read from disk after permission is re-granted.

## Browser matrix

| Capability           | Chromium | Firefox / Safari |
| -------------------- | -------- | ---------------- |
| Open directory       | picker   | folder input     |
| Browse / read / view | yes      | yes              |
| Rename / move        | yes      | no (explained)   |
