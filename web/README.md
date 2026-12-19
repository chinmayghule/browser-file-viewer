# bfv web

Solid 2 + CodeMirror 6 frontend for bfv, built with Vite and styled with Tailwind v4
and Solid UI.

```bash
pnpm install
pnpm dev        # Vite dev server
pnpm build      # tsc -b + vite build -> dist/
pnpm test       # vitest (store logic)
pnpm test:e2e   # Playwright smoke, Chromium + Firefox (boots its own bfv)
```
