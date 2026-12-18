# inksss 迁移实施步骤：ink 工作台/编辑器 → Electron 本地单机版

> 本文是**分阶段、分步骤的迁移工作计划**，不是代码变更记录。
>
> 使用方法：按阶段（P0 → P5）顺序推进；每个阶段内有编号步骤（S1…S33）；每完成一步回写勾选框，阶段末做门禁验收。未通过门禁不得进入下一阶段。
>
> 状态：P1 已完成（门禁 G1 通过）；P2 代码落地完成（门禁 G2 静态检查通过，功能走查待运行验收）；P3 代码落地完成（门禁 G3 静态检查通过，功能走查待运行验收）；P4 代码落地完成（门禁 G4 静态检查通过，功能走查待运行验收）；P5 代码落地完成（门禁 G5 静态检查通过，功能走查待运行验收）
> 来源：`D:\Code\ink`（Nuxt 4 + Nuxt UI + Nitro + PostgreSQL，网页端）
> 目标：`D:\Code\inksss`（Electron 45 + electron-vite + Vue 3 + Tailwind CSS 4，桌面端）

---

## 0. 文档说明

### 0.1 迁移范围

只迁移**操作页面**，不迁移营销站、登录、后台、博客、定价等页面。

| 页面 | 路由 | 说明 |
| --- | --- | --- |
| 工作台 | `/workspace` | 剧本列表：搜索、分组、排序、网格/列表、新建、重命名、星标、归档、删除 |
| 剧本工作台外壳 | `/workbench/:scriptId` | 左栏（返回、剧本名、导航、场次看板、拖拽改宽）、面包屑、设置弹窗、导出弹窗 |
| 项目首页 | `''` | 统计信息、四个页面入口、删除剧本 |
| 写作页 | `write` | 场次看板联动、正文块编辑器、自动保存、场景标题、角色关联、多块选区 |
| 大纲页 | `outline` | Markdown 编辑与预览、字数、保存、离开确认 |
| 分镜页 | `storyboard` | 按场次分组的镜头增删 |
| 场次页 | `scenes` | 场次改名/排序/删除、展开看出场人物 |

旧 Electron 演示页「创作台」「脚本库」删除；「设置」裁剪演示项后保留。

### 0.2 硬约束

1. **纯本地桌面端**：没有登录、没有账号、没有任何后端/HTTP 数据接口。剧本、场次、人物、大纲、分镜、导出水印等全部存在本机；渲染进程只通过 `window.api` 访问主进程，不发起网络请求。
2. **AI 本期不做**：不建 AI 面板、不建 AI 设置、不写 AI 会话/skills 代码，不放占位 UI。后续 AI 阶段将要求用户在客户端填写 AI API（Base URL / Key / 模型）后接入（见附录 F）；本期只保持布局可扩展，不写死链路。
3. **UI 不照搬 ink**：页面结构、信息层级、交互流程沿用 ink；视觉全部使用现有 Electron 设计规范（HeroUI 令牌、`components/ui` 原语、`cva` 变体、`reka-ui`、`lucide-vue-next`、现有字体、浅/深色主题）。不新增第二套 UI/图标/状态/CSS 方案。
4. **双语**：中/英，使用 `vue-i18n`；页面文案全部走语言包，模板不出现中文字面量。
5. **应用壳**：保留现有侧栏 + 顶栏 + ⌘K 命令面板 + 主题切换；工作台/设置留在壳内；剧本工作台为沉浸式（隐藏侧栏，顶栏保留面包屑）。
6. **写作外观**：不迁移 ink 的四套背景；写作设置只保留「浅色 / 深色」两档，复用全局 `.dark` 主题，不按剧本记忆。
7. **功能语义一致**：数据格式、校验上限、错误名、排序、联级删除、统计规则与 ink 服务端语义一致。

### 0.3 关键决策

| 项 | 决策 |
| --- | --- |
| UI | 沿用现有 Electron 组件与令牌，不移植 ink 的 HTML/类名 |
| 语言 | 中英双语（`vue-i18n`），顶栏与设置页都能切换 |
| 外壳 | 保留壳；剧本工作台隐藏侧栏，顶栏显示「工作台 › 剧本名」 |
| 写作外观 | 浅色/深色两档，写全局主题 |
| AI | 本期不做，后续需客户端配置 API |
| 旧演示页 | 删除「创作台」「脚本库」及示例数据；「设置」裁剪后保留 |
| 数据 | 本地 SQLite（`userData/inksss.db`，`node:sqlite`），无账号/无网络；结构与字段见 `docs/DATABASE.md` |
| 包管理 | 当前 `node_modules` 与 `pnpm-lock.yaml` 是实际安装来源，用 **pnpm**；`package-lock.json` 不动 |

---

## 1. 分阶段总览

### 1.1 阶段表

| 阶段 | 名称 | 目标 | 步骤 | 主要交付物 | 阶段门禁（退出条件） |
| --- | --- | --- | --- | --- | --- |
| P0 | 基线与准备 | 确认工作树与环境，固定基线 | S1 | 基线记录 | 工作树状态已确认、`lint/typecheck` 基线通过 |
| P1 | 基础设施与契约 | i18n、UI 原语、壳与路由、shared 契约、本地数据层与 IPC | S2–S11 | 可运行的新壳 + 完整本地数据能力 | 门禁 G1 |
| P2 | 工作台 | 工作台列表页全部交互 | S12–S16 | `/workspace` 可用 | 门禁 G2 |
| P3 | 剧本工作台外壳与子页 | 外壳、首页、场次、分镜、大纲 | S17–S23 | 除写作页外的四页可用 | 门禁 G3 |
| P4 | 编辑器 | 写作页与块编辑器全套 | S24–S28 | 写作页可用、自动保存落盘 | 门禁 G4 |
| P5 | 导出与交付 | 导出、清理旧演示、文档、全量验证 | S29–S33 | 可交付版本 | 门禁 G5 |

### 1.2 阶段依赖与顺序

```
P0 基线
 └─> P1 基础设施与契约
      ├─> P2 工作台（只依赖 P1 的壳/i18n/数据层）
      └─> P3 外壳与子页（依赖 P1；与 P2 无代码交集，可调整顺序）
           └─> P4 编辑器（依赖 P3 的外壳、场次看板、数据层）
                └─> P5 导出与交付（依赖 P1 文件/PDF 与 P4 编辑器）
```

说明：

- P2 与 P3 之间没有硬依赖，可按“先列表后编辑”或“先编辑后列表”调整；建议按 P2 → P3，让数据层先在工作台跑通。
- P4 依赖 P3 产出：外壳、场次看板、`liveScene`、设置弹窗。
- P5 的导出在 P1 已具备生成与保存能力，P5 只做界面与联调。

