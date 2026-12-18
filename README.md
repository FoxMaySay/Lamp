# inksss moke

短剧脚本工作台：一句话梗概 → 整季结构、分集钩子、人物小传、台词样例。桌面端由
**Electron + Vue 3 + Reka UI + Tailwind CSS 4** 实现，当前为本地演示，生成结果为示例数据，未连接任何模型服务。

## 技术栈

| 依赖 | 版本 | 用途 |
| --- | --- | --- |
| electron | 45.8.2 | 桌面运行时 |
| electron-vite | 6.0.0 | 一套配置构建 main / preload / renderer |
| vite | 8.4.4 | 开发服务器与打包 |
| vue | 3.5.47 | 渲染层框架 |
| reka-ui | 2.12.0 | 无样式可访问组件（Dialog / Tabs / Select / Switch / Tooltip / Dropdown / ToggleGroup） |
| tailwindcss + @tailwindcss/vite | 4.3.5 | CSS-first 设计令牌与工具类 |
| vue-router | 5.7.5 | hash 路由（打包后从 `file://` 加载） |
| @vueuse/core | 15.1.0 | `useColorMode` / `useStorage` / `createGlobalState` |
| lucide-vue-next | 1.0.0 | 图标（仅 Lucide） |
| typescript / vue-tsc | 5.9.3 / 3.4.3 | 类型检查 |
| electron-builder | 26.18.0 | 打包安装包 |
| @fontsource（Inter / JetBrains Mono / Instrument Serif） | 5.3.x | 自托管字体，不请求外部 CDN |

> 关于 HeroUI：HeroUI v3 只有 React 实现（peer 要求 React ≥ 19 + Tailwind ≥ 4），没有 Vue 版本。
> 本项目保持 Vue 3，用 Reka UI 承载交互与可访问性、用 Tailwind 4 令牌承载视觉，两者组合起来就是这套界面。

## 快速开始

```bash
npm install
npm run dev
```

开发态同时启动 Vite dev server 与 Electron 窗口，`src/renderer/**` 热更新，`src/main/**` 与
`src/preload/**` 改动会自动重启主进程。

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发模式 |
| `npm run start` | 预览已构建产物（需先 `npm run build`） |
| `npm run typecheck` | 主进程 + 渲染进程类型检查 |
| `npm run build` | 类型检查 + 产出 `out/` |
| `npm run pack:dir` | 免安装目录包到 `dist/win-unpacked` |
| `npm run dist:win` / `dist:mac` / `dist:linux` | 生成安装包 |

## 界面结构

```
侧边栏（品牌 / 路由 / 配额）   顶栏（面包屑 / ⌘K / 主题菜单）
┌────────────────────────────┬──────────────────────────────────────┐
│ 创作台  一句话梗概 + 参数    │ 右侧：创作提示、继续写作              │
│         生成进度 → 结果 Tabs │                                      │
├────────────────────────────┴──────────────────────────────────────┤
│ 脚本库  搜索 + 状态筛选 + 详情抽屉（可导入本地大纲）                │
│ 设置    外观 / 创作默认值 / 运行环境                                │
└───────────────────────────────────────────────────────────────────┘
```

- **创作台**：输入梗概 → 选择题材/集数/调性 → 分四步展示生成进度 → 结果分为分集结构、剧情钩子、
  人物小传、台词样例四个 Tab。所有生成内容都带虚线「示例输出」标记。
- **脚本库**：标题/梗概/题材搜索，按状态筛选，点击行打开右侧详情抽屉；「导入本地大纲」走
  Electron 的文件对话框，把选中的文本文件变成一条草稿。
- **设置**：主题（跟随系统/浅色/深色）、创作默认值（持久化在本机，创作台新建时读取）、运行环境
  （版本矩阵、userData 路径复制与打开）。
- **命令面板**：`⌘K` / `Ctrl+K`，键盘上下选择、回车执行，可跳转页面或切换主题。

## 目录结构

