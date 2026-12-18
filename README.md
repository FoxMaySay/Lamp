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
| `npm run lint` | antfu ESLint 规范检查（不写文件） |
| `npm run lint:fix` | 按规范自动格式化 |
| `npm run build` | 类型检查 + 产出 `out/` |
| `npm run pack:dir` | 免安装目录包到 `dist/win-unpacked` |
| `npm run dist:win` / `dist:mac` / `dist:linux` | 生成安装包 |

提交时 `simple-git-hooks` 会调用 `lint-staged`，对暂存区的代码跑一次 `eslint --fix` 再提交；
`npm install` 通过根目录的 `prepare` 脚本自动装好这个钩子。

## License

MIT