### 1.3 工作量参考（单人，仅供排期）

| 阶段 | 参考人日 | 说明 |
| --- | --- | --- |
| P0 | 0.5 | 环境确认、基线 |
| P1 | 4 | 依赖/i18n/UI 原语/壳/数据层/IPC，最大的一块基础 |
| P2 | 1.5 | 工作台页面与对话框 |
| P3 | 2.5 | 外壳 + 首页 + 场次 + 分镜 + 大纲 |
| P4 | 3 | 编辑器最复杂，含键盘、浮层、自动保存 |
| P5 | 1.5 | 导出界面、清理、文档、全量验证 |
| 合计 | ≈13 人日 | 不含 AI 阶段、不含打包分发 |

> 估算只用于排期，实际以门禁通过为准；不要按天数赶工跳阶段。

### 1.4 ink → Electron 视觉映射（全程对照）

| ink | Electron 实现 |
| --- | --- |
| `bg-paper` / `bg-paper-soft` | `bg-surface` / `bg-canvas` / `bg-surface-2` |
| `text-ink-950/900/800`、`ink-600/500/400` | `text-ink` / `text-ink-soft` / `text-muted` |
| `border-ink-200`、`border-hairline`、`UiCard` 2xl 圆角+边框 | `Card`（`rounded-card` + `shadow-soft`）；分隔用 `border-line` / `divide-line` |
| `.btn*`、`UiButton` | `Button` 的 `primary/secondary/tertiary/outline/ghost/danger/danger-soft` + `sm/md/lg/icon` |
| `UiInput` / `UiTextarea` / `UiField` | 现有 `Input` / `Textarea` / `Field`（按 S4 扩展） |
| `UiModal` / `UModal` | 新增 `Modal`（reka-ui Dialog，沿用命令面板的 overlay/content 风格） |
| `UiDropdown`（选择）/ 动作菜单 | 选择用现有 `Select`；动作菜单新增 `Menu`（reka-ui DropdownMenu） |
| `UiBadge` | `Badge`（`neutral/accent/success/warning/outline/sample`） |
| `UiAlert` | 新增 `Alert`（cva tones） |
| `UiSegmentedControl` | 现有 `SegmentedControl`（扩展可选图标） |
| `UiEmptyPanel` | `EmptyState`（icon/action 插槽） |
| `UiToastStack` / `useToastQueue` | 现有 `Toaster` + `useToast` |
| `stat-num` / `mono-label` / `section-label` / `kicker-cn` / `page-title` | 标准类：`font-display text-[26px]/[34px]`、`text-[10.5px] tracking-[0.12em] uppercase text-muted`、`text-[11px] tracking-[0.16em] text-accent uppercase`、`font-mono text-[11.5px]` |
| `<Icon name="i-lucide-*">` | `lucide-vue-next` 组件直接引入；块类型图标放进 `script-block-meta`（`Component` 类型） |
| ink 四套 `data-script-theme` | 全局 `.dark`；浮层跟随主题 |
| `icon-btn` | `IconButton` |

---

## 2. 阶段 P0：基线与准备

**目标**：确认工作树、工具链与当前基线，避免覆盖并行改动。

**前置依赖**：无。

### 步骤 S1 基线确认

- [x] S1.1 记录 `git status`：确认存在并行未提交的 lint/格式化改动，约定不回退、不提交、不建分支。
- [x] S1.2 确认工具链：Node 版本满足 `>=20.19`；`pnpm` 可用（当前 `node_modules` 与 `pnpm-lock.yaml` 为实际安装来源）。
- [x] S1.3 跑一次基线：`npm run lint`、`npm run typecheck`；若有既有失败，记录到本文“实施偏差”区，后续不归因于迁移。

**基线记录（2026-12-18）**：
- 工作树：`git status --short` 无输出（干净），分支 `main`；实际无未提交改动，仍遵守不回退/不提交/不建分支约定。
- 工具链：`node -v` → `v22.23.4`（满足 `>=20.19`）；`pnpm -v` → `10.33.0`。
- `npm run lint`：exit 0，无告警；`npm run typecheck`（node + web）：exit 0，无报错。

**交付物**：基线记录（命令 + 结果）。

**门禁 G0**：基线命令跑通（或失败已记录并有后续处理约定）。

**风险**：并行改动造成文件冲突 → 每次编辑前重读目标文件；禁止整目录覆盖式生成。

---

## 3. 阶段 P1：基础设施与契约

**目标**：搭好 i18n、UI 原语、应用壳与路由、shared 契约、主进程本地数据层与 IPC，使后续页面只做“接数据 + 画界面”。

**前置依赖**：P0。

### 步骤 S2 依赖

- [x] S2.1 新增 `vue-i18n@^11`、`markdown-it@^15`（大纲 Markdown 预览，自带类型）。
- [x] S2.2 用 pnpm 安装并更新 `pnpm-lock.yaml`；不新增 UI/图标/状态库。
- [x] S2.3 确认无第二个 Markdown/国际化/组件方案。

**改动文件**：`package.json`、`pnpm-lock.yaml`。

**验证**：`pnpm install` 无报错；`npm run typecheck` 通过。

### 步骤 S3 i18n 基座与壳层文案

- [x] S3.1 `src/renderer/src/i18n/index.ts`：`createI18n({ legacy:false, globalInjection:true, locale, fallbackLocale:'zh', messages })`。
- [x] S3.2 `locale` 持久化到 `inksss:locale`；初值取 `navigator.language`（`zh-*` → `zh`）；切换后同步 `<html lang>`。
- [x] S3.3 语言包：
  - `app.json`（新增）：导航、顶栏、主题、语言、设置页、通用按钮/状态、toast 关闭；
  - `workspace.json`、`script-shell.json`、`script-editor.json`：复用 ink 已有中英文案，删除本期用不到的 `script.editor.ai.*` 分组。
- [x] S3.4 现有壳层（`AppSidebar`/`TopBar`/`CommandPalette`/`SettingsPage`）中文文案改为 `t()`/`$t()`。
- [x] S3.5 `main.ts` 注册 i18n；确认模板热切换语言。

**改动文件**：`i18n/**`、`main.ts`、壳层组件、`SettingsPage.vue`。

**验证**：`npm run typecheck`；切换语言后壳层文案即时变化。

### 步骤 S4 新增与扩展 UI 原语

