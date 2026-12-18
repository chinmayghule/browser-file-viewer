# Intent

## Problem

Reading and editing a project's files usually means opening a heavyweight editor or a
terminal. We want the VS Code feel (tree, tabs, search, language intelligence) in a
browser tab, backed by a tiny local server: run one binary in a project directory, open
localhost, and work. Files never leave the machine - the server is local, there is no
cloud.

The browser's File System Access API is Chromium-only and limited, so a local Go server
owns all filesystem access instead. Every browser (Firefox, Safari included) then gets
the same full feature set: read, edit, search, watch.

## Users

Developers who want a fast, light editor for local projects without Electron, and
reviewers who receive a folder of code or docs and want to read and edit it comfortably.

## Goals

- Open a local directory as a "project", served by the Go backend, in a VS Code-like layout.
- Read *and edit* files: CodeMirror 6 editor, atomic saves, markdown rendered preview as a first-class mode.
- Language intelligence (LSP) for TypeScript/JavaScript, Go and Python via native language servers spawned lazily by the Go process.
- Server-side search, live file watching pushed to the UI.
- Comfort controls carried over: themes, app and per-file zoom, font settings, sidebar layout.
- Cross-browser by construction: the browser only renders; all filesystem work happens in Go.
- Lean: Go server under ~50MB RAM at idle with near-zero CPU; minimalist frontend (45-100MB RAM budget), no client-side indexing.

## Non-goals

- Cloud hosting, accounts, multi-user, telemetry.
- Git integration in phase 1 (status/diff streaming is a later phase).
- Embedded terminal in phase 1 (xterm.js is a later phase if wanted).
- Mobile-first layout.
- Heavy frontend frameworks or UI kits (React, Redux, large component libraries).

## Success criteria

A user runs one Go binary in a folder, opens the printed localhost URL in any browser,
sees the file tree, opens files in tabs, edits and saves them safely, gets LSP
diagnostics and completions, searches the project, and sees external file changes
update live - all with the UI staying responsive and the server staying quiet at idle.
