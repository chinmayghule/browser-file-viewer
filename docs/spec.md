# Spec

What the app must do, as a checklist. A box is ticked only when the behavior is
implemented and verified (tests or browser). Why: `intent.md`. What is in flight:
`plan.md`.

## Server (Go, localhost only)

- [ ] FR1 Run and bind: `bfv [project-dir]` serves on 127.0.0.1 only and prints the URL
      with a random per-session token; every request is token-checked (query or header,
      constant-time compare); the Host header must be loopback; the WebSocket upgrade
      validates Origin. (Bind, token, Host check and constant-time compare done;
      Origin validation on upgrade still to verify.)
- [x] FR2 Static app: the built frontend is embedded in the binary (`go:embed`); hashed
      assets cache immutable, `index.html` no-cache.
- [x] FR3 Listing: one directory level per request (`os.ReadDir`), directories first
      then case-insensitive by name; no in-memory file cache.
- [ ] FR4 Read: content streamed with `http.ServeContent` (Range, mtime); editor loads
      are capped, binary and oversized files are refused with a clear reason. (Editor
      read with cap and binary refusal done; raw streaming endpoint in progress.)
- [x] FR5 Save: atomic - temp file in the same directory, fsync, rename, directory
      fsync - and the original permissions are preserved; a failed save leaves the
      original untouched.
- [x] FR6 Path safety: every requested path is cleaned and confined to the project
      root; NUL bytes, `..` escapes and symlink escapes are rejected.
- [x] FR7 Search: content search runs server-side, streams results, is cancelable and
      skips `.git`, `node_modules`, `dist`, `build`.
- [x] FR8 Watch: recursive fsnotify (watches added per directory), debounced, pushed
      over the WebSocket; same ignore list; overflow triggers a rescan.
- [ ] FR9 LSP: language servers spawn lazily per file type, JSON-RPC stdio is bridged
      to the WebSocket, and an idle server is shut down and killed after a timeout.
      (All implemented with tests; the idle shutdown is not yet verified live.)

## Web (Solid + CodeMirror 6)

- [ ] FR10 Layout: sidebar tree, tab strip, editor pane, status bar; sidebar left or
      right and resizable by dragging; both persist. (Layout done; sidebar side and
      drag-resize missing - width is set in settings.)
- [x] FR11 Tree: virtualized rows, lazy one-level loading, directories-first sort,
      active file highlighted.
- [x] FR12 Tabs: open, activate, close (closing the active tab activates a neighbor),
      reorder by drag; order persists with the session.
- [x] FR13 Editing: one `EditorView` with a swapped `EditorState` per tab; Ctrl+S
      saves; a dirty marker per tab; an external change never overwrites a dirty
      buffer silently.
- [x] FR14 Languages: syntax loads dynamically per file type (TS/JS, Go, Python,
      Markdown, JSON at minimum); plain-text fallback.
- [ ] FR15 LSP: diagnostics, hover and completion from the server bridge; can be
      switched off in settings. (Working; the settings switch is not wired yet.)
- [ ] FR16 Markdown: rendered preview toggles with raw; sanitized; block chrome for
      code, tables, mermaid and SVG; mermaid renders lazily. (Preview, sanitizing,
      mermaid done; block chrome in progress.)
- [x] FR17 Search: a project search panel shows streamed server results and opens
      matches.
- [ ] FR18 Comfort: themes light/dark/system, app zoom, per-file zoom, font family and
      size, word wrap; all persisted. (Theme, app zoom, font size done; per-file zoom,
      font family and word wrap missing.)
- [x] FR19 Session: the last project and its open tabs (paths, order, active file,
      modes) restore after a reload.
- [ ] FR20 Status bar: path, language, cursor position, mode, dirty state. (Path,
      lines, mode and dirty done; language and cursor position missing.)
- [ ] FR21 Keyboard: Ctrl+B sidebar, Ctrl+, settings, Ctrl+P search, Alt+W close tab,
      Ctrl+S save. (Ctrl+, Ctrl+P and Ctrl+S done; Ctrl+B and Alt+W missing.)

## Non-functional

- [ ] NFR1 Security and privacy: loopback only, token, Origin check, CSP, no
      telemetry, no external network calls; files never leave the machine.
- [ ] NFR2 Budgets: the server stays under 50MB RSS at idle with near-zero idle CPU;
      the frontend stays within 45-100MB RSS on a real project.
- [ ] NFR3 Cross-browser: identical features in Chromium, Firefox and Safari - the
      server does all filesystem work; verified in at least Chromium and Firefox.
- [ ] NFR4 Lean frontend: small bundle; heavy features (mermaid, LSP, extra grammars)
      lazy-load.
- [ ] NFR5 Tests: Go unit tests for server logic, vitest for web logic and shell,
      Playwright smoke for cross-browser checks.
- [ ] NFR6 No hardcoded values: colors, sizes and limits live in tokens or named
      constants.
- [ ] NFR7 Large projects: a 35k-file project browses without freezing.

## Data model and persistence

- Server: the project root comes from the CLI argument; the token is per run; nothing
  is persisted server-side.
- Web localStorage: settings, and per project the session (tab paths, order, active
  path, modes). No file contents are persisted.
- Wire: HTTP JSON for listings, reads and saves; WebSocket for watch events, search
  streams and LSP traffic.

## Browser matrix

The server owns filesystem access, so every browser gets the same features.

| Capability          | Chromium | Firefox | Safari |
| ------------------- | -------- | ------- | ------ |
| Browse / read / edit | yes     | yes     | yes    |
| LSP / search / watch | yes     | yes     | yes    |