- [x] S4.1 `Modal.vue`：reka-ui Dialog 包装；props `open/title?/description?/size(sm|md|lg|full)/dismissible/close`；`#footer="{ close }"`；overlay `bg-backdrop`，面板 `bg-surface` + `shadow-overlay`。
- [x] S4.2 `Alert.vue`：cva tones（`error/success/warning/info`）+ `inline`。
- [x] S4.3 `Menu.vue`：reka-ui DropdownMenu 包装（触发/条目/分隔/标签）。
- [x] S4.4 `ConfirmDialog.vue`：基于 `Modal` 的二次确认（标题/描述/确认文案/loading/error）。
- [x] S4.5 `MarkdownField.vue`：静止态用 `markdown-it` 渲染（`html:false`、`linkify`、`breaks`），点击按 `data-source-line` 定位源行，失焦回渲染；样式只用现有令牌。
- [x] S4.6 扩展（不破坏现有调用）：`Input` 增加 `maxlength/disabled/invalid/autocomplete`、`expose focus()`、`emit blur`；`Textarea` 增加 `maxlength/disabled`；`SegmentedControl` 选项支持可选 `icon`。
- [x] S4.7 不新增色板/utility；`style.css` 原则上不动。

**改动文件**：`components/ui/**`。

**验证**：`npm run typecheck`；`npm run lint`。

### 步骤 S5 壳与路由改造

- [x] S5.1 路由：`/` → `/workspace`；`/workspace`（壳内）；`/settings`（壳内）；`/workbench/:scriptId`（`meta.immersive = true`）+ 子路由 `'' / write / outline / storyboard / scenes`；catch-all → `/workspace`。（P1 已完成 `/workspace`、`/settings` 与 `meta.immersive` 机制；`/workbench` 子路由已在 P3 落地，见附录 G）
- [x] S5.2 `App.vue`：`immersive` 时隐藏 `AppSidebar`；始终渲染 `TopBar`、`CommandPalette`、`Toaster`。
- [x] S5.3 `AppSidebar`：导航改为「工作台 / 设置」，删除示例配额卡与创作台/脚本库入口，保留版本信息。
- [x] S5.4 `TopBar`：面包屑「工作台 › 当前页/剧本名」；保留 ⌘K、主题菜单；新增语言切换（`Languages` 图标 + 中/EN）。
- [x] S5.5 `CommandPalette`：命令改为跳转工作台/设置 + 主题三项 + 语言两项。
- [x] S5.6 `SettingsPage`：保留外观（auto/light/dark）、语言、运行环境、用户数据目录（复制/打开），删除「创作默认值」与演示说明。

**改动文件**：`router/index.ts`、`App.vue`、`components/layout/**`、`pages/SettingsPage.vue`。

**验证**：壳内工作台/设置可切换；剧本路由隐藏侧栏、顶栏面包屑正确。

### 步骤 S6 shared 契约类型

- [x] S6.1 `shared/types/api.ts`：`ApiResult<T> = { ok:true, data } | { ok:false, error:{ name, message, details? } }`、`ApiErrorName` 子集。
- [x] S6.2 `shared/types/script.ts`：ink DTO/常量（`ScriptBlock` 含 `plain/heading`、块类型、长度上限、`ScriptExportDto`、`isScriptKind/isScriptBlockType`）。

**验证**：`npm run typecheck`。

### 步骤 S7 shared 纯函数工具

- [x] S7.1 `script-blocks`：块⇄Markdown、场景标题四格 parse/compose、`nextSceneNumber`、`createScriptBlock`、`countScriptBlockChars`、`serializeScriptDocument`、`normalizeStoredBlocks`、`parseScriptBlocks`、`scriptBlocksRevision`。
- [x] S7.2 `script-text`：行/正文归一化与码点长度校验。
- [x] S7.3 `script-name`：NFKC、空白折叠、控制符剔除、≤20、至少一个字母或数字。
- [x] S7.4 `script-cast`：每场出场人物与对话数汇总。
- [x] S7.5 `uuid7`、`date`、`script-export-html`（A4 封面 + 水印页脚 + 打印样式）。
- [x] S7.6 更新 `AGENTS.md`：shared 从「仅类型」改为「类型 + 无框架依赖纯函数」。

**验证**：`npm run typecheck`；shared 无 Vue/Electron 依赖。

### 步骤 S8 主进程本地存储

- [x] S8.1 `src/main/data/store.ts`：`app.getPath('userData')/inksss-data.json`，`{ version:1, scripts: ScriptRecord[] }`。
- [x] S8.2 首次运行空仓，不灌演示数据。
- [x] S8.3 原子写（`.tmp` → `rename`）+ 串行写队列 + 约 150ms 合并；`before-quit`/`will-quit` flush。
- [x] S8.4 JSON 损坏：改名 `inksss-data.corrupt-<时间戳>.json` 后空仓启动，并记录日志。
- [x] S8.5 时间戳 ISO；改名/场次正文/人物/分镜/大纲 touch 剧本 `updatedAt`；星标/归档不 touch。

**验证**：`npm run typecheck`；写入后文件结构符合附录 A。

### 步骤 S9 主进程领域服务

- [x] S9.1 `scripts`：列表（`updatedAt desc, id desc`，聚合场次数/字数）、详情（统计 + 场次摘要）、创建、更新（名称/星标/归档）、删除。
- [x] S9.2 `scenes`：读取、创建、更新（标题/地点/正文块）、删除、排序；保存正文时块校验、剔除他属 `characterId`、按角色名自动建人物卡、同步 `content` 与 `contentChars`。
- [x] S9.3 `characters`：创建、列表、名册（按场次汇总 + 人物卡并集，按对话数降序、名称 `zh` 排序）。
- [x] S9.4 `outline`：读取（无记录返回空内容）、保存（≤100000）。
- [x] S9.5 `storyboards`：列表（按场次顺序 + 镜次）、创建、删除。
- [x] S9.6 `export`：按 `sortOrder,id` 取场次 → 过滤所选 → 空块回退 `parseScriptBlocks(content)` → 剔除全空白场次 → 空则 `SCRIPT_EXPORT_EMPTY` → 生成 Markdown/HTML。
- [x] S9.7 校验规则见附录 A。

**验证**：`npm run typecheck`。

### 步骤 S10 IPC、preload 与文件/PDF

- [x] S10.1 `ElectronApi`（`src/shared/types.ts`）与 `window.api`（`src/preload/index.ts`）按附录 B 实现。
- [x] S10.2 全部返回 `ApiResult<T>`；preload 把 invoke 异常兜底为 `INTERNAL_ERROR`。
- [x] S10.3 保持 `contextIsolation:true`、`nodeIntegration:false`、CSP、`setWindowOpenHandler`；preload 仅用 `ipcRenderer/contextBridge`，`sandbox` 置 `true` 验证。
- [x] S10.4 删除旧 demo 能力：`dialog:open-text-file`、`app:greeting`；`app:info`、打开数据目录保留。
- [x] S10.5 `src/main/files.ts`：`saveText`（`showSaveDialog` + `writeFile`）、`savePdf`（隐藏 BrowserWindow → `printToPDF({ printBackground:true, preferCSSPageSize:true })` → 写文件）。
- [x] S10.6 失败错误名：`STORE_WRITE_FAILED`、`EXPORT_PDF_FAILED`、`INTERNAL_ERROR`。

