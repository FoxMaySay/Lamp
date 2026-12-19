# Lamp

[English](README.md) | **简体中文**

本地优先的短剧剧本桌面工作台。

Lamp 覆盖短剧剧本从构思到导出的完整流程：管理剧本、用块式编辑器分场写作、用 Markdown 写故事大纲、维护带人物关系的人物卡片、按场次编排分镜，并导出为 Markdown / HTML / PDF。应用为单用户 Electron 桌面端，无账号、无后端、无遥测——全部数据保存在本机 SQLite 数据库，可选的 AI 助手也只访问你自己配置的接口。

## 功能

### 剧本工作区

- 剧本列表：搜索、全部 / 星标 / 归档分组、排序、网格与列表视图。
- 新建、重命名、星标、归档、还原与删除剧本。
- 回收站：还原、彻底删除，进入回收站满 30 天自动清理。
- 命令面板（`⌘K` / `Ctrl+K`）：页面跳转、外观与语言切换。

### 写作工作台

- 块式剧本编辑器，支持九种块类型：场景标题、动作、人物、对白、转场、备注、镜头、声音、字幕。
- 场景标题四格（场号、镜头、地点、时间）、`@` 角色提及、连续对白、多块选区、自动保存。
- 13 种镜头类型与构图示意，实时统计单场字数与预估时长。
- 场次页：编辑标题与地点、查看上场人物与对话数、上下排序、删除。
- 大纲页：Markdown 编辑与预览、字数统计、离开前未保存确认。
- 分镜页：按场次分组管理镜头。

### 人物

- 人物卡片：头像（裁剪为 512×512）、小传与语言风格。
- 有向人物关系，可附关系备注。
- 每个人物的上场场次与对话数统计。

### 灵感便签

- 便签墙支持 2 / 3 / 4 列切换、行内编辑、拖拽调整高度、置顶与删除。

### 镜头库

- 展示全部镜头类型及其构图示意，可开关每种镜头是否出现在编辑器的镜头选择器中。

### AI 助手（可选，自备密钥）

- 写作页右侧栏助手，在设置中配置 OpenAI 兼容或 Anthropic Messages 接口、API Key 与模型。
- 流式回复、多会话、重试、继续生成、排队发送；运行过程在页面切换与应用重启后可恢复。
- 模型以提案形式改稿而不直接写入，由你确认应用、忽略或撤销；场景修订指纹可识别过期提案。
- `@` 引用场次、人物、道具、分镜与大纲；`/handle` 调用技能；模型可通过 `invoke_skill` 加载技能；支持 token 预算、用量统计与 `/compact` 上下文压缩检查点。
- 保存配置前会先校验接口可用性。

### 技能

- 统一的写作技能库：内置核心技能、可浏览的技能目录、新建 / 上传 / 导入、启用 / 停用，以及单个技能的 AI 暴露、置顶快捷位与参数提示。

### 设置与外观

- 本机创作者资料、浅色 / 深色 / 护眼 / 跟随系统主题、中英文界面。
- 存储占用概览、一键打开用户数据目录、仅本地校验的版本检查。

### 导出

- 在工作台设置弹窗中导出 Markdown、HTML 与 PDF。
- 支持全部场次、当前场次或自定义范围。
- HTML / PDF 可选页脚水印，按剧本分别记忆。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 运行时 | Electron 45（沙箱渲染进程、上下文隔离、preload 桥接） |
| 构建 | electron-vite 6、Vite 8、electron-builder 26 |
| 界面 | Vue 3（`<script setup>`）、Vue Router 5（hash 路由）、Reka UI、Tailwind CSS 4 |
| 国际化 | vue-i18n（中文 / 英文） |
| Markdown | markdown-it |
| 持久化 | 主进程 `node:sqlite`（`DatabaseSync`），无原生依赖 |
| 语言 | TypeScript 5.9、pnpm |

## 快速开始

需要 Node.js >= 20.19.0 与 pnpm。

```bash
pnpm install
pnpm dev
```

`pnpm dev` 同时启动 Vite dev server 与 Electron 窗口。渲染进程热更新；主进程与 preload 改动会自动重启主进程。

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 开发模式 |
| `pnpm start` | 预览已构建产物（需先 `pnpm build`） |
| `pnpm typecheck` | 主进程、preload 与渲染进程类型检查 |
| `pnpm lint` | ESLint 检查（不写文件） |
| `pnpm lint:fix` | 自动修复 |
| `pnpm build` | 类型检查并构建到 `out/` |
| `pnpm pack:dir` | 免安装目录包 |
| `pnpm dist:win` / `dist:mac` / `dist:linux` | 生成安装包（NSIS / DMG / AppImage） |

包管理以 `pnpm-lock.yaml` 为准。提交时 `simple-git-hooks` 会调用 `lint-staged`，对暂存区文件运行 `eslint --fix`。

## 数据与隐私

- **数据库**：`app.getPath('userData')/lamp.db`（SQLite，WAL 模式）——macOS 为 `~/Library/Application Support/lamp/lamp.db`，Windows 为 `%APPDATA%\lamp\lamp.db`，Linux 为 `~/.config/lamp/lamp.db`。可在 **设置 → 用户数据目录** 查看路径并直接打开目录。
- **存储内容**：全部剧本（场次、正文块、大纲、人物、人物关系、道具、分镜）、灵感便签、写作技能、创作者资料、AI 对话与偏好。首次启动不写入演示剧本，仅内置两条核心写作技能。
- **渲染层偏好**：界面语言、主题、工作台视图、栏宽与每个剧本的导出水印保存在 `localStorage` 的 `lamp:` 前缀键中。
- **AI 配置**：接口类型、请求地址、API Key 与模型保存在本机数据库；API Key 以明文落盘。应用只会向你配置的接口发起网络请求。
- **离线行为**：无登录、无云同步、无遥测、无更新服务器；「检查更新」仅在本地校验当前版本。
- **恢复**：数据库损坏时会改名为 `lamp.db.corrupt-<时间戳>` 并重建空库。备份请在退出应用后复制 `lamp.db`（若存在 `lamp.db-wal` 需一并复制）。

## 项目结构

```text
src/
  main/       Electron 主进程：窗口、IPC、SQLite 存储、领域服务、AI 运行时
  preload/    暴露给渲染进程的窄接口 window.api
  renderer/   Vue 3 应用：页面、组件、composables、i18n 语言包
  shared/     与框架无关的类型、纯函数、AI 提示词、技能目录
docs/
  DATABASE.md 数据库表结构、迁移与读写策略
```

主进程与渲染进程通过 `@shared` 共享类型与纯函数；渲染进程不直接接触 Node、数据库或文件系统。

## 文档

- [数据库架构](docs/DATABASE.md)——表结构、索引、迁移与读写策略。

## License

MIT
