# Plan

Tick-list of work. Read `intent.md` and `spec.md` first; tick items here only after
verification. History stays at the bottom, one line per shipped pass.

## Current batch: owner request (2026-12-18)

- [x] 1 File zoom: per-file zoom %; widget `[+] [ 75% ] [-]` with editable percentage
      and 5% steps; file-zoom shortcut configurable in settings with a default.
- [x] 2 Sidebar search: verify it opens the directory and shows the file name; load
      unloaded folders while searching.
- [x] 3 Colored icons (sidebar file/folder types first).
- [x] 4 Tabs reorder by drag, order persisted locally. (Owner confirmed: order
      persists across reloads when tabs were open; saved per project with the
      session and covered by the restore test.)
- [ ] 5 Sidebar drag-move of files and folders: transactional copy-verify-delete with
      rollback and progress; stress-test on `/home/paradox/projects/ecom-v0` only. (Engine, tests,
      store and UI done; real on-disk move/rename not yet tested in a browser.)
- [x] 6 Fonts: Inter + Cascadia Code (cursive dropped by owner).
- [ ] 7 Firefox freeze on large projects: reproduce with `/home/paradox/projects/ecom-v1`,
      profile, fix. (Chrome: O(n) tree build + virtualized tree fixed the freeze; search's
      background walk is now capped at 200 directories per query and yields between
      loads. Firefox still unverified.)
- [x] 8 LSP for TS/JS in a worker, lazy-loaded, switchable off in settings.
- [x] 9 Markdown block component: tables, top+bottom sticky scrollbars, fullscreen,
      wrap, mermaid, SVG, zoom/pan in fullscreen. (Code blocks highlight with hljs;
      LSP applies to opened files.)
- [ ] 10 Home page with remembered projects, safe project close. (Home page, recents
      list and safe close done; the project is remembered before the tree loads so a
      slow project can no longer lose its recents entry. Reopening restores the last
      session - tabs and order, active file, modes, zooms, sidebar state - verified
      in Chrome with a real handle; the real permission prompt still needs an owner
      check. Reopening auto-fires when the browser still trusts the directory.)
- [x] 11 No-wrap code overflow: thin horizontal scrollbar at the bottom.
- [x] 12 Active file highlighted in the sidebar.
- [ ] 13 Rename files and folders in the sidebar. (Folder rename confirmed in Chrome;
      real on-disk rename still to test with item 5 on `/home/paradox/projects/ecom-v0`.)
- [x] 14 Sidebar left/right and draggable width (clamped, persisted).
- [x] 15 Hardcoded-value audit: move colors, sizes and limits to tokens/constants.

## Verification gates

- [x] `pnpm lint`
- [x] `pnpm typecheck`
- [x] `pnpm test:run`
- [x] `pnpm build`
- [ ] Browser smoke on Chromium; Firefox/Safari fallback check. (Chromium done;
      Firefox pending.)

## Decisions

- Static SPA only, no app server; file access through browser APIs.
- UI stack: Tailwind v4 + shadcn/ui on Base UI; ui-sdk for tree behavior.
- "Lean" applies to the shipped product (no backend, small bundle, fast), not to
  refusing proven tooling.
- Browser writes: no directory `move()` exists; use copy -> verify -> delete-source.
- Session persistence: the directory handle and the project's session (tab paths,
  modes, order, active file) live together in IndexedDB; restoring re-reads files
  from disk after the browser re-grants permission. Snapshot projects cannot be
  restored (no handle). Search indexes at most 200 unloaded directories per query.
- Master files are living checklists, not essays.

## Shipped

- 2026-12-18 v1: viewer, tabs, markdown, highlighting, themes, zoom, settings, tests,
  CI. PR #1 squash `3ee3249` on `dev`.
- 2026-12-18 UI pass: Tailwind + shadcn/Base UI, lazy directory loading, browser-verified
  layout, 104 tests. Commit `7643f23` on `dev`.
- 2026-12-18 owner batch: per-file zoom widget, tab/tree drag, move/rename engine, home
  page + recents, markdown blocks, LSP (TS/JS, lazy Monaco), virtualization, fonts,
  colored icons, sidebar placement/width, no-wrap scrollbar, 172 tests. Commit
  `fd868ad` on `dev` (not pushed yet).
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