**验证**：`npm run typecheck`；主进程可独立完成增删改查/导出，数据文件写入 userData。

### 步骤 S11 渲染层数据接入

- [x] S11.1 `lib/api.ts`：`call<T>(result: Promise<ApiResult<T>>): Promise<T>`；失败抛 `ApiError`（带 `.data.name`，兼容 port 代码的 `name` 分支）。
- [x] S11.2 composables：`useScriptDetail`（外壳 provide、子页 inject）、`useScriptOutline`、`useScriptLiveScene`、`useScriptSettingsPanel`、`useScriptExportPanel`、`useScriptPanelWidths`（左栏 200–360/默认 240，`inksss:script-panel-widths`）、`useScreenplayEditor`（900ms 防抖 + 串行保存 + 首存建场 + 块操作 + 人物联动，错误文案走 i18n）。
- [x] S11.3 utils：`script-block-meta`、`script-cue`、`toolbar-fit`、`markdown-blocks`、`script-export-watermark`。

**验证**：`npm run typecheck`；可用临时调试入口读取列表/详情（不保留临时页面）。

**阶段交付物**：新壳与路由、i18n、UI 原语、shared 契约、本地数据层、IPC/preload、文件与 PDF、渲染层数据接入。

**门禁 G1**：

- [x] `npm run lint` 通过
- [x] `npm run typecheck` 通过
- [x] 壳可切换工作台/设置；语言/主题生效
- [x] IPC 增删改查冒烟通过；数据写入 userData 并可重启读取
- [x] 无网络请求、无登录入口

**风险与应对**：

- `sandbox:true` 导致 preload 异常 → 回退 `false` 并记录原因。
- `printToPDF` 样式偏差 → 用 `printBackground`/`preferCSSPageSize`，以导出的 PDF 目视验收（P5）。

---

## 4. 阶段 P2：工作台

**目标**：完成 `/workspace` 全部交互，验证数据层与 UI 原语在真实页面上可用。

**前置依赖**：P1（G1）。

### 步骤 S12 布局与头部

- [x] S12.1 容器：`h-full overflow-y-auto` + `mx-auto max-w-6xl px-8 py-8`。
- [x] S12.2 头部：accent 小标签「工作台」、`font-display text-[34px]` 标题、摘要（共 N 个剧本 · 星标 · 归档）；右侧 `Button primary` 新建剧本。

### 步骤 S13 工具条

- [x] S13.1 搜索 `Input`（左侧 `Search` 图标、`/` 与 `Ctrl/Cmd+K` 聚焦、清除按钮）。
- [x] S13.2 `SegmentedControl`：全部/星标/归档（带数量）。
- [x] S13.3 `Select`：最近修改/最近创建/名称 A→Z/Z→A。
- [x] S13.4 视图切换：两个 `IconButton` + `aria-pressed`（网格/列表），选择持久化 `inksss:workspace-layout`。

### 步骤 S14 列表与卡片

- [x] S14.1 网格：`Card` + `RouterLink` 全卡覆盖层 + 星标 `IconButton` + `Menu`（重命名/归档·移出/删除）；类型/归档 `Badge`；场次/字数；`hover:shadow-overlay` 过渡。
- [x] S14.2 列表：`Card :padded="false"` + `divide-y divide-line` 行，字段一致。

### 步骤 S15 加载/错误/空态

- [x] S15.1 加载：6 个骨架 `Card`（`animate-pulse-soft`）。
- [x] S15.2 失败：`Alert tone="error"` + 重试。
- [x] S15.3 空态：`EmptyState` 四分支（搜索无结果、无星标、无归档、全新空仓），不同文案与动作。

### 步骤 S16 对话框与行为

- [x] S16.1 新建：名称 `Input` + 类型 `SegmentedControl`（默认短剧），名称即时校验与 20 字上限。
- [x] S16.2 重命名、删除（输入名称确认，`SCRIPT_NOT_FOUND` 视为已删除）。
- [x] S16.3 乐观更新 + 失败回滚；`busyIds`；toast；`view/sort/q` 同步 route query（刷新/后退恢复）。

**改动文件**：`pages/WorkspacePage.vue`、`components/workspace/**`。

**门禁 G2**：

- [x] `npm run lint`、`npm run typecheck` 通过
- [ ] 空态→新建→跳转、搜索/分组/排序/视图、星标/归档/重命名/删除、刷新后状态保持
- [ ] 所有文案走 i18n，中英切换正常

**风险与应对**：卡片整卡链接与内部按钮的事件冲突 → 沿用 ink 的覆盖层 + `pointer-events` 分层，逐项点击验收。

---

## 5. 阶段 P3：剧本工作台外壳与子页

**目标**：完成外壳、项目首页、场次、分镜、大纲；写作页在 P4 完成。

**前置依赖**：P1（G1）；与 P2 无代码交集，可调整顺序。

### 步骤 S17 外壳布局

- [x] S17.1 `layouts/ScreenplayLayout.vue`：根 `flex h-full min-h-0`，位于顶栏下。
- [x] S17.2 左栏：`w-[var(--panel-left)] shrink-0 overflow-y-auto border-r border-line bg-surface px-3 py-4`。
- [x] S17.3 中栏：`min-w-0 flex-1 overflow-y-auto`；加载中/失败（`Alert` + 返回工作台）。
- [x] S17.4 不渲染右栏（AI 暂缓）；后续 AI 阶段在右栏接入。

### 步骤 S18 左栏内容

- [x] S18.1 返回工作台（`Button tertiary sm` + `ArrowLeft`）。
- [x] S18.2 剧本名内联编辑（小号 `Input`；Enter/失焦保存，Esc 取消，字数提示）。
- [x] S18.3 导航 5 项（项目首页/写作/大纲/分镜/场次；lucide 图标；active `bg-accent-soft text-accent`）。
- [x] S18.4 场次看板（标题 + 新增；场次行序号/标题/地点；当前项 `bg-accent-soft`；悬停出现重命名；空态引导新建）。
- [x] S18.5 `PanelResizer`：12px 命中条，hover/focus 显示 1px `bg-accent` 线；键盘 ←/→（Shift 40px）、Home/End、双击复位。

### 步骤 S19 设置弹窗

