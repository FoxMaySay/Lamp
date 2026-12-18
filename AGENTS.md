# inksss Agent Guide

## Project

inksss is a local Electron workbench for short-drama scripts. Main and renderer share types through `src/shared`; persistence is a local JSON store. Use the current workspace and keep changes scoped to the request.

## Stack and boundaries

- Electron 45 with electron-vite 6; Vue 3, Vue Router, TypeScript 5.9.3, Tailwind CSS 4.
- Use existing dependencies and patterns. Do not introduce competing UI, icon, state, styling, or build libraries without explaining the reason and migration impact.
- Main (`src/main`) owns Node and Electron work. Renderer (`src/renderer/src`) uses Vue and browser APIs only. Shared (`src/shared`) contains framework-free types and pure functions.
- Preload (`src/preload`) exposes narrow `window.api` methods only. Add IPC types in `src/shared/types/`, implement the bridge in preload, and handle channels in `src/main/ipc.ts`. Use `domain:action` channels and `ApiResult<T>` responses; renderer calls go through `call()` and surface failures with `useToast`.
- Preserve `contextIsolation`, disabled `nodeIntegration`, sandboxing, CSP, and external handling of opened links. Preload imports only Electron APIs.
- Use `@renderer/*` and `@shared/*` aliases for cross-layer imports.

## Implementation rules

- Use Vue `<script setup lang="ts">` and Composition API. There are no auto-imports; import dependencies explicitly.
- Avoid `any`, non-null assertions, and untyped IPC payloads. Validate and type external data at boundaries.
- Reuse `src/renderer/src/components/ui/**` before creating shared UI. Use reka-ui for dialogs, dropdowns, selects, tabs, tooltips, and switches; Lucide for icons; `cva` for component variants.
- Put all UI copy in both Chinese and English locale bundles and access it through vue-i18n. New pages need a router entry and `meta.titleKey`.
- Use design tokens from `src/renderer/src/style.css`; do not hardcode colors. Keep the existing `.dark` / `useAppearance` theme mechanism and custom title-bar drag regions.
- Keep IPC-backed state in the existing domain composables and route calls through `call()`. Persist preferences with `useStorage` and the `inksss:` key prefix. Components own composable lifecycle calls.
- Register global listeners on mount and remove them on unmount.
- Code comments are English file headers only: state the file purpose, then any non-obvious constraint. Required tooling directives are allowed.

## Workflow

- Before editing, read relevant files and call sites; follow existing patterns and avoid unrelated refactoring.
- Preserve user changes. Remove only dead code or stale copy introduced by your change.
- Do not launch the app for visual checks unless requested.
- After changes under `src/`, run `npm run typecheck` and `npm run lint`. Do not write tests or add/run e2e tests.
- Use pnpm as the package manager; keep `pnpm-lock.yaml` authoritative and leave `package-lock.json` untouched.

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
