# AGENTS.md

Local web code editor: Go server (`server/`) + Solid/CodeMirror 6 frontend (`web/`).
Files never leave the machine. Product rules: `docs/intent.md`, `docs/spec.md`,
`docs/plan.md` - living checklists; tick items only when verified.

## Commands

- Web: `cd web && pnpm install`, `pnpm dev`, `pnpm build` (runs `tsc -b` + vite).
- Server: `cd server && go vet ./... && go test ./... && go build ./...`.
- Budget: `scripts/measure.sh` reports the server's idle RSS and CPU from /proc;
  `scripts/measure-web.mjs` measures the frontend's DOM, JS heap and browser RSS.
- Web tests: `cd web && pnpm test` (vitest) and `pnpm test:e2e` (Playwright smoke,
  Chromium + Firefox).
- Verify before done: every applicable gate above, plus a browser smoke for UI work.

## Layout

- `server/`: Go module. `cmd/bfv` entrypoint; `internal/server` (mux, auth, WS hub),
  `internal/fsops` (path safety, atomic save), `internal/watch` (fsnotify), `internal/lsp`
  (process manager, JSON-RPC framing), `internal/assets` (embedded `web/dist`).
- `web/`: Vite + Solid 2 + TypeScript. CodeMirror 6 lives here; no React. Styling is
  Tailwind v4 + Solid UI (the shadcn port for Solid, over `@ui-sdk/solid`) with the
  old app's oklch tokens; shared styles live under `web/src/styles/`, generated
  components under `web/src/components/ui/`.
- `docs/`: master files.

## Environment

- Fedora: install Go with `sudo dnf install golang`; Node + pnpm for `web/`.
- Destructive file-operation tests run only on `/home/paradox/projects/ecom-v0`,
  never on this repo. The server can now write anywhere it is pointed - same rule.
- Cross-browser: `web/e2e` runs Chromium and Firefox via Playwright; browsers must
  be installed once with `pnpm exec playwright install`.

## Commits

- Work on `dev`, never `main` (protected).
- Commit atomically - one verified unit per commit - and push after each:
  `git push origin dev`. Small pushes; each phase in `plan.md` must end green so the
  work can stop at any point.

## Gotchas

- Keep files small: a source file should stay under 500 lines and a test file under
  800. Exceptions are generated files (embedded assets, generated CSS), fixtures/data,
  and single-purpose protocol tables - note the reason in the file header when you
  exceed it. Split by concern instead of growing a file.
- Security is a feature: bind 127.0.0.1, token on every request (constant-time
  compare), Host + Origin checks on the WebSocket upgrade.
- Saves are atomic (temp + fsync + rename + dir fsync) and preserve file mode.
- fsnotify is not recursive: add watches per directory while walking.
- No external network calls from the app; no telemetry.
- Never UA-sniff: feature-detect. The browser only renders - filesystem work is Go's.