- [x] S19.1 外观「浅色/深色」两档（写全局 `.dark`，不按剧本记忆）。
- [x] S19.2 正文统计：实时字数用 `base - savedChars + live.chars`（草稿场次 +1），场次/角色/地点/分镜四个小指标。

### 步骤 S20 项目首页

- [x] S20.1 标题/类型 `Badge`；信息 `Card`（创建/更新时间、大纲字数、人物数、道具数、正文字数）。
- [x] S20.2 4 张入口 `Card`（图标块 + 标题/描述，`RouterLink`）。
- [x] S20.3 危险区 `Card` + 删除剧本（输入名称确认；`SCRIPT_NOT_FOUND` 提示返回工作台）。

### 步骤 S21 场次页

- [x] S21.1 `Card :padded="false"` + `divide-y` 行：序号、标题/地点/字数、展开按钮、编辑/上移/下移/删除 `IconButton`。
- [x] S21.2 展开区 `bg-surface-2`：出场人物（`UserRound` + 对话数）与「在创作页打开」。
- [x] S21.3 编辑 `Modal`（标题/地点）；排序走完整置换（冲突文案 `SCRIPT_SCENE_ORDER_CONFLICT`）；删除 `ConfirmDialog`。

### 步骤 S22 分镜页

- [x] S22.1 按场次分组的 `Card`：组头（序号/场次标题/地点 `Badge`/镜头数）；镜头行（标题 + 描述）。
- [x] S22.2 行内新增表单（`Input` + `Textarea` + 添加/取消）；删除 `ConfirmDialog`；空态引导去场次页。

### 步骤 S23 大纲页

- [x] S23.1 标题/说明 + 保存 `Button primary`（脏或保存中禁用）。
- [x] S23.2 `MarkdownField` 编辑 Markdown；底部字数与「已保存 / 有未保存修改 · Ctrl/Cmd+S」。
- [x] S23.3 `onBeforeRouteLeave` 三选一弹窗（留在这里/放弃修改/保存并离开）+ `beforeunload`。

**改动文件**：`layouts/ScreenplayLayout.vue`、`components/workbench/**`、`pages/Workbench*.vue`、`router/index.ts`。

**门禁 G3**：

- [x] `npm run lint`、`npm run typecheck` 通过
- [ ] 五页导航可达；面包屑正确；左栏拖拽/改名/建场可用
- [ ] 首页统计准确；场次/分镜/大纲全部交互可用
- [ ] 切到写作页时显示占位或编辑器未完成状态（不得报错）

**风险与应对**：外壳高度/滚动嵌套出错 → 全部用 `min-h-0` + 各自滚动容器；分栏拖拽影响正文宽度 → 宽度 clamp + 持久化。

---

## 6. 阶段 P4：编辑器

**目标**：完成写作页与块编辑器全套交互，自动保存落盘。

**前置依赖**：P3（G3，尤其是外壳、场次看板、`liveScene`）。

### 步骤 S24 工具栏

- [x] S24.1 `sticky top-0 z-10` + `border-b border-line bg-canvas/85 backdrop-blur`。
- [x] S24.2 块格式按钮组（选中 `Button primary sm`，未选 `outline/ghost`），越界折叠「更多格式」；右侧「设置」按钮与键盘提示。
- [x] S24.3 宽度测量折叠逻辑（`toolbar-fit`）保留。

### 步骤 S25 正文块

- [x] S25.1 `mx-auto max-w-3xl px-8 py-6`；每个块组 `Card`。
- [x] S25.2 块行 20px gutter：lucide 类型图标（场景 `Clapperboard`、动作 `Activity`、角色 `UserRound`、对话 `MessageSquare`、转场 `ArrowRightLeft`、注释 `StickyNote`、镜头 `Aperture`、音效 `Music`、字幕 `Captions`），颜色 `text-muted`/`text-accent`。
- [x] S25.3 对白连接线用 accent token；选中 `bg-accent-soft`，聚焦 `bg-surface-2`。

### 步骤 S26 场景标题四格

- [x] S26.1 编号/景别/地点/时间；透明输入 + 悬停 `bg-fill` + 圆角；预设列表（`bg-surface shadow-overlay`）。
- [x] S26.2 键盘（Tab/Enter/方向键/Esc/Backspace）、自动场号、主题保留。

### 步骤 S27 浮层与键盘

- [x] S27.1 格式菜单 / @ 提及 / 角色菜单：保留 ink 的锚定、坐标 clamp 与窗口级键盘捕获；视觉换成 token 浮层。
- [x] S27.2 多块选区：pointer 拖动 + `data-block-index` + `elementFromPoint`，Delete 删除。

### 步骤 S28 自动保存与联动

- [x] S28.1 保存状态行（保存中/有改动/已保存 N 字）、错误 + 立即重试。
- [x] S28.2 首存建场、切场 flush、人物自动建卡、上一场标题预取自动场号。
- [x] S28.3 `data-*` 钩子与 aria 标注沿用。

**改动文件**：`pages/WorkbenchWritePage.vue`、`components/editor/**`、`composables/useScreenplayEditor.ts`。

**门禁 G4**：

- [x] `npm run lint`、`npm run typecheck` 通过
- [ ] 首存建场、自动保存、切场保存、Tab 菜单、@ 人物、四格标题、多块删除、状态行
- [ ] 刷新与重启后内容仍在
- [ ] 保存失败路径可重试

**风险与应对**：键盘捕获与浏览器/系统快捷键冲突 → 仅在未输入法组合时处理，Escape/Enter 精确 preventDefault；自动保存竞态 → 串行队列 + `again` 标记。

---

## 7. 阶段 P5：导出、清理与交付

**目标**：完成导出界面与联调，清理旧演示代码，更新文档，全量验证。

**前置依赖**：P1（文件/PDF、数据层）、P4（编辑器正文数据）。

### 步骤 S29 导出弹窗

- [x] S29.1 格式：Markdown / HTML / PDF。
- [x] S29.2 范围：全部 / 当前集 / 自定义勾选（场景列表带第 N 集与字数）。
- [x] S29.3 水印：`SwitchRow` + `Input`，仅 HTML/PDF；按剧本记忆 `inksss:export-watermark:v1:<id>`；Markdown 显示“不支持水印”。
- [x] S29.4 底部摘要与导出按钮；保存取消不提示成功、弹窗保持打开。

### 步骤 S30 导出交付

- [x] S30.1 生成走 `scripts:export`；MD/HTML 走 `files:save-text`；PDF 走 `files:save-pdf`。
- [x] S30.2 文件名规则（` - 第 N 集` / ` - 已选 N 集`）与 ink 一致。
- [x] S30.3 PDF 文案改为「PDF 由应用生成，选择保存位置即可」。

