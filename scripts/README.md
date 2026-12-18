# scripts

- `measure.sh [path-to-bfv]` - measures the server's idle footprint. It serves a
  temp dir on `127.0.0.1:0` (random port), then reports RSS in MB and idle CPU %
  from `/proc/<pid>/status` and `/proc/<pid>/stat` over a 5-second window.
  Needs only POSIX sh, `/proc` and coreutils; default binary is `./bfv`.
- `measure-web.mjs [--json]` - measures the web UI in headless Chromium: DOM
  nodes, JS heap before/after and Chromium process-tree RSS (blank baseline,
  loaded total, delta) over a generated ~500-file project. Run it with
  `node scripts/measure-web.mjs`; `PLAYWRIGHT_DIR` overrides Playwright's path.
