# Plan

Tick-list of work. Read `intent.md` and `spec.md` first; tick items here only after
verification. History stays at the bottom, one line per shipped pass.

Every phase below ends green (all gates pass) and with its own small push to `dev`, so
the work can stop after any phase without leaving a broken tree.

## Pivot: Go server + Solid/CodeMirror editor (2026-12-18)

Turn the browser-only viewer into a local vscode.dev-style editor: Go backend owns all
filesystem access, minimalist Solid frontend, CodeMirror 6 editing. Owner decisions:
Solid, Go server only (no File System Access API path), editable with atomic saves,
phase 1 includes LSP (TS/JS/Go/Py), markdown preview + mermaid, server-side search and
the live file watcher; git status/diff and the terminal come later. Commit the old UI
batch first (done: `29ecdfd`), restructure in place, keep the old React app until the
new one reaches parity, then delete it.

- [x] P0 Skeleton: Go toolchain available; `server/` Go module; `web/` Vite + Solid
      scaffold; AGENTS commands and layout rewritten. (web/ `9e818e6`, docs `09af04b`,
      server module + HTTP API `0ccc3d0`-next.)
- [x] P0.5 Styling stack: Tailwind v4 + Solid UI (the shadcn port for Solid, over
      `@ui-sdk/solid`), old-app tokens and fonts, styles split by concern under
      `web/src/styles/`. (`8b008f9`.)
- [x] P1 Server core: bind 127.0.0.1, per-session token (URL query/header), Origin check
      on WS; embedded frontend; FS API - lazy one-level listing, streaming read, atomic
      save (temp + rename), path-traversal guard, size caps. Go tests. One push per
      endpoint group. (Auth, loopback guard, tree/read/save/raw endpoints, search, watch
      hub, embedded frontend with SPA fallback and token cookie done; WS Origin check
      verified live - a foreign Origin gets 403, same-origin and native clients
      upgrade; Go tests green.)
- [x] P2 Web shell: layout (sidebar tree, tab strip, editor pane, status bar); virtualized
      tree fed by the server; tabs; one CodeMirror EditorView with swapped EditorState per
      tab; dynamic language loading; Ctrl+S save. Push: `feat(web): editor shell`.
      (Layout, lazy tree, tabs, CM6 editor with per-tab state, dynamic languages and save
      are done and verified in Chrome and Firefox; virtualization, changed-on-disk banner
      and drag-reorder of tabs are done.)
- [x] P3 Search + watcher: server-side content search endpoint; fsnotify watcher pushed
      over WebSocket (ignore .git/node_modules/dist/build); search panel and live tree
      refresh. Push: `feat: search and live file watching`. (Server `35d1070`; web panel
      streams NDJSON results and opens hits; live tree refresh verified in Chrome.)
- [x] P4 LSP: Go process manager (lazy spawn per file type, JSON-RPC stdio <-> WebSocket,
      idle kill) + frontend LSP client; diagnostics, hover, completion. Push per language.
      (TS/JS verified end to end including the live idle shutdown; Go/Py are configured
      but their servers are not installed here. Follow-up: an idle-but-connected editor
      loses its server after 10 minutes and the client does not reconnect.)
- [x] P5 Markdown + mermaid: port the rendered preview, block chrome, lazy mermaid.
      (Preview with sanitized HTML, tables, code fences and lazy mermaid plus the
      raw/preview toggle done; block chrome ported - sticky scrollbars, fullscreen
      overlay with zoom/pan, copy buttons - verified in Chrome and Firefox.)
- [x] P6 Comfort + polish: themes, app/per-file zoom, font settings, sidebar layout,
      session restoration; cross-browser verification; RAM/CPU measurement against the
      budget (server < 50MB idle, near-zero CPU; frontend 45-100MB). (Session restore
      of tabs, order, active file, modes and expanded dirs; settings panel - theme
      light/dark/system, editor font size, app zoom, sidebar width, word wrap, LSP;
      verified in Chrome and Firefox; budgets: server 8.2MB RSS and 0.2% idle CPU,
      frontend +83-90MB RSS.)
