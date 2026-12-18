# AGENTS.md

Browser-only file viewer (React 19 + TypeScript + Vite, pnpm). No backend: files never leave the browser.

## Commands

- `pnpm install`
- `pnpm dev` - local app
- Verify before done: `pnpm lint` -> `pnpm typecheck` -> `pnpm test:run` -> `pnpm build`
- Single test: `pnpm test:run src/lib/tree.test.ts -t "sorts directories"`

## Read before changing behavior

- `docs/intent.md`, `docs/spec.md`, `docs/plan.md` - master files: goals, FRs, contracts, ownership. They are living checklists: tick plan items and spec FRs when verified.
- Web UI/CSS/JS work: consult the `modern-web-guidance` skill (`npx modern-web-guidance search "<2-5 word query>"`).
- Prose for reports/docs: `style-review` skill, rules in `.agent-style/RULES.md`.
- Before using ui-sdk: follow the `ui-sdk` skill if installed, and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, search `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md` next to it.

## Layout

- `src/lib/` pure logic: `fs.ts` (directory access), `tree.ts`, `markdown.ts`, `highlight.ts`, `fileStats.ts`, `types.ts` (shared contracts).
- `src/state/store.ts` - all app state (zustand; persists `settings`, `fileZooms` and `sidebarOpen` under `bfv:state`; recent projects and their last session live in IndexedDB `bfv:recents`).
- `src/components/` UI. Tailwind v4; theme tokens and global CSS in `src/index.css`; shadcn components on Base UI in `src/components/ui/`.

## Commits

- Work on `dev`, never `main` (protected).
- Commit atomically: one verified unit per commit - a feature with its tests, or a docs update - using conventional messages (`feat:`, `fix:`, `docs:`).
- Push after each commit: `git push origin dev`. Do not leave work sitting only on the local branch.
- Never commit unverified work: run the gates first.

## Cross-browser protocol

- Chromium-only is not done. Before a UI feature counts as verified, run it in Firefox too (Safari: no writable directory access). A Playwright Firefox harness reproduces the owner's Firefox: install `playwright` + `npx playwright install firefox` in a `/tmp` folder and drive the app.
- Capabilities are feature-detected (`showDirectoryPicker`, `ResizeObserver`, ...). Every absent capability needs a working fallback or an explained, visible limitation - never a silently missing control.
- Do not reach for an API or CSS trick because it works in Chrome. Check the Browser matrix in `docs/spec.md` first; if a capability is Chromium-only, design the fallback in the same change.
- Known Firefox traps in this app: CSS `zoom` multiplies layout sizes (Gecko caps layout at ~17.9M px, so Monaco's 16777200px sentinel must be divided by the zoom); Monaco swallows wheel and paging keys unless configured not to; thin scrollbars are nearly invisible without an explicit `scrollbar-color`.

## Gotchas

- Two project modes: `handle` (File System Access API, Chromium) and `snapshot` (`<input webkitdirectory>`). Rename works only in handle mode. Feature-detect, never UA-sniff.
- Destructive file-operation tests (rename, move, copy+delete) run only on `/home/paradox/projects/ecom-v0`, never on this repo. Synthetic scale tests go in `/tmp` copies (snapshot mode is read-only).
- Browser-only: no Node APIs in app code. No network calls, no uploads - privacy is a product requirement.
- Dev builds expose `window.viewerStore` for browser checks (ecom-v0 lives at `/home/paradox/projects/ecom-v0` on the owner machine).
- Lean means the shipped product, not the process: no backend, small fast bundle, quiet UI. Judge dependencies by what they cost the user, not by asceticism.
