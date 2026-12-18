# AGENTS.md

Browser-only file viewer (React 19 + TypeScript + Vite, pnpm). No backend: files never leave the browser.

## Commands

- `pnpm install`
- `pnpm dev` - local app
- Verify before done: `pnpm lint` -> `pnpm typecheck` -> `pnpm test:run` -> `pnpm build`
- Single test: `pnpm test:run src/lib/tree.test.ts -t "sorts directories"`

## Read before changing behavior

- `docs/intent.md`, `docs/spec.md`, `docs/plan.md` - master files: goals, FRs, contracts, ownership.
- Web UI/CSS/JS work: consult the `modern-web-guidance` skill (`npx modern-web-guidance search "<2-5 word query>"`).
- Prose for reports/docs: `style-review` skill, rules in `.agent-style/RULES.md`.
- Before using ui-sdk: follow the `ui-sdk` skill if installed, and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, search `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md` next to it.

## Layout

- `src/lib/` pure logic: `fs.ts` (directory access), `tree.ts`, `markdown.ts`, `highlight.ts`, `fileStats.ts`, `types.ts` (shared contracts).
- `src/state/store.ts` - all app state (zustand; persists `settings` + `fileFontSizes` under `bfv:state`).
- `src/components/` UI. Plain CSS; theme variables in `src/styles/theme.css` (token list in plan.md).

## Gotchas

- Two project modes: `handle` (File System Access API, Chromium) and `snapshot` (`<input webkitdirectory>`). Rename works only in handle mode. Feature-detect, never UA-sniff.
- Browser-only: no Node APIs in app code. No network calls, no uploads - privacy is a product requirement.
- Lean means the shipped product, not the process: no backend, small fast bundle, quiet UI. Judge dependencies by what they cost the user, not by asceticism.