### 步骤 S31 清理

- [x] S31.1 删除 `pages/StudioPage.vue`、`pages/LibraryPage.vue`、`data/demo.ts`、`composables/usePreferences.ts` 及残留引用/文案。（P1 已随 S10.4 提前删除，P5 复核无残留引用）
- [x] S31.2 清理未使用导入、死分支、重复实现。

### 步骤 S32 文档

- [x] S32.1 更新 `README.md`：定位改为本地单机剧本工作台，列出页面与数据位置。
- [x] S32.2 更新 `AGENTS.md`：无登录/后端、数据本地、AI 暂缓、i18n 双语、shared 纯函数、页面清单与新依赖。

### 步骤 S33 全量验证

- [x] S33.1 `npm run lint`、`npm run typecheck`、`npm run build` 全部通过。
- [ ] S33.2 按附录 D 逐项走查并勾选。

**门禁 G5**：

- [x] 三项命令通过
- [ ] 附录 D 全部勾选
- [x] 无演示数据/旧路由残留；文档与代码一致

**风险与应对**：导出内容与 ink 不一致 → 用同一剧本分别在网页端与桌面端导出对比 Markdown；PDF 用打印样式目视对比。

---

## 8. 质量门禁与验证策略

1. **每步**：改动后跑 `npm run lint`（若该步涉及 lint 配置/新文件）与 `npm run typecheck`；类型失败不进入下一步。
2. **每阶段**：跑门禁 Gx，包含 lint、typecheck 与该阶段功能走查；阶段末可选 `npm run build`。
3. **不写测试**：遵循项目约定，不新增单测/e2e；以类型检查 + 手动走查为准。
4. **不启动应用看视觉**：遵循约定，视觉以代码级对照根目录视觉映射表（1.4）与现有组件用法核对；需要运行时确认的交互由用户在 `npm run dev` 中验收。
5. **i18n 校验**：阶段结束时用脚本比对模板中的 `t('…')`/`$t('…')` 与语言包键，避免裸 key。
6. **文档同步**：每阶段完成回写本文件勾选与“实施偏差”记录。

## 9. 变更管理与回滚

- 每次编辑前重读目标文件；不整目录覆盖；不回退工作区既有改动。
- 每阶段独立可交付：P1 后壳与数据层可运行；P2/P3 可按序或调换；P4 依赖 P3；P5 收尾。
- 若某阶段失败，保留已完成步骤（已勾选），回退仅限该阶段未验收的改动。
- 不创建分支、不提交、不推送，除非用户明确要求。

---

## 附录 A 数据模型、校验与错误码

### A.1 存储结构

```
StoreFile { version: 1, scripts: ScriptRecord[] }

ScriptRecord {
  id, name, kind, isStarred, archivedAt, createdAt, updatedAt,
  outline: { content, contentChars, updatedAt } | null,
  characters: { id, name, description, createdAt, updatedAt }[],
  props: { id, name, description, createdAt, updatedAt }[],   // 本期无编辑入口，保留以支撑统计
  storyboards: { id, sceneId, title, description, sortOrder, createdAt, updatedAt }[],
  scenes: { id, title, location, sortOrder, blocks, content, contentChars, createdAt, updatedAt }[]
}
```

- 文件位置：`app.getPath('userData')/inksss.db`（SQLite，详见 `docs/DATABASE.md`）。
- 首启空仓；无演示数据。
- 剧本删除联级删除其场次/人物/大纲/分镜。

### A.2 校验上限

| 字段 | 上限 |
| --- | --- |
| 剧本名称 | 20 码点，且至少一个字母或数字 |
| 场次标题 / 地点 | 80 |
| 单个块文本 | 2000 |
| 场次块数 | 2000 |
| 场次正文 | 200000 |
| 大纲 | 100000 |
| 人物名称 | 40 |
| 人物描述 / 分镜描述 | 2000 |
| 分镜标题 | 80 |
| 导出水印 | 40 |

### A.3 错误名（UI 按 `name` 分支）

```
INVALID_SCRIPT_INPUT, INVALID_SCRIPT_KIND, INVALID_SCRIPT_EXPORT_FORMAT,
SCRIPT_NOT_FOUND, SCRIPT_NAME_REQUIRED, SCRIPT_NAME_TOO_LONG, SCRIPT_NAME_SYMBOLS_ONLY,
SCRIPT_SCENE_NOT_FOUND, SCRIPT_TEXT_REQUIRED, SCRIPT_TEXT_TOO_LONG,
SCRIPT_SCENE_ORDER_CONFLICT, SCRIPT_CHARACTER_NOT_FOUND, SCRIPT_STORYBOARD_NOT_FOUND,
SCRIPT_EXPORT_EMPTY, STORE_WRITE_FAILED, EXPORT_PDF_FAILED, INTERNAL_ERROR
```

（AI 阶段另加 `AI_NOT_CONFIGURED` 等。）

---

## 附录 B IPC 通道表

| 模块 | 方法 | 通道 |
| --- | --- | --- |
| scripts | list / detail / create / update / remove / export | `scripts:list` / `scripts:detail` / `scripts:create` / `scripts:update` / `scripts:delete` / `scripts:export` |
| scenes | get / create / update / remove / reorder | `scenes:get` / `scenes:create` / `scenes:update` / `scenes:delete` / `scenes:reorder` |
| characters | list / create / roster | `characters:list` / `characters:create` / `characters:roster` |
| outline | get / save | `outline:get` / `outline:save` |
| storyboards | list / create / remove | `storyboards:list` / `storyboards:create` / `storyboards:delete` |
| files | saveText / savePdf | `files:save-text` / `files:save-pdf` |
| app | info / openUserData | `app:info` / `shell:open-user-data` |

统一返回 `ApiResult<T>`；preload 兜底 `INTERNAL_ERROR`；`ApiError.data.name` 与 ink 一致，使 port 代码分支不变。

---

## 附录 C i18n 约定

- 命名空间：
  - `app.*`：壳层（导航、顶栏、主题、语言、设置页、通用按钮/状态、toast 关闭）；
  - `workspace.*`：工作台；
  - `script.shell.*`：剧本工作台外壳与子页；
  - `script.editor.*`：编辑器。
- 文案全部走 `t()`/`$t()`；模板不写中文字面量；toast 文案同样走语言包。
- 本期不复制 `script.editor.ai.*`；后续 AI 阶段再补齐。
- 切换语言后同步 `<html lang>`；语言持久化 `inksss:locale`。

---

## 附录 D 验收清单（按阶段）

