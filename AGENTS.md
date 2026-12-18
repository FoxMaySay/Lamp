# inksss Project Collaboration Guide

## Project Positioning

inksss moke is an AI short-drama script generation desktop app: a one-line synopsis expands into a whole-season structure, per-episode hooks, character profiles, and shootable dialogue.

Current stage: local demo. Generation is simulated with sample data in `src/renderer/src/data/demo.ts`; no model backend is wired yet.

## Core Tech Stack

| Purpose | Technology |
|---|---|
| Desktop runtime | Electron 45 (`src/main`, `src/preload`) |
| Build | electron-vite 6 — one config builds main / preload / renderer; Vite 8 (Rolldown) |
| UI framework | Vue 3.5, `<script setup lang="ts">`, Vue Router 5 (hash history) |
| Styling | Tailwind CSS 4, CSS-first (`@theme inline` / `@custom-variant` / `@utility`) in `src/renderer/src/style.css` |
| Headless primitives | reka-ui (dialog, dropdown, select, tabs, tooltip, switch, toggle group) |
| Icons | `lucide-vue-next`, Lucide set only |
| Variants | `class-variance-authority` + `cn()` (`clsx` + `tailwind-merge`) in `src/renderer/src/lib/utils.ts` |
| State | No Pinia. `createGlobalState` / `useStorage` / `useColorMode` from `@vueuse/core` |
| Fonts | Self-hosted `@fontsource` (Inter Variable, JetBrains Mono Variable, Instrument Serif); no remote font requests |
| Language | TypeScript 5.9.3, **pinned** — `vue-tsc` 3.4 needs the TS JavaScript API that TS 7's native compiler drops |
| Packaging | electron-builder 26 (`electron-builder.yml`); `out/` is build output, `dist/` holds installers |
| Package manager | npm (`package-lock.json`); Node >= 20.19 |

Do not add a second solution for anything above — another UI kit, icon set, state library, CSS framework, or bundler. If a replacement is truly required, state the reason and the migration impact first.

## Architecture

Three processes, one shared type contract:

| Layer | Location | Runs in | May use |
|---|---|---|---|
| Main | `src/main/index.ts` | Node | Electron main APIs, `node:*` |
| Preload | `src/preload/index.ts` | Renderer, privileged | `contextBridge`, `ipcRenderer` |
| Renderer | `src/renderer/src/**` | Chromium | Vue, DOM — no Node |
| Shared | `src/shared/types.ts` | — | Types only, no runtime code |

Path aliases: `@renderer/*` → `src/renderer/src/*`, `@shared/*` → `src/shared/*`. Use them instead of deep relative paths across layers. `src/preload/index.d.ts` augments `Window.api` and is included by both tsconfigs.

## IPC Contract

The renderer reaches the main process only through `window.api`. Every capability is one method on `ElectronApi` (`src/shared/types.ts`), implemented in `src/preload/index.ts`, handled in `src/main/index.ts`.

1. **Channel names are `domain:action`** — `app:info`, `dialog:open-text-file`, `shell:open-user-data`, `app:greeting`.
2. **Request/response** uses `ipcMain.handle` + `ipcRenderer.invoke`; the preload method casts the result to the shared type. Expose narrow methods, never `ipcRenderer` itself.
3. **Main → renderer pushes** use `webContents.send`; the preload subscription returns an unsubscribe function, and components call it in `onUnmounted` (see `App.vue`).
4. **Payload types live in `src/shared/types.ts`** — never inline in a component or duplicated in preload. Add the method to `ElectronApi` first, then implement both sides.
5. **Failures surface as rejected promises**. The renderer catches them and reports through `useToast`, not `alert`.

## Security Defaults

`contextIsolation: true`, `nodeIntegration: false`, the CSP meta tag in `src/renderer/index.html`, and `setWindowOpenHandler` → system browser. Keep all four.

`sandbox: false` is a deliberate tradeoff so the preload can resolve its dependencies. If a preload ever needs only `ipcRenderer` / `contextBridge`, flip it back to `true`.

## Directory Layout

