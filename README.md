# Browser File Viewer

A lean, VS Code-like file viewer that runs entirely in the browser. Open a local
directory, browse its tree, and read files in tabs. Nothing is uploaded: the app has no
backend and makes no network calls.

## Features

- Open a project directory (File System Access API on Chromium, folder input elsewhere).
- File tree with collapsible directories, file search, and tabs. Directories are read
  lazily, so large projects open instantly.
- Markdown preview by default, with a toggle to the raw source.
- Syntax highlighting, line numbers, word count, and word wrap.
- Light, dark, and system themes.
- App zoom (`Ctrl` `+` / `-` / `0`) and per-file font size, remembered per file.
- Settings for font family, font size, word wrap, and zoom.
- Rename files on Chromium (other browsers are read-only).

## Development

```bash
pnpm install
pnpm dev        # start the app
pnpm lint       # oxlint
pnpm typecheck  # tsc -b
pnpm test:run   # vitest
pnpm build      # typecheck + production build
```

Requires Node 22+ and pnpm.

## Structure

```
docs/           master files: intent, spec, plan
src/lib/        pure logic (fs access, tree, markdown, highlighting, stats)
src/state/      zustand store (persisted settings and per-file font sizes)
src/components/ UI: sidebar, tabs, viewer, status bar, settings
src/components/ui/ shadcn components on Base UI
```

Stack: React 19 + TypeScript + Vite, Tailwind CSS v4, shadcn/ui with Base UI
primitives, ui-sdk for tree behavior. `AGENTS.md` holds the short version for coding
agents.

## Browser support

Chromium gets directory handles and rename. Firefox and Safari can open folders through
the standard directory input and view files read-only.

## License

MIT