- [x] **G1**：lint/typecheck 通过；壳切换、语言/主题、IPC 冒烟、数据重启可读。
- [ ] **G2**：工作台空态→新建→跳转；搜索/分组/排序/视图；星标/归档/重命名/删除；刷新保持。
- [ ] **G3**：五页导航与面包屑；首页统计与删除；场次改名/排序/删除/出场人物；分镜增删；大纲保存/离开确认。
- [ ] **G4**：首存建场、自动保存、切场、Tab 菜单、@ 人物、四格标题、多块删除、状态行；重启数据仍在。
- [ ] **G5**：导出 Markdown/HTML/PDF、范围与水印；lint/typecheck/build 通过；无演示残留；中英无裸 key。（代码落地完成：lint/typecheck/build 通过、i18n 键双语校验通过；运行时导出走查待验收）

---

## 附录 E 风险与假设

1. **包管理**：当前 `node_modules` 与 `pnpm-lock.yaml` 为实际安装来源，实施用 pnpm；若要求改回 npm，仅需重跑 `npm install` 重建 lock。
2. **并行改动**：工作区存在未提交的 lint/格式化改动；实施前确认工作树，在其上继续，不回退、不提交、不建分支。
3. **交互细节保留**：Markdown 点击定位、块类型图形记号等行为保留，视觉用 lucide 图标与 token 重绘。
4. **沉浸式**：只隐藏全局侧栏；顶栏保留（面包屑/主题/语言）。如后续希望顶栏也隐藏，再加开关。
5. **无 AI**：写作页右侧栏空缺，编辑器内容区居中；AI 阶段再恢复右栏（见附录 F）。
6. **阶段可调整**：P2 与 P3 无代码交集，可按需要调整顺序；P4/P5 顺序不变。

---

## 附录 F 未来 AI 阶段（本期明确不做）

1. 设置页新增 AI 配置：Base URL、API Key、模型名，保存在本机（不进代码库、不写日志）。
2. 写作页恢复右侧 AI 栏：会话历史、skills、流式回复、停止/重试、复制。
3. 由主进程发起流式请求（渲染层不直接联网），错误按名称映射为用户文案（未配置/限流/超时/上游异常）。
4. 语言包补 `script.editor.ai.*`；配置缺失时保持与 ink 一致的「AI 服务尚未配置」提示。

---

## 附录 G 实施偏差记录（实施时填写）

