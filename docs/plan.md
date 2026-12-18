# Plan

## Phases

1. **Master files** - intent, spec, plan (this file).
2. **Contracts** - `src/lib/types.ts`, `src/state/store.ts`, test setup.
3. **Build wave** - delegated slices with strict file ownership, in two rounds:
   - Round 1 (parallel):
     - A `fs-core`: `src/lib/fs.ts`, `src/lib/tree.ts` + tests.
     - B `viewer-core`: `src/lib/markdown.ts`, `src/lib/highlight.ts`,
       `src/lib/fileStats.ts`, `src/components/viewer/*` + tests.
   - Round 2 (parallel, after round 1):
     - C `theme-settings`: `src/styles/*`, `src/components/SettingsPanel.tsx`,
       `src/hooks/useTheme.ts`.
     - D `shell-parts`: `src/components/sidebar/*`, `src/components/Tabs.tsx`,
       `src/components/StatusBar.tsx` + tests.
4. **Integration** - orchestrator wires `src/App.tsx`, keyboard shortcuts, app zoom,
   removes scaffold leftovers.
5. **Verification** - lint, typecheck, test, build, browser smoke via dev server.
6. **Delivery** - README, CI workflow, AGENTS.md, commit on feature branch, PR to dev.

## Status

- v1 shipped to `dev` (PR #1, squash `3ee3249`). `main` untouched.
- Current workstream: **UI quality pass** (below).

## Active workstream: UI quality pass

Owner feedback: the UI was never checked in a browser, the settings dialog was broken,
large projects freeze, zoom UX is wrong, and components lack visual separation.

- [x] Verify in a real browser with the `browse` extension (Chrome).
- [x] Root cause: `theme.css` was never imported, so every `var(--color-*)` was empty and
      the dialog had no surface. Fixed by loading the stylesheet.
- [x] Adopt Tailwind v4 + shadcn/ui on Base UI (`components.json`, `src/components/ui/`).
- [x] Zoom UX: remove the A-/A+ buttons; `Ctrl +/-/0` with a percentage in the status bar.
- [x] Use ui-sdk for the file tree behavior (roving focus, tree collection, virtualized
      rows) instead of hand-rolled state.
- [x] Lazy directory loading for handle mode: only read a directory when it is expanded
      (today the whole project is walked up front, which freezes on large repos).
- [x] Visual hierarchy pass: sidebar, tabs, toolbar, gutter and status bar must separate
      by surface and border, not just spacing.
- [x] Update tests for the new primitives; re-verify in the browser; CI green.
- [x] Commit and push the pass to `dev`.

## Contracts

### fs.ts (A)

```ts
export const supportsDirectoryPicker: boolean;
export async function openProjectWithPicker(): Promise<ProjectSource | null>;
export function openProjectFromFiles(files: FileList | File[]): ProjectSource;
export async function readFileText(project: ProjectSource, path: string): Promise<string>;
export async function renameProjectFile(
  project: ProjectSource, path: string, newName: string,
): Promise<ProjectSource>;
```

Rules: cap reads at 5 MB; skip unreadable entries; snapshot paths come from
`webkitRelativePath` (strip the root folder); handle-mode tree is read recursively;
rename requests read-write permission and rebuilds the file map.

### tree.ts (A)

```ts
export function buildTree(rootName: string, files: Iterable<ProjectFile>): FileNode;
export function filterTree(root: FileNode, query: string): FileNode | null;
```

Sort: directories first, then files, case-insensitive by name. Filter keeps matching
files and the directories that contain them.

### viewer (B)

```ts
// highlight.ts
export function languageForPath(path: string): string | undefined;
export function isMarkdownPath(path: string): boolean;
export function isBinaryPath(path: string): boolean;
export function highlightCode(code: string, language?: string): string;

// markdown.ts
export function renderMarkdown(source: string): string; // sanitized

// fileStats.ts
export interface FileStats { lines: number; words: number; chars: number; }
export function getFileStats(text: string): FileStats;
```

Components (props only, no store imports):

```ts
MarkdownPreview({ source, fontSize }: { source: string; fontSize: number })
CodeView({ code, language, fontSize, wordWrap }: { code: string; language?: string; fontSize: number; wordWrap: boolean })
Viewer({ path, name, content, mode, fontSize, wordWrap, onToggleMode }: ViewerProps)
```

`ViewerProps` lives in `types.ts`. Viewer renders the toolbar (path, preview/code
toggle for markdown) and picks MarkdownPreview or CodeView.

### store.ts (orchestrator, consumed by C and D)

See `src/state/store.ts`. Components read via `useViewerStore` selectors and call
actions. Persisted fields: `settings`, `fileFontSizes`.

### CSS tokens (Tailwind v4 theme in `src/index.css`)

shadcn semantic tokens drive the UI: `--background`, `--foreground`, `--card`,
`--popover`, `--primary`, `--secondary`, `--muted`, `--accent`, `--destructive`,
`--border`, `--input`, `--ring`, plus `--sidebar*`. Components use Tailwind utilities,
never ad-hoc palettes. Code highlighting variables live at the bottom of the file.

## Ownership rules

- Only edit files inside your slice. Shared contracts (`types.ts`, `store.ts`,
  `package.json`, `docs/`) are read-only for sub-agents.
- Every slice runs `pnpm exec tsc -b` and its tests before reporting done.
- CSS lives next to the component that imports it; theme variables only in
  `src/styles/theme.css`.
- No commits from sub-agents; the orchestrator commits.

## Decisions

- 2026-12-18: Static SPA only, no app server. File access through browser APIs
  (`ProjectSource` stays extensible for a future optional server mode). `file://` is not
  a target: ES modules need a real origin. Vite is only a dev/preview server.
- 2026-12-18: UI stack is Tailwind v4 + shadcn/ui with Base UI primitives; ui-sdk covers
  custom behaviors (file tree). "Lean" applies to the shipped product (no backend, small
  bundle, fast), not to refusing proven tooling.

## Acceptance gates

- All FRs in spec have a visible code path.
- `pnpm lint`, `pnpm typecheck`, `pnpm test:run`, `pnpm build` green.
- Manual smoke in Chromium and a fallback-mode check.
- AGENTS.md stays under ~40 lines.
