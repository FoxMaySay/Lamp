# Lamp

本地单机短剧剧本工作台：管理剧本、分场写作、维护故事大纲与分镜脚本，并把剧本导出为 Markdown / HTML / PDF。应用无登录、无账号、无后端与网络请求，全部数据保存在本机。

桌面端由 **Electron + Vue 3 + Reka UI + Tailwind CSS 4** 实现；AI 能力不在本期范围内，后续阶段将在客户端配置模型 API 后接入。

## 页面

| 路由 | 页面 | 能力 |
| --- | --- | --- |
| `/workspace` | 工作台 | 剧本列表、搜索、全部/星标/归档分组、排序、网格/列表视图、新建、重命名、星标、归档、删除 |
| `/workbench/:scriptId` | 剧本工作台外壳 | 左栏导航与场次看板、可拖拽栏宽、内联改名、面包屑；隐藏全局侧栏的沉浸式布局 |
| `/workbench/:scriptId` | 项目首页 | 创建/更新时间、大纲字数、人物/道具/正文字数统计、子页入口、删除剧本 |
| `/workbench/:scriptId/write` | 写作页 | 剧本块编辑器、场景标题四格、块格式切换、@ 角色提及、连续对白、多块选区、自动保存与首存建场 |
| `/workbench/:scriptId/outline` | 大纲页 | Markdown 编辑与预览、字数统计、保存、离开确认 |
| `/workbench/:scriptId/storyboard` | 分镜页 | 按场次分组的镜头增删与删除 |
| `/workbench/:scriptId/scenes` | 场次页 | 场次标题/地点编辑、上场人物与对话数、上下排序、删除 |
| `/skills` | 技能 | 写作技能库：左栏已安装技能（筛选、启用/停用）+ 右栏浏览/上传/创建 + 详情抽屉 |
| `/settings` | 设置 | 偏好（账户与系统）：创作者资料、主题模式弹窗、语言弹窗、安全中心、存储管理、桌面端更新；关于与运行环境：运行环境信息、用户数据目录 |

剧本工作台内在设置弹窗中可打开「导出剧本」：选择 Markdown / HTML / PDF、全部/当前集/自定义范围，以及 HTML/PDF 页脚水印（按剧本记住）。

## 数据位置

- 剧本数据：`app.getPath('userData')/inksss.db`（SQLite；macOS 为 `~/Library/Application Support/inksss/inksss.db`，Windows 为 `%APPDATA%\inksss\inksss.db`，Linux 为 `~/.config/inksss/inksss.db`）。可在「设置 → 用户数据目录」查看路径并直接打开目录。数据库结构见 [`docs/DATABASE.md`](docs/DATABASE.md)。
- 数据库包含全部剧本（场次、正文块、大纲、人物、道具、分镜），以及本机创作者资料、写作技能库、安全策略偏好与本地审计记录；首次启动仅内置两条核心写作技能，不写入演示剧本。数据库损坏时会改名为 `inksss.db.corrupt-<时间戳>` 后重建空库。
- 界面偏好保存在渲染进程 `localStorage` 的 `inksss:` 前缀键中：语言、工作台视图、左栏宽度、每个剧本的导出水印等。

## 技术栈

| 依赖 | 版本 | 用途 |
| --- | --- | --- |
| electron | 45.8.2 | 桌面运行时（主进程、preload、沙箱） |
| electron-vite | 6.0.0 | 构建 main / preload / renderer |
| vite | 8.4.4 | 开发服务器与打包 |
| vue | 3.5.47 | 渲染层框架 |
| vue-router | 5.7.5 | hash 路由（打包后从 `file://` 加载） |
| reka-ui | 2.12.0 | 无样式可访问组件（Dialog / Select / Switch / Tooltip / Dropdown / ToggleGroup） |
| tailwindcss + @tailwindcss/vite | 4.3.5 | CSS-first 设计令牌与工具类 |
| vue-i18n | 11.5.2 | 中/英双语文案 |
| markdown-it | 15.1.0 | 大纲 Markdown 预览与源行定位 |
| @vueuse/core | 15.1.0 | `useStorage` / `useElementSize` / `useMediaQuery` 等 |
| lucide-vue-next | 1.0.0 | 图标（仅 Lucide） |
| class-variance-authority | 0.7.1 | 组件变体 |
| @fontsource-variable/jetbrains-mono | 5.3.1 | 自托管等宽字体，不请求外部 CDN |
| typescript / vue-tsc | 5.9.3 / 3.4.3 | 类型检查 |
| electron-builder | 26.18.0 | 打包安装包 |

> 关于 HeroUI：HeroUI v3 只有 React 实现，本项目保持 Vue 3，用 Reka UI 承载交互与可访问性、用 Tailwind 4 令牌承载视觉。

## 快速开始

```bash
pnpm install
pnpm dev
```

开发态同时启动 Vite dev server 与 Electron 窗口，`src/renderer/**` 热更新，`src/main/**` 与 `src/preload/**` 改动会自动重启主进程。

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 开发模式 |
| `pnpm start` | 预览已构建产物（需先 `pnpm build`） |
| `pnpm typecheck` | 主进程 + 渲染进程类型检查 |
| `pnpm lint` | antfu ESLint 规范检查（不写文件） |
| `pnpm lint:fix` | 按规范自动格式化 |
| `pnpm build` | 类型检查 + 产出 `out/` |
| `pnpm pack:dir` | 免安装目录包 |
| `pnpm dist:win` / `dist:mac` / `dist:linux` | 生成安装包 |

包管理以 `pnpm-lock.yaml` 为准。提交时 `simple-git-hooks` 会调用 `lint-staged`，对暂存区代码运行 `eslint --fix`。

## License

MIT
