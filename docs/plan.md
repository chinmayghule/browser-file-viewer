# Plan

Tick-list of work. Read `intent.md` and `spec.md` first; tick items here only after
verification. History stays at the bottom, one line per shipped pass.

## Current batch: owner request (2026-12-18)

- [x] 1 File zoom: per-file zoom %; widget `[+] [ 75% ] [-]` with editable percentage
      and 5% steps; file-zoom shortcut configurable in settings with a default.
- [x] 2 Sidebar search: verify it opens the directory and shows the file name; load
      unloaded folders while searching.
- [ ] 3 Colored icons (sidebar file/folder types first).
- [ ] 4 Tabs reorder by drag, order persisted locally.
- [ ] 5 Sidebar drag-move of files and folders: transactional copy-verify-delete with
      rollback and progress; stress-test on `/projects/ecom-v0` only.
- [x] 6 Fonts: Inter + Cascadia Code (cursive dropped by owner).
- [ ] 7 Firefox freeze on large projects: reproduce with `/projects/ecom-v1`, profile,
      fix.
- [ ] 8 LSP for TS/JS in a worker, lazy-loaded.
- [ ] 9 Markdown block component: tables, top+bottom sticky scrollbars, fullscreen,
      wrap, mermaid, SVG, zoom/pan in fullscreen.
- [ ] 10 Home page with remembered projects, safe project close.
- [ ] 11 No-wrap code overflow: thin horizontal scrollbar at the bottom.
- [x] 12 Active file highlighted in the sidebar.
- [ ] 13 Rename files and folders in the sidebar.
- [x] 14 Sidebar left/right and draggable width (clamped, persisted).
- [ ] 15 Hardcoded-value audit: move colors, sizes and limits to tokens/constants.

## Verification gates

- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test:run`
- [ ] `pnpm build`
- [ ] Browser smoke on Chromium; Firefox/Safari fallback check.

## Decisions

- Static SPA only, no app server; file access through browser APIs.
- UI stack: Tailwind v4 + shadcn/ui on Base UI; ui-sdk for tree behavior.
- "Lean" applies to the shipped product (no backend, small bundle, fast), not to
  refusing proven tooling.
- Browser writes: no directory `move()` exists; use copy -> verify -> delete-source.
- Master files are living checklists, not essays.

## Shipped

- 2026-12-18 v1: viewer, tabs, markdown, highlighting, themes, zoom, settings, tests,
  CI. PR #1 squash `3ee3249` on `dev`.
- 2026-12-18 UI pass: Tailwind + shadcn/Base UI, lazy directory loading, browser-verified
  layout, 104 tests. Commit `7643f23` on `dev`.