```
src/
├─ main/index.ts             # window, IPC handlers, lifecycle
├─ preload/index.ts          # contextBridge → window.api
├─ preload/index.d.ts        # Window.api typing
├─ shared/types.ts           # cross-process type contract
└─ renderer/
   ├─ index.html             # CSP + mount point
   └─ src/
      ├─ main.ts             # createApp + router + style.css
      ├─ App.vue             # shell: sidebar, top bar, RouterView, palette, toaster
      ├─ style.css           # design tokens + base layer
      ├─ router/index.ts     # hash routes, meta.title
      ├─ pages/*.vue         # route views (StudioPage / LibraryPage / SettingsPage)
      ├─ components/ui/      # shared primitives (Button, Card, Badge, Field, Input…)
      ├─ components/layout/  # shell chrome (AppSidebar, TopBar, CommandPalette)
      ├─ composables/        # createGlobalState singletons
      ├─ data/demo.ts        # sample content
      └─ lib/utils.ts        # cn()
```

## Vue and TypeScript Constraints

1. `<script setup lang="ts">` and the Composition API.
2. This is plain Vite — **there are no auto-imports**. Import Vue, VueUse, reka-ui, and local modules explicitly.
3. Use `defineModel` for `v-model` and type the model. Use `withDefaults(defineProps<…>(), …)` for optional props.
4. A component that accepts layout overrides declares `class?: string`, sets `defineOptions({ inheritAttrs: false })`, and merges with `cn(…, props.class)` — see `Button.vue`.
5. Avoid `any`, non-null assertions, and untyped IPC payloads; map external data to a type at the boundary.
6. Register global listeners in `onMounted` and remove them in `onUnmounted`.
7. A new page is a route entry in `src/renderer/src/router/index.ts` with `meta.title`; keep the catch-all redirect.

## UI Component Layer

`src/renderer/src/components/ui/**` is the only shared primitive layer. **Check it before writing markup** — it already covers buttons, cards, badges, fields, inputs, selects, tabs, switches, tooltips, toasts, and empty states.

- `components/layout/**` is shell chrome; `pages/**` are route views. Page-specific layout stays inline in the page.
- **Dialogs, dropdowns, selects, tabs, tooltips, and switches use reka-ui primitives.** Focus trapping, Escape handling, and portal placement come from reka-ui; build on it rather than hand-rolling.
- **Icons are Lucide only**, imported from `lucide-vue-next`; keep the stroke weight consistent with the surrounding components.
- **Variants go through `cva`.** Add a variant to the component instead of styling it at the call site.
- **Copy is Chinese**, written directly in templates and data files. The app is single-locale.

### Design Tokens

