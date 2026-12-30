# Lamp

[English](README.md) | **简体中文**

本地优先的灵感便签与个人任务桌面端。

Lamp 是一个单用户 Electron 应用，用来随手记录点子并跟踪个人任务：支持 Markdown 的便签墙、用于安排待办日期的月历、Linear 风格的任务列表，外加一个保存外观、语言与存储设置的小型设置中心。没有登录、账号、后端或遥测——便签、任务与偏好都保存在本机 SQLite 数据库，不会上传到任何地方。

## 功能

### 日历

- 月历展示每天到期的任务，单日任务过多时折叠为“还有 N 项”。
- 支持上个月 / 下个月、回到今天、前一天 / 后一天，以及全部 / 未完成 / 已完成筛选；方向键切换选中日期，PageUp / PageDown 翻月。
- 选中日期面板可直接快速添加任务、一键切换完成状态，并打开共享的任务详情弹窗。

### 个人任务

- 按状态分组的列表（待办 / 进行中 / 已完成 / 已取消），分组可折叠，支持状态筛选与紧急 / 今天到期 / 星标快捷筛选。
- 按 `C` 再按 `Enter` 快速创建；每行可直接修改优先级（无至紧急）、星标、截止日期与循环规则。
- 截止日期浮层提供今天 / 明天 / 下周快捷选项，以及不循环 / 每天 / 每周 / 每月循环规则。
- 任务详情弹窗可编辑 Markdown 描述、元数据并在删除前二次确认；循环任务每次完成会保存为独立的已完成任务（计入统计与热力图），并自动生成下一次待办。
- 截止日期为本地日历日期，逾期与今天到期使用语义色区分。

### 灵感便签

- 便签墙支持 2 / 3 / 4 列切换，列数按设备记忆。
- 点击进入行内编辑，`Esc` 取消，`⌘/Ctrl + Enter` 保存。
- 使用 Markdown 的便签渲染预览；纯文本便签保留换行。
- 拖动底部手柄调整便签高度，高度写入数据库。
- 便签可置顶，删除前有二次确认。
- 空状态、加载与失败状态，失败可重试。

### 设置

- 浅色 / 深色 / 护眼 / 跟随系统主题。
- 中英文界面。
- 存储管理：数据库文件、预写日志缓存与便签/任务内容占用，WAL checkpoint + VACUUM 清理，以及打开用户数据目录。
- 离线版本检查：只核对本地构建版本，不连接任何服务器。

### 导航

- 侧栏包含灵感、任务及其项目、日历、统计与设置，命令面板（`⌘K` / `Ctrl+K`）可跳转页面、切换主题与语言。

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

- **数据库**：`app.getPath('userData')/lamp.db`（SQLite，WAL 模式）——macOS 为 `~/Library/Application Support/lamp/lamp.db`，Windows 为 `%APPDATA%\lamp\lamp.db`，Linux 为 `~/.config/lamp/lamp.db`。可在 **设置 → 存储管理** 查看路径并直接打开目录。
- **存储内容**：灵感便签、个人任务与主进程偏好。首次启动不写入演示便签或任务。
- **渲染层偏好**：界面语言、主题、任务筛选与便签列数保存在 `localStorage` 的 `lamp:` 前缀键中。
- **离线行为**：无登录、无云同步、无遥测，也不会发起任何网络请求。
- **恢复**：数据库损坏时会改名为 `lamp.db.corrupt-<时间戳>` 并重建空库。备份请在退出应用后复制 `lamp.db`（若存在 `lamp.db-wal` 需一并复制）。

## 项目结构

```text
src/
  main/       Electron 主进程：窗口、IPC、SQLite 存储、领域服务
  preload/    暴露给渲染进程的窄接口 window.api
  renderer/   Vue 3 应用：任务列表、便签墙、设置、组件、composables、i18n 语言包
  shared/     与框架无关的类型与纯函数
docs/
  DATABASE.md 数据库表结构与读写策略
```

主进程与渲染进程通过 `@shared` 共享类型与纯函数；渲染进程不直接接触 Node、数据库或文件系统。

## 文档

- [数据库架构](docs/DATABASE.md)——表结构、索引与读写策略。

## License

MIT
