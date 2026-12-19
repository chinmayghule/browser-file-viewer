# Browser File Viewer

A local, VS Code-like code editor that runs in the browser. One Go binary serves a
Solid + CodeMirror frontend and owns all filesystem access, so every browser gets the
same features: browse a project tree, edit files with atomic saves, preview markdown
and mermaid, search the project, watch it for changes, and get LSP diagnostics, hover
and completion.

Nothing leaves the machine: the server binds 127.0.0.1 only, every request carries a
per-session token, and there is no telemetry.

## Quick start

```bash
make server   # build the web app, embed it, build ./bfv
./bfv ~/code/some-project
```

`bfv` prints a URL with a session token and opens the browser. Flags: `-addr`
(listen address, loopback only) and `-open=false`.

## Development

- Web: `cd web && pnpm install`, `pnpm dev`, `pnpm build` (runs `tsc -b` + vite).
- Web tests: `pnpm test` (vitest), `pnpm test:e2e` (Playwright smoke, Chromium +
  Firefox; builds and boots its own bfv).
- Server: `cd server && go vet ./... && go test ./...`, `go run ./cmd/bfv <dir>`.
- `make run` builds everything and serves the current directory.

Requires Go 1.26+ and Node 22+ with pnpm.

## Structure

```
server/   Go server: filesystem API, watcher, LSP bridge, embedded frontend
web/      Solid 2 + CodeMirror 6 frontend (Vite, Tailwind v4, Solid UI)
docs/     master files: intent, spec, plan
scripts/  budget measurement helpers
```

`AGENTS.md` holds the short version for coding agents.

## License

MIT
