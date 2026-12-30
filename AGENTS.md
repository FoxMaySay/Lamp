## Project

Lamp is a local, single-user Electron app for inspiration notes and personal tasks. There is no login, account, backend, telemetry, or network request: notes, tasks and preferences are all read and written locally through the main process. Main and renderer share types and pure functions through `src/shared`; persistence is a local SQLite database at `app.getPath('userData')/lamp.db` via `node:sqlite` (schema documented in `docs/DATABASE.md`). Use the current workspace and keep changes scoped to the request.

## Pages

- `/tasks`: the personal task list — status-grouped rows with priority, due date, a Markdown description and a Linear-style detail panel.
- `/inspiration`: the inspiration board — a masonry wall of Markdown-aware sticky notes with 2/3/4 columns, inline editing, drag-to-resize heights, pinning and deletion.
- `/calendar`: the month calendar — tasks due on each day, month paging, Today, selected-day agenda, quick add and the shared task detail dialog.
- Page headers: never render an eyebrow/kicker line above the page title (including on new pages); prefix the title with a short thick accent (`bg-accent`) vertical bar.
- `/stats`: the statistics page — overview counters, task breakdowns by status/priority/due date and the yearly completion heatmap.
- `/settings`: appearance, interface language, storage management, user data folder and the offline version check.

## UI standard (mandatory)

- Before creating or visually changing any page or component, read and strictly follow [docs/UI_STANDARD.md](docs/UI_STANDARD.md).
- Font sizes, icon sizes, corner radii, shadows, spacing, control heights, and semantic color usage must come from that document. Do not introduce one-off values in a page.
- Reuse `src/renderer/src/components/ui/**` first. Page-local overrides must not replace the standard typography, radius, shadow, or state treatment.
- If a required visual treatment is not covered, update [docs/UI_STANDARD.md](docs/UI_STANDARD.md) and the shared design tokens before implementing the exception.

## Stack and boundaries

- Electron 45 with electron-vite 6; Vue 3 (`<script setup lang="ts">`), Vue Router 5 (hash history), TypeScript 5.9.3, Tailwind CSS 4.
- UI uses existing `components/ui/**` primitives, Reka UI, Lucide icons, class-variance-authority and Tailwind tokens; bilingual zh/en copy uses vue-i18n locale bundles; note Markdown previews use markdown-it.
- Use existing dependencies and patterns. Do not introduce competing UI, icon, state, styling, or build libraries without explaining the reason and migration impact.
- Main (`src/main`) owns Node and Electron work (`src/main/services` for domain rules). Renderer (`src/renderer/src`) uses Vue and browser APIs only. Shared (`src/shared`) contains framework-free types and pure functions.
- Preload (`src/preload`) exposes narrow `window.api` methods only. Add IPC types in `src/shared/types/`, implement the bridge in preload, and handle channels in `src/main/ipc.ts`. Use `domain:action` channels and `ApiResult<T>` responses; renderer calls go through `call()` and surface failures with `useToast`.
- Preserve `contextIsolation`, disabled `nodeIntegration`, sandboxing, CSP, and external handling of opened links. Preload imports only Electron APIs.
- Use `@renderer/*` and `@shared/*` aliases for cross-layer imports.

## Implementation rules

- Use Vue `<script setup lang="ts">` and Composition API. There are no auto-imports; import dependencies explicitly.
- Avoid `any`, non-null assertions, and untyped IPC payloads. Validate and type external data at boundaries.
- Reuse `src/renderer/src/components/ui/**` before creating shared UI. Use reka-ui for dialogs, dropdowns, selects, tabs, tooltips, and switches; Lucide for icons; `cva` for component variants.
- Put all UI copy in both Chinese and English locale bundles and access it through vue-i18n; templates must not contain Chinese literals. New pages need a router entry and `meta.titleKey`.
- Use design tokens from `src/renderer/src/style.css`; do not hardcode colors. Keep the existing `.dark` / `useAppearance` theme mechanism and custom title-bar drag regions.
- Keep IPC-backed state in the existing domain composables and route calls through `call()`. Persist preferences under the `lamp:` key prefix (`useStorage` or the existing localStorage utilities). Components own composable lifecycle calls.
- Register global listeners on mount and remove them on unmount.
- Code comments are English file headers only: state the file purpose, then any non-obvious constraint. Required tooling directives are allowed.

## Workflow

- Before editing, read relevant files and call sites; follow existing patterns and avoid unrelated refactoring.
- Preserve user changes. Remove only dead code or stale copy introduced by your change.
- Do not launch the app for visual checks unless requested.
- After changes under `src/`, run `npm run typecheck` and `npm run lint`. Do not write tests or add/run e2e tests.
- Use pnpm as the package manager; keep `pnpm-lock.yaml` authoritative and leave `package-lock.json` untouched.

## Comment Conventions
All comments are written in English — never Chinese, and never translated back. File top: At the beginning of each code file, write /** ... */, with a one-sentence first line describing the file's responsibility; if truly necessary, add a blank line and then supplement non-obvious constraints, compatibility reasons, or side effects. For .vue files, write it on the first line inside <script setup lang="ts">; for template-only files, use <!-- ... --> before <template>. Example:

/**
 * Script outline read/write: outline and script are 1:1; a row is created only on first save.
 *
 * "No outline row" and "empty outline string" are equivalent, both returning empty content and a null update time, not treated as 404.
 */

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

---

## rules

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

Tradeoff: These guidelines bias toward caution over speed. For trivial tasks, use judgment.

Think Before Coding Don't assume. Don't hide confusion. Surface tradeoffs.
Before implementing:

State your assumptions explicitly. If uncertain, ask. If multiple interpretations exist, present them - don't pick silently. If a simpler approach exists, say so. Push back when warranted. If something is unclear, stop. Name what's confusing. Ask. 2. Simplicity First Minimum code that solves the problem. Nothing speculative.

No features beyond what was asked. No abstractions for single-use code. No "flexibility" or "configurability" that wasn't requested. No error handling for impossible scenarios. If you write 200 lines and it could be 50, rewrite it. Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

Surgical Changes Touch only what you must. Clean up only your own mess.
When editing existing code:

Don't "improve" adjacent code, comments, or formatting. Don't refactor things that aren't broken. Match existing style, even if you'd do it differently. If you notice unrelated dead code, mention it - don't delete it. When your changes create orphans:

Remove imports/variables/functions that YOUR changes made unused. Don't remove pre-existing dead code unless asked. The test: Every changed line should trace directly to the user's request.

Goal-Driven Execution Define success criteria. Loop until verified.
Transform tasks into verifiable goals:

"Add validation" → "Write tests for invalid inputs, then make them pass" "Fix the bug" → "Write a test that reproduces it, then make it pass" "Refactor X" → "Ensure tests pass before and after" For multi-step tasks, state a brief plan:

[Step] → verify: [check]
[Step] → verify: [check]
[Step] → verify: [check] Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.
