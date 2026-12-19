# Lamp

**English** | [简体中文](README.zh-CN.md)

A local-first desktop workbench for writing short-drama scripts.

Lamp takes a short-drama script from idea to export: manage scripts, write scene by scene in a block-based editor, outline the story in Markdown, build character cards with relationships, group shots into storyboards, and export to Markdown, HTML or PDF. It is a single-user Electron app with no account, no backend and no telemetry — all data stays in a local SQLite database, and the optional AI assistant talks only to the endpoint you configure yourself.

## Features

### Script workspace

- Script library with search, starred / archived groups, sorting, and grid or list views.
- Create, rename, star, archive, restore and delete scripts.
- Trash with restore, permanent delete, and automatic purge after 30 days.
- Command palette (`⌘K` / `Ctrl+K`) for navigation, appearance and language.

### Writing workbench

- Block-based screenplay editor with nine block types: scene heading, action, character, dialogue, transition, note, shot, sound and subtitle.
- Scene headings with four fields (number, shot, place, time), `@` character mentions, consecutive dialogue, multi-block selection and autosave.
- 13 shot types with framing schematics, per-scene character count and estimated duration.
- Scenes page for titles, locations, cast, ordering and deletion.
- Outline page with Markdown editing and preview, character count and unsaved-change guard.
- Storyboard page with shots grouped by scene.

### Characters

- Character cards with portrait (cropped to 512×512), bio and speech style.
- Directed relationships between characters, with notes.
- Scene appearances and dialogue counts per character.

### Inspiration notes

- Sticky-note board with 2 / 3 / 4 columns, inline editing, drag-to-resize, pinning and deletion.

### Shot library

- Every shot type with its framing schematic; choose which shots appear in the editor's shot picker.

### AI assistant (optional, bring your own key)

- Right-rail assistant on the write page, configured in Settings with an OpenAI-compatible or Anthropic Messages endpoint, API key and model.
- Streaming replies, multiple conversations, retry, continue, queued messages, and runs that survive navigation and app restarts.
- The model proposes block edits instead of writing directly; you review and apply, discard or revert them. Stale proposals are detected with a scene revision fingerprint.
- `@` references to scenes, characters, props, storyboards and the outline; `/handle` skills; model-side `invoke_skill`; token budgeting, usage tracking and `/compact` context checkpoints.
- Configuration is verified against the endpoint before saving.

### Skills

- Unified writing-skill library: built-in core skills, a browsable catalog, create / upload / import, enable / disable, and per-skill AI exposure, pinned shortcuts and argument hints.

### Settings and appearance

- Local creator profile, light / dark / eye-care / system theme, Chinese and English interface.
- Storage usage overview, shortcut to the user data folder, and a local-only update check.

### Export

- Markdown, HTML and PDF from the workbench settings dialog.
- Export all scenes, the current scene or a custom range.
- Optional watermark for HTML and PDF, remembered per script.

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

- **Database:** `app.getPath('userData')/lamp.db` (SQLite, WAL mode) — macOS `~/Library/Application Support/lamp/lamp.db`, Windows `%APPDATA%\lamp\lamp.db`, Linux `~/.config/lamp/lamp.db`. Open the folder from **Settings → User data folder**.
- **What is stored:** all scripts (scenes, blocks, outline, characters, relationships, props, storyboards), inspiration notes, writing skills, creator profile, AI conversations and preferences. The app ships without demo scripts; only two core writing skills are seeded on first run.
- **Renderer preferences:** interface language, theme, workbench view, panel widths and per-script export watermarks live in `localStorage` under the `lamp:` key prefix.
- **AI configuration:** provider, base URL, API key and model are stored in the local database. The API key is stored in plain text on disk; the app makes network requests only to the endpoint you configure.
- **Offline behavior:** no login, no cloud sync, no telemetry, no update server. "Check for updates" only verifies the bundled version locally.
- **Recovery:** a corrupt database is renamed to `lamp.db.corrupt-<timestamp>` and a fresh empty one is created. To back up, quit the app and copy `lamp.db` (plus `lamp.db-wal` if present).

## Project structure

```text
src/
  main/       Electron main process: windows, IPC handlers, SQLite store, domain services, AI runtime
  preload/    Narrow window.api bridge exposed to the renderer
  renderer/   Vue 3 app: pages, components, composables, i18n locale bundles
  shared/     Framework-free types, pure utilities, AI prompts, skill catalog
docs/
  DATABASE.md SQLite schema, tables, migrations and persistence strategy (in Chinese)
```

Main and renderer share types and pure functions through `@shared`; the renderer never touches Node, the database or the filesystem directly.

## Documentation

- [Database schema](docs/DATABASE.md) — tables, indexes, migrations and read/write strategy (in Chinese).

## License

MIT