| 日期 | 阶段/步骤 | 偏差或决定 | 原因 | 影响 |
| --- | --- | --- | --- | --- |
| 2026-12-18 | P1 / S2.2 | 用 pnpm 安装，写入工作区外的共享 store（`D:\.pnpm-store`）需要一次性放宽文件访问 | pnpm 的 store 不在工作区内 | 仅安装步骤受影响；`pnpm-lock.yaml` 正常更新，产物不受影响 |
| 2026-12-18 | P1 / S5.1 | `/workbench/:scriptId` 及子路由随 P3 外壳落地；P1 先交付 `/workspace`、`/settings` 与 `meta.immersive` 机制 | 避免为 P3 造一次性占位页面 | `App.vue` 已按 `meta.immersive` 隐藏侧栏，P3 只补路由与外壳组件 |
| 2026-12-18 | P1 / S5.6 | 工作台页在 P1 只读：列表、空态、加载失败重试；新建/搜索/分组/排序/星标/归档/重命名/删除留到 P2 | 保持 P1 与 P2 的阶段边界 | P2 在现有数据接入方式上扩展交互，不改数据层 |
| 2026-12-18 | P1 / S6 | `shared/types.ts` 拆为目录：`types/{api,app,ipc,script,index}` + `utils/*` | S6/S7 要求按域拆分，且 shared 开始承载纯函数 | 各层统一从 `@shared/types` 桶导入；AGENTS 已同步 |
| 2026-12-18 | P1 / S3.3 | 删除 `script.editor.ai.*`；`status.synced` 与 `outline.clean` 由「已同步服务端」改为「已写入本地」；补充 `script.editor.saveError.*` | 本期无服务端、无 AI；自动保存失败文案需要语言包 | 编辑器与大纲页可直接复用文案，无裸 key |
| 2026-12-18 | P1 / S10.3 | `sandbox` 置 `true` 后先做隐藏窗口 IPC 冒烟再保留，未回退 | 计划列出的风险项需要实测 | 预加载仅依赖 `electron`，无需回退 |
| 2026-12-18 | P1 / S31.1 | 提前删除 `StudioPage.vue`、`LibraryPage.vue`、`data/demo.ts`、`composables/usePreferences.ts` | S10.4 移除 `dialog:open-text-file` 后这些页面无法通过类型检查 | P5 的清理项减少 4 个文件；旧路由与示例数据已无残留 |
| 2026-12-18 | P1 / S4.7 | `MarkdownField.vue` 的正文 Markdown 样式写在组件 scoped CSS，`style.css` 未改 | 遵循「不新增色板/utility」 | 样式仍只用现有令牌变量，作用域限定在该字段 |
| 2026-12-18 | P2 / S13.1 | 工作台内 `/` 与 Ctrl/Cmd+K 聚焦搜索；捕获阶段拦截 Ctrl/Cmd+K，工作台上不再同时触发全局命令面板快捷键 | S13.1 要求工作台搜索聚焦快捷键，避免同时打开命令面板造成焦点冲突 | 仅 `/workspace` 路由受影响，其他页面 ⌘K 仍打开命令面板 |
| 2026-12-18 | P2 / S16.2 | 新增 `workspace.delete.title/description/confirmLabel/confirmPlaceholder/submit` 中英文案 | 输入名称确认删除弹窗需要完整说明文案，现有语言包只有 `delete.error` | 仅补充语言包键，无代码语义变化 |
| 2026-12-18 | P2 / S14–S16 | 为 `IconButton` 补充 `pressed/disabled/class` 并把 `$attrs` 透传到内部 `Button` | 布局切换需要 `aria-pressed`，卡片星标/菜单需要透传点击事件 | 向后兼容，未使用的现有调用不受影响 |
| 2026-12-18 | P3 / S17–S18 | 顶栏剧本名通过 `useWorkbenchTitle` 共享 ref 由 `ScreenplayLayout` 写入，不在顶栏重复请求 `scripts:detail` | 顶栏与工作台布局是兄弟组件，改名后需即时同步且避免重复 IPC | 仅工作台路由面包屑显示剧本名，其他页面不变 |
| 2026-12-18 | P3 / S18–S23 | 补充语言包键：`script.shell.common.retry`、`outline.loadError`、`storyboard.loadError`、`write.placeholderTitle`、`write.placeholderDescription` | 加载失败重试、分镜读取失败与写作页 P3 占位需要文案 | 仅新增键，中英同步；后续 P4 可复用占位文案或替换 |
| 2026-12-18 | P3 / S18.4 | 场次看板新增场次使用共享 `defaultSceneTitle(n)` 生成默认标题，创建后跳转写作页并携带 `?scene=<id>` | 与 ink 默认场次标题语义一致；写作页在 P4 读取该 query 选中场次 | 英文界面下默认场次标题仍为「第 N 场」，与 ink 数据语义一致 |
| 2026-12-18 | P3 / S19 | 写作设置弹窗挂在 `ScreenplayLayout`，P3 仅在写作占位页放置「设置」触发按钮 | P4 编辑器工具栏将替换该触发位置；S19 弹窗需在 P3 可验收 | 无行为影响，P4 沿用同一 `useScriptSettingsPanel` 开关 |
| 2026-12-18 | P4 / S24–S28 | 新增 `components/editor/**`（Editor、Toolbar、Block、SceneHeading(+Presets)、TypeMenu、MentionMenu、CharacterMenu）；写作页改为真实编辑器并移除 `write.placeholderTitle/placeholderDescription` 占位文案 | 按 Phase P4 从 ink 组件迁移，视觉用现有 `Card`/`Button` 与设计令牌重绘，无 AI 依赖 | 写作页占位文案无残留；其余四页与数据层未改 |
| 2026-12-18 | P4 / S25 | 所有非 plain 格式块（含场景/角色/对话/转场）均渲染 20px gutter 与 lucide 类型图标；保留 ink `data-mark` 取值（transition 为 `none`）与对白连接线；对话 gutter 图标右对齐、elbow 缩短为 `w-1` 避免与图标重叠 | S25.2 要求九类块图标（含 Clapperboard），S25.3 要求对白连接线保留 accent token | 仅视觉层差异，块类型语义与键盘行为不变 |
| 2026-12-18 | P4 / S27 | 格式/提及/角色弹层保留 ink 的固定坐标锚定、坐标 clamp 与窗口级键盘捕获，未改为 reka-ui DropdownMenu；抽出 `EditorPopover` 统一 Teleport、层级与关闭交互，`EditorOptionRow` 复用选项行；预设列表仍为相对定位下拉 | S27.1 要求保留锚定与窗口捕获，与 AGENTS.md 的 reka-ui 约定存在张力，经权衡保留自定义 listbox | 仅编辑器内三类浮层使用自定义 listbox；弹窗、菜单、选择等其余交互仍走既有 `components/ui` 原语 |
| 2026-12-18 | P4 / S28 | 首存建场兜底标题改用 `defaultSceneTitle(1)`（与场次看板一致，替代 ink「第一场」与早期 `newScene` 文案）；写作页 IPC 状态迁入 `useScriptWriteScene`，人物建卡拉入 `useScreenplayEditor.createCharacter`；角色菜单高亮索引按过滤后的候选项定位；加载失败通过 toast 文案 `loadError`/`rosterLoadError` 反馈 | 遵循 AGENTS.md 的 composable 边界与失败提示约定，修正 ink 全量名册索引偏差，补齐编辑器错误文案 | 首存空标题在数据层统一为「第 1 场」；角色选择高亮更准确，保存语义不变 |
| 2026-12-18 | P4 / S28（时序） | `ScriptEditor` 在加载新场次正文时，本地块为空则强制执行 `load(next)`；`useScriptWriteScene` 用请求序号丢弃过期场次响应；`handleCreated` 先 `refresh()` 再写 `?scene=` | 避免切场时「空块」与「仅有空场景标题」序列化结果相同导致正文停在 loading；避免快速切场用旧响应覆盖 | 仅影响切场/首存建场的加载时序，保存语义不变 |
| 2026-12-18 | P5 / S29–S30 | 新增 `components/workbench/ScriptExportDialog.vue`，挂在 `ScreenplayLayout`；入口在 `ScriptSettingsDialog` 新增「工具」分区（复用 `stats.toolsTitle/export/exportHint`）；格式默认 Markdown、范围默认全部、水印默认开启且预填剧本名 | P1 已预置 `useScriptExportPanel`、水印工具、文案与导出服务，P5 只补界面与联调 | 仅工作台设置弹窗新增导出入口；导出取消保持弹窗打开且不弹成功 toast |
| 2026-12-18 | P5 / S30.2 | 文件名基础名与 ` - 第 N 集` / ` - 已选 N 集` 后缀复用语言包 `sceneIndex` 与 `fileNameSelected`；PDF 先以 `html` 生成再走 `files:save-pdf` | 与 ink 规则一致并沿用现有中英文案，不新增语言包键 | 中文文件名与规则字面一致；英文界面按现有英文文案生成文件名 |
| 2026-12-18 | P5 / S29–S30 | 删除 `script.shell.export.printedToast`，更新 `pdfNote` 为应用内生成 PDF 的说明 | PDF 已改为主进程 `printToPDF`，原浏览器打印窗口文案与流程失效 | 语言包减少一个死键，中英同步 |
| 2026-12-18 | P5 / S31 | `StudioPage.vue`、`LibraryPage.vue`、`data/demo.ts`、`composables/usePreferences.ts` 已在 P1 删除（见 2026-12-18 P1/S31.1 行），本轮复核无残留引用与演示文案 | 避免重复删除与无效改动 | S31.1 关闭时无新增文件删除 |
| 2026-12-18 | P5 / S32 | 重写 `README.md` 定位、页面表、数据位置与技术栈；更新 `AGENTS.md` 页面清单、本地无网络/AI 暂缓约束、导出偏好与依赖说明 | 原文档仍为「moke / 本地演示 / 示例数据」描述，与当前本地单机工作台不一致 | 文档与代码、迁移目标一致 |
| 2026-12-18 | P5 / S33 | `npm run lint`、`npm run typecheck`、`npm run build` 通过；脚本校验模板静态 key 中英均无缺失、无裸 key；未运行应用做交互走查 | 遵循「不启动应用做视觉检查」「不写/不跑 e2e」约定，运行时导出流程由用户在 `pnpm dev` 验收 | S33.2 与附录 D 的 G5 运行项保持未勾选 |
| 2026-12-18 | P5 / 复审修正 | 导出弹窗仅在 `workbench-write` 路由认定「当前集」；水印仅在用户修改后写入（打开预填不再固化）；导出中禁用 `SwitchRow`（`SwitchRow` 增加可选 `disabled`）；移除导出结果的静默提前返回，统一走错误 toast 与取消返回；范围场景 ID 统一由 `selectedScenes` 派生 | 修复 code review 指出的当前集回退、记忆语义与死分支问题 | 仅影响导出边界行为，正常导出流程不变 |