```
inksss
├─ electron.vite.config.ts          # 三个构建目标 + Tailwind Vite 插件
├─ electron-builder.yml
├─ tsconfig.json / .node.json / .web.json
└─ src
   ├─ main/index.ts                 # 窗口、IPC（app:info / dialog:open-text-file / shell:open-user-data）
   ├─ preload/index.ts              # contextBridge 暴露 window.api
   ├─ preload/index.d.ts
   ├─ shared/types.ts               # 三端共享类型
   └─ renderer
      ├─ index.html                 # 含 CSP
      └─ src
         ├─ main.ts / App.vue       # 应用外壳：侧边栏、顶栏、路由出口、⌘K、Toast
         ├─ style.css               # @theme 设计令牌 + 明暗两套语义色 + 基础层
         ├─ router/index.ts
         ├─ data/demo.ts            # 示例内容（含 sample 标记约定）
         ├─ composables/            # useAppearance / usePreferences / useRuntimeInfo / useToast
         ├─ lib/utils.ts            # cn()：clsx + tailwind-merge
         ├─ components/ui/          # Button / IconButton / Card / Badge / Kbd / Field / Input /
         │                          # Textarea / Select / SwitchRow / SegmentedControl / Tooltip /
         │                          # EmptyState / Toaster
         ├─ components/layout/      # AppSidebar / TopBar / CommandPalette
         └─ pages/                  # StudioPage / LibraryPage / SettingsPage
```

## 设计系统

- **唯一令牌来源**是 `src/renderer/src/style.css`：`:root` 与 `.dark` 各定义一套语义色，再通过
  `@theme inline` 映射成 `bg-surface`、`text-ink`、`border-line`、`text-accent` 等工具类。
  组件里不写死颜色值。
- **明暗两套**由 `<html class="dark">` 切换，`useColorMode` 负责持久化与系统偏好。
- **状态色**只有 `accent`（翡翠绿）与 `danger`，其余用中性层级 `canvas / surface / surface-2 / surface-3`。
- **示例数据一律带虚线徽章**（`Badge variant="sample"`），避免占位数字被误读为真实结果。
- **动效**只用于状态变化：`animate-fade-in`、`animate-rise`、`animate-slide-in`，均为 CSS keyframes。

## 进程间通信

```ts
// main
ipcMain.handle('app:info', () => ({ electron: process.versions.electron, /* ... */ }))

// preload
contextBridge.exposeInMainWorld('api', { info: () => ipcRenderer.invoke('app:info') })

// renderer
const info = await window.api.info()
```

现有通道：`app:info`（运行时信息）、`dialog:open-text-file`（选择并读取文本文件）、
`shell:open-user-data`（在文件管理器中打开 userData 目录）、`app:greeting`（主进程 → 渲染进程推送）。
新增通道时同步更新 `src/shared/types.ts` 的 `ElectronApi`，三端类型会一起报错，不会漏改。

## 常见问题

**为什么 TypeScript 是 5.9.3 而不是 7.x？**
TS 7 是原生编译器，不再提供 `ts.createProgram` 等 JS API，而 `vue-tsc` 依赖这套 API 检查 `.vue`。
去不掉 `vue-tsc` 就继续用 5.x。

**Electron 二进制没装好 / `Cannot find native binding`？**
Electron 45 首次加载时按需下载；本机缺少 VC++ 运行时可手动解压：

```powershell
$zip = Get-ChildItem "$env:LOCALAPPDATA\electron\Cache" -Recurse -Filter 'electron-v*-win32-x64.zip' | Select-Object -First 1
Expand-Archive -LiteralPath $zip.FullName -DestinationPath node_modules\electron\dist -Force
Set-Content node_modules\electron\path.txt 'electron.exe' -NoNewline
```

**安全默认值**
`contextIsolation: true`、`nodeIntegration: false`、`index.html` 内置 CSP（仅允许本地资源）、
外链交给系统浏览器。`sandbox` 为 `false` 只是为了让 preload 能解析依赖，preload 只暴露
`window.api` 一个对象。

## License

MIT