- [x] P7 Retirement: delete the old React app and its deps; final docs pass. (Old
      React app, its configs, lockfile and node_modules removed; README, CI and AGENTS
      rewritten for the Go + Solid tree.)

## Owner issue batch (2026-12-19)

Seventeen issues from owner testing, grouped into parallel workstreams (one worktree
each, merged in order with the full gates). Numbers are the owner's.

- [ ] W1 Search (#8): Ctrl+P is not the VS Code-like file/folder quick open it was in
      the old app - there is none, the shortcut just focuses the content-search input;
      rebuild fuzzy quick open over files and folders with a VS Code-like palette UI
      (keyboard nav), verified on ecom-v0 with `app.module.ts`; revisit the
      content-search UI at the same time.
- [ ] W2 Tree ops: (#2) a file moved from the root into a folder cannot be moved back
      to the root (ecom-v0: `.dockerignore` into `shared/`); (#4) multi-select of
      files/folders (Ctrl/Shift) with bulk actions; (#5) delete files/folders from the
      tree (server endpoint + confirmation); (#9) closing a project leaves the old
      project's content in the sidebar.
- [ ] W3 Persistence (#3): reopening the app restores nothing - the session is only
      written on root switches, never when tabs or expanded dirs change.
- [ ] W4 Rendering: (#10) mermaid diagrams do not render in the markdown preview;
      (#11) SVG files do not render.
- [ ] W5 Editor settings: (#12) file zoom steps 5% and snaps to the next step from any
      manual value (110 -> 115, 117 -> 120, never 117 + 5); (#13) the file font family
      setting does not apply, and Inter + Cascadia Code are missing; (#14) indentation
      settings - tabs or spaces, indent size.
- [ ] W6 UI polish: (#1) the sidebar visibility toggle stays on the left when the
      sidebar is moved right - it should read as part of the sidebar; (#7) contrast
      issues on many elements; (#15) squircle shapes on UI elements; (#16) animate the
      sidebar open/close; (#17) accessibility options - reduce motion.
- [ ] W7 Responsiveness (#6): the layout does not adapt to narrow windows.
- [ ] W8 Store split: `web/src/state/store.ts` is 844 lines - split it by concern
      (state shape + defaults, settings/session persistence, search, tree ops, tabs,
      root switching), keeping the exported store API stable and tests green. New rule
      in AGENTS.md: source files under 500 lines, tests under 800, exceptions
      (generated files, fixtures, protocol tables) noted in the file header.

## Verification gates

- [x] `web/`: `pnpm test`, `pnpm test:e2e`, `pnpm build` (the build runs `tsc -b`, the
      typecheck; no linter is configured yet)
- [x] `server/`: `go vet ./...`, `go test ./...`, `go build ./...`
- [x] Browser smoke on Chromium and Firefox (`web/e2e` via `pnpm test:e2e`)
- [x] Budgets: server RSS and idle CPU; frontend memory on a real project (8.2MB,
      0.2% idle; browser +83-90MB)

## Decisions

- Framework: Solid (fine-grained reactivity, TSX, ~7KB) over Preact/Svelte/vanilla.
- Go server owns all file access; the browser never touches the filesystem API.
- Editing with atomic saves; markdown preview stays a first-class mode.
- CodeMirror 6 with a single EditorView and per-tab EditorState.
- Repo restructure in place: `server/` (Go) + `web/` (Solid). Old app at the root until
  parity, then removed in one commit.
- Lean means the shipped product: small bundle, fast UI, quiet server - not asceticism.
- Commits: atomic, on `dev`, pushed after each verified unit (`AGENTS.md`).
- At most 2 subagents run concurrently (owner, 2026-12-19 - machine load). Prefer the
  light worker for small, precisely scoped tasks.

## Shipped

- 2026-12-18 v1: viewer, tabs, markdown, highlighting, themes, zoom, settings, tests,
  CI. PR #1 squash `3ee3249` on `dev`.
- 2026-12-18 UI pass: Tailwind + shadcn/Base UI, lazy directory loading, browser-verified
  layout, 104 tests. Commit `7643f23` on `dev`.
- 2026-12-18 owner batch: per-file zoom widget, tab/tree drag, move/rename engine, home
  page + recents, markdown blocks, LSP (TS/JS, lazy Monaco), virtualization, fonts,
  colored icons, sidebar placement/width, no-wrap scrollbar, 172 tests. Commit
  `fd868ad` on `dev`.
- 2026-12-18 session persistence: tabs, order, active file and modes restore on
  reopen after permission; sidebar state persisted; 179 tests.
- 2026-12-19 reliability pass: recents saved before the tree loads; restore no longer
  clobbers the saved session (guard set atomically); search walk capped and yielding;
  Monaco height/layout guards, duplicate-model guard and an error boundary with the
  static fallback; LSP on/off setting; dev-only `window.viewerStore` hook.
- 2026-12-19 UX pass: markdown chrome only for code/diagrams/tables (prose keeps
  typography spacing), copy button on code blocks, flat VS Code-like search results,
  reload file / reload project actions, snapshot projects remembered by name so
  Firefox and Safari restore sessions after re-picking the folder; 184 tests.
- 2026-12-19 Firefox LSP text vanishing at app zoom above ~106%: Monaco's 16777200px
  `.lines-content` sentinel overflows Gecko's 17895697px maximum layout size once
  zoomed, so the element collapsed to 0x0 and clipped every line (gutter stayed).
  The sentinel is now divided by app x file zoom in index.css; verified in Firefox
  at 120% and 120% x 150%, and unchanged in Chromium.
- 2026-12-19 tabs strip rework, LSP scroll fix, close-project confirmation; 188 tests.
  Commit `29ecdfd` on `dev` (pushed).
- The open items of the 2026-12-18 owner batch (5/7/10/13: real-browser move/rename,
  Firefox freeze, home reopen prompt, on-disk rename) are superseded by the pivot;
  the tree virtualization and Firefox lessons carry over.
- 2026-12-19 editor e2e smoke: `web/e2e` Playwright smoke on Chromium and Firefox;
  it exposed lost keystrokes typed while a tab's language/LSP still loads - the state
  now installs synchronously and the language is swapped in via a Compartment.
- 2026-12-19 P7 retirement: the old React app is gone - src/, its configs, lockfile
  and node_modules deleted; README and CI now cover server/ + web/ only.
- 2026-12-19 NFR6 pass: magic colors, sizes and limits moved to tokens and named
  constants across web and server; web declares every dependency it uses; LSP idle
  shutdown verified live.
- 2026-12-19 NFR7 large-project check: a 35k-file project browses smoothly after
  restoring the full-height chain; DOM rows stay at 42 and the worst interaction
  measured 309 ms at 30,000 entries.
- 2026-12-19 UI parity push (worktrees A-D): settings/shortcuts/persistence parity,
  tree rename/move (server POST /api/move), colored file icons, viewer header with
  zoom/reload/preview, markdown fidelity with theme-aware syntax highlighting,
  tab-strip/sidebar/status-bar/empty-state chrome. A right-side sidebar grid bug
  (main column dropped into an implicit row) was found and fixed. All merged to dev.
- 2026-12-19 open any folder: `bfv` starts rootless and the server switches roots at
  runtime (`POST /api/root`, `GET /api/browse`); the web app gets a home screen with
  recents and a folder picker, per-root sessions (legacy blob migrated), and the
  editor remounts on every switch. Verified with vitest and the Chromium/Firefox
  Playwright smoke, including a rootless boot.
