# Spec

What the app must do, as a checklist. A box is ticked only when the behavior is
implemented and verified (tests or browser). Why: `intent.md`. What is in flight:
`plan.md`.

## Server (Go, localhost only)

- [x] FR1 Run and bind: `bfv [project-dir]` serves on 127.0.0.1 only and prints the URL
      with a random per-session token; every request is token-checked (query or header,
      constant-time compare); the Host header must be loopback; the WebSocket upgrade
      validates Origin. (Origin checked live: a foreign Origin is refused with 403,
      same-origin and native clients without an Origin header upgrade.)
- [x] FR2 Static app: the built frontend is embedded in the binary (`go:embed`); hashed
      assets cache immutable, `index.html` no-cache.
- [x] FR3 Listing: one directory level per request (`os.ReadDir`), directories first
      then case-insensitive by name; no in-memory file cache.
- [x] FR4 Read: content streamed with `http.ServeContent` (Range, mtime); editor loads
      are capped, binary and oversized files are refused with a clear reason. (Raw
      streaming endpoint `GET /api/raw` serves any regular file with Range support;
      editor reads keep the 5MiB cap and binary refusal.)
- [x] FR5 Save: atomic - temp file in the same directory, fsync, rename, directory
      fsync - and the original permissions are preserved; a failed save leaves the
      original untouched.
- [x] FR6 Path safety: every requested path is cleaned and confined to the project
      root; NUL bytes, `..` escapes and symlink escapes are rejected.
- [x] FR7 Search: content search runs server-side, streams results, is cancelable and
      skips `.git`, `node_modules`, `dist`, `build`.
- [x] FR8 Watch: recursive fsnotify (watches added per directory), debounced, pushed
      over the WebSocket; same ignore list; overflow triggers a rescan.
- [x] FR9 LSP: language servers spawn lazily per file type, JSON-RPC stdio is bridged
      to the WebSocket, and an idle server is shut down and killed after a timeout.
      (Verified live: typescript-language-server was reaped ~10m25s after the last
      client message - the first reaper tick past the 10m idle timeout - while the
      client stayed connected. The shutdown is silent in bfv's log.)

## Web (Solid + CodeMirror 6)

- [x] FR10 Layout: sidebar tree, tab strip, editor pane, status bar; sidebar left or
      right and resizable by dragging; both persist.
- [x] FR11 Tree: virtualized rows, lazy one-level loading, directories-first sort,
      active file highlighted.
- [x] FR12 Tabs: open, activate, close (closing the active tab activates a neighbor),
      reorder by drag; order persists with the session.
- [x] FR13 Editing: one `EditorView` with a swapped `EditorState` per tab; Ctrl+S
      saves; a dirty marker per tab; an external change never overwrites a dirty
      buffer silently.
- [x] FR14 Languages: syntax loads dynamically per file type (TS/JS, Go, Python,
      Markdown, JSON at minimum); plain-text fallback.
- [x] FR15 LSP: diagnostics, hover and completion from the server bridge; can be
      switched off in settings.
- [x] FR16 Markdown: rendered preview toggles with raw; sanitized; block chrome for
      code, tables, mermaid and SVG; mermaid renders lazily.
- [x] FR17 Search: a project search panel shows streamed server results and opens
      matches.
- [x] FR18 Comfort: themes light/dark/system, app zoom, per-file zoom, font family and
      size, word wrap; all persisted.
- [x] FR19 Session: the last project and its open tabs (paths, order, active file,
      modes) restore after a reload.
- [x] FR20 Status bar: path, language, cursor position, mode, dirty state.
- [x] FR21 Keyboard: Ctrl+B sidebar, Ctrl+, settings, Ctrl+P search, Alt+W close tab,
      Ctrl+S save.
- [x] FR22 Project switching: the UI opens any folder - the server browses the
      filesystem for a picker and switches the active root at runtime, restarting the
      watcher and resetting the LSP. (`POST /api/root`, `GET /api/browse`, optional CLI
      directory; web home screen, folder picker, recents and per-root sessions.)
- [ ] FR23 Quick open: Ctrl+P opens a VS Code-like palette that fuzzy-searches every
      file and folder in the project, with keyboard navigation.
- [ ] FR24 Tree multi-select: files and folders can be multi-selected (Ctrl/Shift) and
      acted on together.
- [ ] FR25 Delete: files and folders can be deleted from the tree, with confirmation.
- [ ] FR26 Editor indentation: the editor uses tabs or spaces, with a configurable
      indent size.
- [ ] FR27 Fonts: Inter and Cascadia Code are available in the editor font settings.

## Non-functional

- [x] NFR1 Security and privacy: loopback only, token, Origin check, CSP, no
      telemetry, no external network calls; files never leave the machine.
- [x] NFR2 Budgets: the server stays under 50MB RSS at idle with near-zero idle CPU;
      the frontend stays within 45-100MB RSS on a real project. (Measured: server
      8.2MB RSS and 0.2% idle CPU; browser RSS delta +83-90MB, JS heap 9.9MB.)
- [x] NFR3 Cross-browser: identical features in Chromium, Firefox and Safari - the
      server does all filesystem work; verified in at least Chromium and Firefox.
      (Chromium and Firefox verified; Safari cannot run on this Linux machine.)
- [ ] NFR4 Lean frontend: small bundle; heavy features (mermaid, LSP, extra grammars)
      lazy-load. (Heavy features are lazy chunks - 319 split assets; the main chunk is
      913KB minified, 307KB gzip. Measured, but whether the main chunk counts as
      "small" is a judgment left open.)
- [x] NFR5 Tests: Go unit tests for server logic, vitest for web logic and shell,
      Playwright smoke for cross-browser checks. (Go suite green, 12 vitest tests,
      `web/e2e/smoke.spec.ts` runs Chromium and Firefox via `pnpm test:e2e`.)
- [x] NFR6 No hardcoded values: colors, sizes and limits live in tokens or named
      constants. (Audited web/src and server/: chrome colors moved to tokens.css,
      zoom/sidebar/file limits to lib/constants.ts, Go limits named; the duplicated
      shadcn palette was removed.)
- [x] NFR7 Large projects: a 35k-file project browses without freezing. (35,007
      files: root listing 295ms, a 5,000-file directory expands in 82ms with 42 DOM
      rows, worst interaction 309ms at 30,000 entries, server ~13MB RSS.)
- [ ] NFR8 Responsive: the layout adapts to narrow windows and small screens.
- [ ] NFR9 Accessibility: a reduce-motion option, and UI contrast stays readable in
      both themes.

## Data model and persistence

- Server: the project root is optional - `bfv [project-dir]` opens one at start and
  `POST /api/root` switches it at runtime (`GET /api/info` reports it, `GET /api/browse`
  feeds the folder picker); the token is per run; nothing is persisted server-side.
- Web localStorage: settings, per root the session (tab paths, order, active path,
  modes - `bfv-sessions`, at most 10 roots, the old single `bfv-session` blob still
  migrates) and the recents list (`bfv-recents`). No file contents are persisted.
- Wire: HTTP JSON for listings, reads and saves; WebSocket for watch events, search
  streams and LSP traffic.

## Browser matrix

The server owns filesystem access, so every browser gets the same features.

| Capability          | Chromium | Firefox | Safari |
| ------------------- | -------- | ------- | ------ |
| Browse / read / edit | yes     | yes     | yes    |
| LSP / search / watch | yes     | yes     | yes    |
