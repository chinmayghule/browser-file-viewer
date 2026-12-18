# Spec

## Functional requirements (v1)

- FR1 Open project: pick a directory via the File System Access API (Chromium) or a
  `<input webkitdirectory>` fallback (Firefox, Safari, and Chromium when the picker is
  unavailable). Build the full recursive file list.
- FR2 File tree: expand/collapse directories, sorted directories-first then files,
  case-insensitive. Clicking a file opens it.
- FR3 Tabs: open multiple files, activate, close. Closing the active tab activates a
  neighbor. Tabs show a per-file view mode.
- FR4 Markdown: `.md`/`.markdown` open in preview by default. Toolbar toggles preview
  and raw code. Preview is sanitized HTML with highlighted fenced code.
- FR5 Code view: highlighted code for common languages, line numbers, optional word
  wrap, plain text for unknown types.
- FR6 Themes: light, dark, system. System follows `prefers-color-scheme` live.
- FR7 Zoom: app-level zoom (keyboard and settings), per-file font size (keyboard and
  toolbar). Per-file sizes persist by path.
- FR8 Settings: theme, app zoom, default font size, font family, word wrap. Persisted.
- FR9 Search: sidebar input filters the file tree by path/name, case-insensitive.
- FR10 Rename: rename a file in handle mode after requesting read-write permission.
  Snapshot mode disables it with an explanation.
- FR11 Status bar: active file path, lines, words, characters, view mode, font size.
- FR12 Persistence: settings and per-file font sizes survive reloads via localStorage.

## Non-functional

- NFR1 No network calls from the app, no backend, no telemetry. Files stay local.
- NFR2 Lean: React + Vite + TS, plain CSS, no UI framework. Runtime dependencies are
  limited to react, react-dom, zustand, marked, dompurify, highlight.js, lucide-react.
- NFR3 Cross-browser: feature detection, not UA sniffing. Chromium gets write features;
  others degrade gracefully.
- NFR4 Accessibility: keyboard reachable controls, focus styles, ARIA for tree and tabs.
- NFR5 Large input: highlighting and markdown rendering skip beyond 512 KB or 20k lines
  and show plain text instead. File reads are capped at 5 MB with a clear message.
- NFR6 Tests: pure logic has unit tests; key components have testing-library tests.

## Architecture

Single-page app, no router.

```
src/
  lib/          pure logic: fs.ts, tree.ts, markdown.ts, highlight.ts, fileStats.ts, types.ts
  state/        store.ts (zustand, persisted settings)
  components/   sidebar/, viewer/, Tabs.tsx, StatusBar.tsx, SettingsPanel.tsx
  styles/       theme.css (variables), global.css, per-component CSS
```

Data flow: `fs` produces a `ProjectSource` (handles or snapshot files) -> `tree` builds
`FileNode` -> `store` holds project, tabs, contents, settings -> components render and
dispatch store actions.

## Data model

See `src/lib/types.ts`. Key types: `ProjectSource` (mode `handle` | `snapshot`),
`ProjectFile`, `FileNode`, `OpenTab`, `Settings`, `ViewMode`.

## Persistence keys

`localStorage` key `bfv:state` (zustand persist) holds `settings` and `fileFontSizes`.
No file contents are persisted.

## Browser matrix

| Capability            | Chromium | Firefox / Safari |
| --------------------- | -------- | ---------------- |
| Open directory        | picker   | folder input     |
| Browse / read / view  | yes      | yes              |
| Rename                | yes      | no (explained)   |

## Verification

`pnpm lint && pnpm typecheck && pnpm test:run && pnpm build` must pass. Manual smoke:
open a directory, open markdown and code files, toggle modes, change theme and zoom,
reload, confirm persistence.
