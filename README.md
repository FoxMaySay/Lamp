# Lamp

**English** | [简体中文](README.zh-CN.md)

A local-first desktop app for inspiration notes and personal tasks.

Lamp is a single-user Electron app for capturing ideas and tracking personal tasks: a masonry board of Markdown-aware sticky notes, a month calendar for scheduled tasks, a Linear-style task list, plus a small settings hub for appearance, language and storage. There is no login, account, backend or telemetry — notes, tasks and preferences live in a local SQLite database, and nothing is ever uploaded.

## Features

### Calendar

- Month grid that shows the tasks due on each day, with overflow folded into a "N more" action.
- Previous / next month, Today, selected-day paging and All / Open / Done filters; arrow keys move the selected day and PageUp / PageDown change the month.
- Selected-day agenda with inline quick add, one-click completion toggle and the shared task detail dialog.

### Tasks

- Status-grouped list (Todo / In progress / Done / Canceled) with collapsible groups, status filters and Urgent / Today / Starred quick filters.
- Quick capture with `C` then `Enter`; priority (none to urgent), starring, due date and recurrence edited inline on each row.
- Due-date popover with today / tomorrow / next week presets and none / daily / weekly / monthly recurrence rules.
- Markdown description, metadata and deletion confirmation in a modal detail dialog; each completed recurring occurrence is saved as a completed task (counted in stats and the heatmap) and the next occurrence is scheduled automatically.
- Due dates are local calendar days, with semantic colors for overdue and due-today tasks.

### Inspiration board

- Masonry board with 2 / 3 / 4 columns, remembered per device.
- Inline editing with a click, `Esc` to cancel and `⌘/Ctrl + Enter` to save.
- Markdown preview for notes that use it; plain notes keep their line breaks.
- Drag the bottom handle to resize a note; the height is persisted.
- Pin a note to the top, or delete it after a confirmation.
- Empty, loading and failure states with a retry action.

### Settings

- Light / dark / eye-care / follow-system theme.
- Chinese and English interface.
- Storage overview (database file, WAL cache, note and task content), WAL checkpoint + VACUUM cleanup, and a shortcut to the user data folder.
- Offline update check: it only verifies the bundled version and never contacts a server.

### Navigation

- Sidebar with current inspiration, tasks and their projects, calendar, statistics and settings, plus a command palette (`⌘K` / `Ctrl+K`) for pages, theme and language.

## Tech stack

| Layer | Choice |
| --- | --- |
| Runtime | Electron 45 (sandboxed renderer, context isolation, preload bridge) |
| Build | electron-vite 6, Vite 8, electron-builder 26 |
| UI | Vue 3 (`<script setup>`), Vue Router 5 (hash history), Reka UI, Tailwind CSS 4 |
| i18n | vue-i18n (Chinese and English) |
| Markdown | markdown-it |
| Persistence | `node:sqlite` (`DatabaseSync`) in the main process — no native dependencies |
| Language | TypeScript 5.9, pnpm |

## Getting started

Requires Node.js >= 20.19.0 and pnpm.

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts the Vite dev server and the Electron window together. Renderer changes hot-reload; main and preload changes restart the main process.

| Command | Description |
| --- | --- |
| `pnpm dev` | Run in development mode |
| `pnpm start` | Preview the built app (run `pnpm build` first) |
| `pnpm typecheck` | Type-check main, preload and renderer |
| `pnpm lint` | Lint with ESLint (no writes) |
| `pnpm lint:fix` | Lint and auto-fix |
| `pnpm build` | Type-check and build to `out/` |
| `pnpm pack:dir` | Unpacked app directory |
| `pnpm dist:win` / `dist:mac` / `dist:linux` | Installers (NSIS / DMG / AppImage) |

`pnpm-lock.yaml` is authoritative. A pre-commit hook runs `lint-staged` with `eslint --fix` on staged files.

## Data and privacy

- **Database:** `app.getPath('userData')/lamp.db` (SQLite, WAL mode) — macOS `~/Library/Application Support/lamp/lamp.db`, Windows `%APPDATA%\lamp\lamp.db`, Linux `~/.config/lamp/lamp.db`. Open the folder from **Settings → Storage management**.
- **What is stored:** inspiration notes, personal tasks and main-process preferences. The app ships without sample notes or tasks.
- **Renderer preferences:** interface language, theme, task filter and board column count live in `localStorage` under the `lamp:` key prefix.
- **Offline behavior:** no login, no cloud sync, no telemetry, no network requests of any kind.
- **Recovery:** a corrupt database is renamed to `lamp.db.corrupt-<timestamp>` and a fresh empty one is created. To back up, quit the app and copy `lamp.db` (plus `lamp.db-wal` if present).

## Project structure

```text
src/
  main/       Electron main process: window, IPC, SQLite store, domain services
  preload/    Narrow window.api bridge exposed to the renderer
  renderer/   Vue 3 app: task list, board, settings, components, composables, i18n bundles
  shared/     Framework-free types and pure utilities
docs/
  DATABASE.md SQLite schema and persistence strategy (in Chinese)
```

Main and renderer share types and pure functions through `@shared`; the renderer never touches Node, the database or the filesystem directly.

## Documentation

- [Database schema](docs/DATABASE.md) — tables, indexes and read/write strategy (in Chinese).

## License

MIT
