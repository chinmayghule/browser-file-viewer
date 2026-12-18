# Intent

## Problem

Reading a project's files usually means opening an editor or a terminal. Both are heavy
for "just look at this file". We want the VS Code feel (tree, tabs, search) in a browser
tab, with zero install and zero upload: files never leave the machine.

## Users

Developers, reviewers, and anyone who receives a folder of markdown or code and wants to
read it comfortably: docs folders, code drops, notes, generated reports.

## Goals

- Open a local directory as a "project" and browse it in a VS Code-like layout.
- Markdown-first reading: rendered preview by default, raw source on toggle.
- Syntax highlighting for common code languages.
- Comfort controls: light/dark/system themes, app zoom, per-file zoom remembered per file.
- Basic settings: font family, font size, word wrap, sidebar side and width.
- Lean: no backend, no accounts, no telemetry, small dependency budget.
- Cross-browser: full features on Chromium, read-only viewing elsewhere.

## Non-goals

- Editing and saving file contents. Rename and move are the only write operations, and
  only on Chromium.
- Git integration.
- Virtualized rendering of huge files (we cap instead).
- Mobile-first layout.

## Success criteria

A user can open a folder, find a file by name, open several files in tabs, read markdown
rendered or raw, see highlighted code with line numbers, and have theme, zoom, sidebar
and settings persist across reloads.
