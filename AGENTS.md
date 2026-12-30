# Quill 开发指南

Quill 是本地单用户 Electron Todo 工具。应用启动后直接显示任务列表，任务数据保存在本机 SQLite，完整操作流程可离线使用。

## 技术栈

- 使用 pnpm、Electron、electron-vite、TypeScript 和 Vue 3。Vue 组件使用 Composition API 和 `<script setup lang="ts">`。
- 渲染构建使用 `@vitejs/plugin-vue` 和 `@tailwindcss/vite`，样式用 Tailwind CSS 4。用 Reka UI 实现对话框等交互组件，用 `lucide-vue-next` 提供图标。单页首版用 Vue composable 管理任务状态，出现独立页面时再引入 Vue Router 的 hash history。
- 用 `@antfu/eslint-config` 维护 ESLint 配置，用 `tsc` 和 `vue-tsc` 检查类型，用 `electron-builder` 生成 Windows NSIS 安装包。已有依赖版本和脚本以本项目 `package.json`、锁文件和构建配置为准。
- 搭建脚手架、调整构建插件或排查打包时，可参考本机 `D:\Code\Lamp` 的 `package.json`、`electron.vite.config.ts` 和 `electron-builder.yml`。选用兼容的依赖版本，为 Quill 设置独立的应用标识和产品名。

## 国际化

- 项目需要支持多语言：渲染层所有用户可见文案通过 `vue-i18n` 提供，默认 `zh-CN`，`en-US` 作为备选语言。
- 文案统一放在 `src/renderer/src/i18n/locales/`；`zh-CN` 是 message schema 来源，新增或修改 key 必须同步 `en-US`，保持 `satisfies MessageSchema` 通过。
- 组件内用 `useI18n()` 的 `t()` 取文案；模板不写死用户可见文字，也不拼接句子片段。

## 进程边界与数据

- `src/main` 管理窗口、IPC 和数据库。`src/preload` 通过 `contextBridge` 暴露具名的 `window.api` 方法。`src/renderer/src` 通过这些方法读写任务。`src/shared` 放 DTO、IPC 契约和纯函数。
- 窗口启用 `contextIsolation`、`sandbox` 和 CSP，关闭 `nodeIntegration`。按操作定义 `todo:list` 等 IPC 通道，主进程校验 ID、标题和筛选参数。渲染层收到结构化成功或失败结果，保存失败时保留用户输入并显示错误。
- 主进程在 `app.whenReady()` 后打开 `path.join(app.getPath('userData'), 'quill.db')`，退出时关闭连接。使用 Electron 运行时内置的 `node:sqlite` 和 `DatabaseSync`，在开发与打包产物中验证模块可用。启用 WAL，SQL 值通过预编译语句绑定。
- 初始迁移创建 `todos` 表，包含 `id`、非空 `title`、`completed`（整数 `0/1`）、`created_at`、`updated_at`。保存时修剪标题，拒绝空白标题。时间统一保存为 UTC ISO 8601 字符串。SQLite 是任务数据的唯一持久化来源。
- 用 `PRAGMA user_version` 顺序迁移。每步在同一个事务内修改 schema 并更新版本号。数据库版本高于应用支持时，提示用户当前版本无法打开并保留原数据。

## 编码约定

- 依赖显式导入，没有自动导入。
- 避免 `any`、非空断言和未标注的 IPC 载荷。IPC 参数、数据库读出的行和外部输入在边界处校验后再使用。
- 全局事件监听器在组件挂载时注册、卸载时移除。

## 注释约定

- 注释一律用英文，不写中文，也不做双语翻译。
- 每个代码文件开头写 `/** ... */`：第一行一句话说明文件职责；确有需要时空一行，再补充不易察觉的约束、兼容原因或副作用。
- `.vue` 文件写在 `<script setup lang="ts">` 的第一行内；纯模板文件在 `<template>` 前用 `<!-- ... -->`。
- 只写英文文件头注释，实现细节靠命名与结构表达。

```ts
/**
 * Todo persistence: schema migrations and CRUD over the local SQLite database.
 *
 * Timestamps are stored as UTC ISO-8601 strings so ordering is plain string comparison.
 */
```

## 代码提交

1. 不回滚或覆盖用户已有的改动。
2. 未经用户要求，不创建分支、不提交、不推送。
3. 提交信息为一行，格式 `<emoji> <type>：<英文描述>`，冒号用中文全角：

```text
<emoji> <type>：<english description>
```

常用类型：

- `✨ feat`：新功能
- `🐞 fix`：缺陷修复
- `🌈 style`：样式调整
- `🎈 perf`：性能优化
- `📃 docs`：文档变更
- `🦄 refactor`：重构
- `🧪 test`：测试相关

示例：`✨ feat：support status filters for todos`

## 工作方式

- 修改界面前先读 `docs/UI.md`；颜色、字号、行高、圆角、控件高度只使用其中定义的语义 token，不临时决定取值。
- 修改前先读相关文件和调用点，沿用既有模式，不做无关重构。
- 只实现需求范围内的最小改动：不加未被要求的功能、抽象或配置项。
- 本次改动产生的死代码由本次清理；用户已有的改动与无关死代码保持原样。
- 改动 `src/` 后运行 `pnpm typecheck` 和 `pnpm lint`。首版不引入测试框架，验证以类型检查、构建和手动流程为准。
- 需要确认交互或持久化时用 `pnpm dev` 走一遍流程并说明结果；仅为视觉检查不反复启动应用。
- pnpm 是唯一包管理器，`pnpm-lock.yaml` 为准，不改写其他锁文件。

## 首版实施顺序

1. 搭建 main、preload、renderer 三个入口，提供 `dev`、`typecheck`、`lint`、`build` 和 `dist:win` 脚本。执行 `pnpm dev` 能打开 Quill 窗口。
2. 实现迁移、任务存取和 IPC，支持列出、新增、改名、切换完成状态和删除。确认首次启动生成数据库，同一条任务可完成写入、读取和修改，空白标题会被拒绝。
3. 接通任务列表，提供全部、待办、已完成筛选和清晰的空状态。通过界面走完新增、改名、完成、恢复为待办和删除流程，退出重启后核对任务及其完成状态与退出前一致。
4. 运行 `pnpm typecheck`、`pnpm lint` 和 `pnpm build`。首版交付或改动 Electron 版本、数据库初始化或打包配置时，运行 `pnpm dist:win`，在 Windows 安装产物中验证窗口启动、任务写入和重启后的持久化。有迁移变更时，用旧版数据库副本验证升级后原有任务仍可读取。