All color, radius, shadow, font, and animation values come from `src/renderer/src/style.css`. Use the Tailwind classes they generate; hardcode no hex or `rgb()` value. The values follow the HeroUI default theme (https://heroui.com/react/DESIGN.md): hue-285.8 neutrals, HeroUI blue accent, `color-mix()`-derived hovers and softs, base radius 8px with cards and fields at 12px, disabled opacity 0.5.

| Group | Tokens |
|---|---|
| Surfaces | `canvas`, `surface`, `surface-2`, `surface-3`, `default`, `default-hover`, `fill`, `fill-hover`, `segment`, `overlay` |
| Borders | `line`, `line-strong` |
| Text | `ink`, `ink-soft`, `muted` |
| Accent | `accent`, `accent-hover`, `accent-soft`, `accent-soft-foreground`, `accent-ink` |
| Status | `success`, `success-soft`, `success-soft-foreground`, `warning`, `warning-soft`, `warning-soft-foreground`, `danger`, `danger-hover`, `danger-soft`, `danger-soft-hover`, `danger-soft-foreground`, `danger-ink` |
| Overlays | `backdrop` |
| Shape | `rounded-card` (12px), `shadow-soft`, `shadow-overlay`, `shadow-field`, `shadow-field-hover`, `shadow-field-focus` |
| Type | `font-sans`, `font-mono`, `font-display` |
| Motion | `animate-fade-in`, `animate-rise`, `animate-pulse-soft`, `animate-slide-in` |
| Window chrome | `drag-region`, `no-drag` |

- Cards and fields draw their edge with a 1px ring shadow (`shadow-soft` / `shadow-field`), not a border; add a border only for dashed placeholders.

- The window chrome is a custom title bar: the strip is `drag-region`, and every interactive child opts out with `no-drag`.
- Dark mode is the `.dark` class on `<html>`, owned by `useAppearance` (`useColorMode`). Do not add a second theme mechanism.
- `BrowserWindow.backgroundColor` in `src/main/index.ts` must match the default theme's canvas, or the window flashes the wrong color before first paint.

## State and Composables

- **No global store.** App-wide singletons use `createGlobalState` from `@vueuse/core`: `useAppearance`, `usePreferences`, `useRuntimeInfo`.
- **Persisted preferences** use `useStorage` with an `inksss:` key prefix.
- **Fire-and-forget UI state** (the toast queue) is a module-level `ref` in `composables/useToast.ts`.
- A composable returns refs and functions; components own the lifecycle calls.

## Sample Data

`src/renderer/src/data/demo.ts` is illustrative content, not model output. Every block rendered from it carries the sample marker — `Badge variant="sample"` or the `sample-outline` utility — so placeholder numbers never read as real generation results.

## Comment Conventions

Comments are written in **English**, and only one kind is allowed: the file description block at the very top of a code file.

**File top**: a `/** … */` block (or `/* … */` in CSS) whose first line states the file's responsibility in one sentence; add a blank line and then only the non-obvious constraints, compatibility reasons, or side effects a reader cannot infer from the code. In `.vue` files it goes on the first line inside `<script setup lang="ts">`.

```ts
/**
 * Type contract shared by the main process, the preload bridge and the renderer.
 *
 * Types only: nothing here survives compilation, so the three layers cannot drift apart.
 */
```

**Nothing else may be commented.** No inline `//` notes, no section markers (`// ---------- name ----------`), no JSDoc on individual symbols, props or interfaces, no commented-out code, no TODOs, and no `<!-- … -->` in HTML. When a block needs explaining, rename it or extract a function instead.

Tooling directives such as `/// <reference …>`, `// @ts-expect-error` and `/* @vite-ignore */` are not comments; they stay exactly where the tool requires them.

## Development Workflow

0. The governing principle for all code: low coupling, high readability, high maintainability, high extensibility, explicit error handling, and no over-abstraction.
1. Work in the current workspace by default; only create a worktree when the user explicitly asks.
2. Before changing code, read the relevant source and its call sites; reuse the existing pattern.
3. Change only what the requirement touches; no drive-by refactoring.
4. After finishing, remove the unused imports, dead branches, stale copy, and duplicate implementations this change produced.
5. Unless the user says otherwise, do not launch the app or a browser to check visuals — verify by reading the code.

## Build and Verification

| Command | Purpose |
|---|---|
| `npm run dev` | Dev mode: Vite HMR for the renderer, main/preload restart on change |
| `npm run typecheck` | Both tsconfigs (`tsc` for main/preload, `vue-tsc` for renderer) |
| `npm run lint` | antfu's shared ESLint preset (`eslint.config.mjs`), no writes |
| `npm run lint:fix` | Same preset with `--fix`, rewrites files |
| `npm run build` | Typecheck, then emit `out/` |
| `npm run pack:dir` | Unpacked build in `dist/win-unpacked` |
| `npm run dist:win` / `dist:mac` / `dist:linux` | Installers |

**`npm run typecheck` is the gate** — run it after any change under `src/`; `npm run lint` must also pass before you hand work back.

Formatting is automated: `simple-git-hooks` installs a `pre-commit` hook through the root `prepare` script, and `lint-staged` runs `eslint --fix` over staged JS/TS/Vue/JSON/Markdown/YAML files before restaging them. Commits therefore arrive formatted; run `lint:fix` instead of hand-fixing style. Prettier is not installed, and the config is the single source of formatting truth.

## Testing Constraints

1. The project is in active development with fast-changing features; do not write tests.
2. Do not add or run e2e tests.

## Git Constraints

1. Do not roll back or overwrite the user's existing changes.
2. Do not create branches, commit, or push without the user's request.
3. A commit is a single sentence in this format:

```text
<emoji> <type>：<english description>
```

Common types:

- `✨ feat`：New features.
- `🐞 fix`：Bug fixes.
- `🌈 style`：Style adjustments.
- `🎈 perf`：Performance optimization.
- `📃 docs`：Documentation changes.
- `🦄 refactor`：Refactoring.
- `🧪 test`：Test-related.

Example: `✨ feat：generation results support exporting storyboard drafts`
