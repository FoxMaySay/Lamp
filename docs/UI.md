# Quill UI 规范

版本 1.0 · 2026-12-30 · 适用 Quill 0.1.x

本文件是 Quill 渲染层唯一的界面规范。界面上的颜色、字号、间距、圆角、控件高度、动效时长，以及"任务行长什么样""空状态怎么写"，都以这里为准；代码里出现的取值如果和本文冲突，视为缺陷。

设计语言参考 Linear：以任务为中心，近黑中性底色、克制的字体层级、稳定的信息密度、精确对齐、快速可预期的反馈。它不是"黑底 + 紫色光晕 + Inter"，也不是把整页对比度压低。

---

## 0. 怎么用这份文档

- 改界面之前：先读 §3 决策记录和 §4 设计 token，不要在组件里临时决定颜色和尺寸。
- 写组件时：读 §6 对应组件的规范，只用 §4.7 列出的语义 utility。
- 交付之前：按 §12 验收清单逐条走一遍，并在真实窗口里截图判断，而不是只看代码。
- 需要评审既有界面对不对味时：用 §13 的"不做"清单反查，并参考 `.agents/skills/linear-style-design/references/review-checklist.md`。
- 本文的数值来源见 §15；`.agents/skills/linear-style-design/` 是原样引入的参考 skill，不是构建依赖，renderer 不从它导入任何文件。

---

## 1. 一句话定义与三条边界

**定义**：Quill 界面服务于"持续、高频、准确地完成待办"这一件事，用近中性底色、单层结构、稳定的 36px 行高和明确的状态图标降低认知负担。

三条边界，避免把 Linear 风格学走样：

1. 这是 Linear 风格的独立实现，不是 Linear 官方规范，也不复制其 logo、字标和专有图形。
2. 高级感来自对齐、间距、字重和状态反馈，不来自渐变、发光、玻璃拟态或大圆角。
3. 层级靠位置、字重、字号和明度建立，不靠"每个区块一张卡片"。

---

## 2. 八条原则与 Quill 的落地

| 维度 | 要求 | 在 Quill 里的具体表现 |
|---|---|---|
| 注意力 | 内容优先于外壳 | 页头 44px 只有应用名和待办计数；不设侧边栏、不设横幅 |
| 颜色 | 近中性为底，语义色单独负责含义 | 界面只用中性灰阶；红色只表示错误与删除；品牌色首版不出现在正文里 |
| 层级 | 位置、间距、字号、字重、明度 | 页头 14/600、任务标题 14/400、辅助文字 12/400，不靠 700 加粗 |
| 结构 | 先分组和留白，再考虑分隔线 | 列表用连续 36px 行 + hover 底色承载，行之间不加边框，也不做卡片 |
| 密度 | 按输入方式决定 | 桌面指针 + 键盘：行高 36px、控件 32px、图标 16px，全应用统一 |
| 形状 | 中小圆角，普通面板不投影 | 按钮/输入 8px、任务行 6px、对话框 12px；只有浮层有阴影 |
| 反馈 | 快、局部、可恢复 | hover 100ms、对话框 200ms；失败原地显示原因并保留输入 |
| 无障碍 | 看得清、点得到、键盘能走完 | 正文对比度 ≥4.5:1、控件边界 ≥3:1、焦点环 2px 不被裁切、点击目标 ≥24px |

---

## 3. 决策记录（本项目的实际选择）

同一条原则在不同语境下取值不同，所以先把选择固定下来，后续界面不再逐页重新推导。

| 决策 | 取值 | 理由 |
|---|---|---|
| 设计语境 | 生产力工具 UI（单窗口桌面应用） | 高频、短会话、以键盘和指针为主；不套用营销页的大字号与光晕 |
| 密度 | default（行 36px / 控件 32px） | 单列清单信息量不大，无需 compact 的 28px；也无需 touch 的 44px |
| 主题 | 仅深色，`color-scheme: dark` | 与 Linear 的默认语境一致；首版不做主题切换，避免两套状态都要验证 |
| 主操作 | 反色填充（浅灰底 + 深色字） | 生产力界面避免大块品牌色；一个动作组只出现一个主按钮 |
| 品牌色 | `#5e6ad2` 仅登记为 token，首版界面不出现 | 品牌色作文字时对比度不足 4.5:1；克制使用比到处点缀更接近 Linear |
| 强调手段 | 白色文字 + 中性选中底色 + 形状/图标 | 选中、完成等状态不能只靠色相区分 |
| 主操作位置 | 顶部新增输入框 + 右侧"添加"按钮 | 单页应用没有多层导航，主路径应当始终可见 |
| 卡片 | 不使用卡片，列表直接铺在 canvas 上 | 待办是连续扫描对象，不是一组独立对象 |
| 动效 | CSS transition，不引入动效库 | 100/200ms 的过渡足够，framer-motion 属于过度依赖 |
| 图标 | lucide-vue-next，16px，stroke 1.5 | 单一图标族；线性图标与界面字重匹配 |
| 字体 | 系统字体栈优先，Inter 可选本地打包 | 应用离线可用且 CSP 限制外链字体；不因字体缺失改变排版 |

---

## 4. 设计 token

三层结构，缺一不可：

```text
设计决策（颜色职责 / 字号 / 密度 / 状态规则）
        ↓
语义 token（canvas / fg-muted / line-control / state-hover）
        ↓
Tailwind 4 @theme 与组件实现（bg-canvas / text-fg-muted / border-line-control）
```

组件只消费第二层的语义 token。**禁止**在组件里写 `zinc-*`、`neutral-*`、`slate-*`、`#hex`、`rgb()` 或任意 `[...]` 颜色值。

### 4.1 颜色

深色是唯一启用的主题。数值取自 Linear 风格基线，已按 Quill 的 36px 行高与 14px 中文正文校验对比度。

| 语义 token | 值 | 用途 | 合成后对比度 |
|---|---|---|---|
| `canvas` | `#09090a` | 应用根背景 | — |
| `surface` | `#121213` | 工作面板、列表容器 | — |
| `subtle` | `#161617` | 次级区域（如禁用按钮底） | — |
| `raised` | `#1b1b1c` | 菜单、对话框、浮层 | — |
| `control` | `#1b1b1c` | 输入框底色 | — |
| `state-hover` | `rgb(255 255 255 / 4%)` | 行、标签、图标按钮的 hover 叠加 | — |
| `state-pressed` | `rgb(255 255 255 / 7%)` | 按下反馈 | — |
| `state-selected` | `rgb(255 255 255 / 6%)` | 选中底色（需配合形状线索） | — |
| `action` | `#e5e5e6` | 主按钮底色（反色） | — |
| `action-fg` | `#09090a` | 主按钮文字 | 15.8:1 on action |
| `action-hover` | `#ffffff` | 主按钮 hover | — |
| `fg` | `#f7f8f8` | 标题、正文、输入值 | 18.7:1 on canvas |
| `fg-secondary` | `#d0d6e0` | 描述、对话框正文 | 13.6:1 on canvas |
| `fg-muted` | `#8a8f98` | 辅助文字、占位符、未选中标签 | 6.1:1 on canvas / 5.8:1 on surface |
| `fg-disabled` | `#62666d` | 真正不可操作的文字 | 3.5:1 on canvas（仅禁用态） |
| `line-subtle` | `rgb(255 255 255 / 6%)` | 页头/工具栏/页脚分隔线 | — |
| `line` | `rgb(255 255 255 / 9%)` | 普通容器描边、次要按钮边框 | — |
| `line-strong` | `rgb(255 255 255 / 14%)` | 浮层描边 | — |
| `line-control` | `#777980` | 输入框、未选中的状态圈 | 4.0:1 on control（≥3:1） |
| `focus` | `#828fff` | 键盘焦点环 | 6.0:1 on raised |
| `accent` | `#5e6ad2` | 品牌强调（首版仅登记，不用于界面文字） | 4.2:1 on canvas（不达标，仅限填充） |
| `accent-hover` | `#5661c4` | 品牌填充 hover | — |
| `danger` | `#eb5757` | 错误文案、删除动作 | 4.9:1 on raised |
| `success` | `#27a644` | 保存成功等系统反馈 | — |
| `warning` | `#f2c94c` | 需要留意的提示 | — |
| `scrim` | `rgb(0 0 0 / 60%)` | 对话框遮罩 | — |

使用规则：

1. 文字只有三级：`fg`、`fg-secondary`、`fg-muted`。不要为了"更精致"再加第四级浅灰；`fg-disabled` 只用于真正不可操作的控件，不是正文层级。
2. 半透明状态色必须按最终叠加结果判断对比度，不能只看 rgba 字面值。hover 叠在 `surface` 上的结果按 4% 白计算。
3. 分割线按职责选：结构性分隔用 `line-subtle`，普通容器用 `line`，浮层用 `line-strong`。输入框和状态圈必须用 `line-control`，6% 白线画不出可识别的控件边界。
4. 状态不能只靠颜色：完成态有勾选图标，选中标签有下划线，错误有文案。
5. 红色只用于错误和删除动作，不用于强调、图标装饰或"重要"。
6. 品牌色不得作为正文文字颜色；若将来需要链接，使用 `fg` + 下划线，或 `focus` 色系。

### 4.2 字体与字号

字体栈（不加载远程字体，CSP 只允许 `self` 与 `data:`）：

```css
--font-sans: Inter, 'Segoe UI Variable Text', 'Segoe UI', system-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif;
--font-mono: ui-monospace, 'SFMono-Regular', Consolas, monospace;
```

Inter 仅在随应用本地打包时生效；缺失时由系统字体接管，排版不得因此错位。

| 角色 | 字号 / 行高 | 字重 | 用途 |
|---|---|---|---|
| micro | 11 / 16 | 500 | 快捷键提示（kbd）、极短辅助标记 |
| caption | 12 / 18 | 400 | 计数、页脚版本号、错误提示 |
| ui | 14 / 21 | 400–500 | 任务标题、按钮、输入框、标签、对话框正文 |
| body | 15 / 24 | 400 | 空状态说明、需要阅读的段落 |
| heading | 20 / 28 | 600 | 仅用于对话框标题 |

规则：

- 中文界面默认 14px（`ui`），不要套用 Linear 英文截图的 13px；英文与数字在 14px 下同样成立。
- 字重只用 400 / 500 / 600。不存在 700 的界面标题；强调优先用字号、位置和间距。
- 中文不设置负字距；只有 ≥20px 的英文标题可考虑 `-0.012em`，中文标题保持 `normal`。
- 数字用于计数时加 `tabular-nums`，避免切换筛选时宽度跳动。
- 不使用全大写字标、不用斜体、不用渐变文字。

### 4.3 间距

4px 基准：`4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64`。组件内允许 6px 的图标间距（`gap-1.5`），2px 只用于微调。

| 场景 | 取值 |
|---|---|
| 图标与文字 | 8px（状态圈与标题 8px） |
| 组件内部（按钮/输入/行） | 8px 与 12px |
| 表单字段之间 | 12px |
| 信息分组之间 | 16px / 24px |
| 内容面板内边距 | 24px |
| 页面左右留白 | 24px |
| 列表与页头/页脚之间 | 16px |

### 4.4 圆角、边框、阴影

| 角色 | 圆角 | 边框 | 阴影 |
|---|---|---|---|
| 任务行 | 6px | 无 | 无 |
| 按钮、输入框 | 8px | `line`（输入框用 `line-control`） | 无 |
| 图标按钮 | 6px | 无 | 无 |
| 对话框、浮层 | 12px | `line-strong` | `0 16px 48px rgb(0 0 0 / 40%)` |
| 菜单（首版没有） | 12px | `line-strong` | `0 8px 24px rgb(0 0 0 / 28%)` |
| kbd | 4px | `line` | 无 |
| 状态圈 | 9999px | `line-control`（1.5px） | 无 |

- 普通平面不加外阴影；只有真正浮起的层才有阴影。
- 边框统一 1 CSS px，不做 0.5px。嵌套圆角按"内 = 外 − 间距"估算，不要内外同值。
- 不做内发光、外发光、彩色描边。

### 4.5 尺寸

| 元素 | 尺寸 |
|---|---|
| 应用窗口默认 | 960 × 680（最小 720 × 520） |
| 页头 / 工具栏 | 44px 高 |
| 页脚 | 32px 高 |
| 内容列 | 最大 640px，居中，左右各 24px 留白 |
| 任务行 | 36px 高 |
| 标准控件（输入框、按钮） | 32px 高 |
| 紧凑控件（行内重命名输入、图标按钮） | 28px 高 |
| 图标 | 16px（行内、按钮内），20px（空状态） |
| 状态圈 | 视觉 16px；可点区域 24px |
| 对话框 | 宽 400px，最大 `100vw - 32px` |
| kbd | 20px 高 |
| 点击目标 | 任意可操作元素 ≥24 × 24px；触摸场景 ≥44 × 44px |

### 4.6 动效

| 场景 | 时长 | 缓动 |
|---|---|---|
| hover / 颜色反馈 | 100ms | `cubic-bezier(.25, .46, .45, .94)` |
| 行内动作显隐 | 100ms | 同上 |
| 对话框进入 | 200ms（透明度 + `scale(.98 → 1)`） | 同上 |
| 关闭/退出 | 100ms | 同上 |

- 只过渡 `colors`、`opacity`、`transform`，**禁止** `transition-all`。
- hover 不做位移、缩放、阴影变化；按下反馈 ≤80ms。
- 动效不得阻塞键盘操作，也不得推迟数据展示。
- `prefers-reduced-motion: reduce` 时全部时长归零，只保留即时状态变化。
- 首版不设菜单动效、不做列表进场动画。

### 4.7 Tailwind 4 `@theme` 参考实现

复制到 `src/renderer/src/style.css`，作为唯一 token 源；同时把 `body` 的默认字体与底色收敛到 `canvas`。

```css
@import 'tailwindcss';

@theme {
  /* Surfaces */
  --color-canvas: #09090a;
  --color-surface: #121213;
  --color-subtle: #161617;
  --color-raised: #1b1b1c;
  --color-control: #1b1b1c;

  /* Text */
  --color-fg: #f7f8f8;
  --color-fg-secondary: #d0d6e0;
  --color-fg-muted: #8a8f98;
  --color-fg-disabled: #62666d;

  /* Lines */
  --color-line-subtle: rgb(255 255 255 / 6%);
  --color-line: rgb(255 255 255 / 9%);
  --color-line-strong: rgb(255 255 255 / 14%);
  --color-line-control: #777980;

  /* Interaction overlays */
  --color-state-hover: rgb(255 255 255 / 4%);
  --color-state-pressed: rgb(255 255 255 / 7%);
  --color-state-selected: rgb(255 255 255 / 6%);

  /* Primary action */
  --color-action: #e5e5e6;
  --color-action-fg: #09090a;
  --color-action-hover: #ffffff;

  /* Brand and feedback */
  --color-accent: #5e6ad2;
  --color-accent-hover: #5661c4;
  --color-focus: #828fff;
  --color-danger: #eb5757;
  --color-success: #27a644;
  --color-warning: #f2c94c;
  --color-scrim: rgb(0 0 0 / 60%);

  /* Radii */
  --radius-xs: 4px;
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;

  /* Type scale */
  --text-micro: 0.6875rem;
  --text-micro--line-height: 1rem;
  --text-caption: 0.75rem;
  --text-caption--line-height: 1.125rem;
  --text-ui: 0.875rem;
  --text-ui--line-height: 1.3125rem;
  --text-body: 0.9375rem;
  --text-body--line-height: 1.5rem;
  --text-heading: 1.25rem;
  --text-heading--line-height: 1.75rem;

  /* Fonts */
  --font-sans: Inter, 'Segoe UI Variable Text', 'Segoe UI', system-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  --font-mono: ui-monospace, 'SFMono-Regular', Consolas, monospace;

  /* Motion */
  --ease-out-soft: cubic-bezier(.25, .46, .45, .94);
  --default-transition-duration: 100ms;

  /* Elevation */
  --shadow-dialog: 0 16px 48px rgb(0 0 0 / 40%);
  --shadow-popover: 0 8px 24px rgb(0 0 0 / 28%);
}

@layer base {
  :root {
    color-scheme: dark;
  }

  html,
  body,
  #app {
    height: 100%;
  }

  body {
    margin: 0;
    background: var(--color-canvas);
    color: var(--color-fg);
    font-family: var(--font-sans);
    font-size: var(--text-ui);
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }

  ::selection {
    background: rgb(94 106 210 / 32%);
  }

  :focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  * {
    scrollbar-width: thin;
    scrollbar-color: var(--color-line-strong) transparent;
  }
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --default-transition-duration: 0ms;
  }
}
```

### 4.8 浅色主题（预留，首版不启用）

浅色是另一套取值，不是深色的逐项反相；一旦启用，每个组件的每个状态都要在浅色下重新验证对比度。数值见 `.agents/skills/linear-style-design/assets/linear-tokens.css` 的 `:root` 段（canvas `#f9f9fa`、surface `#ffffff`、fg `#1b1b1b`、fg-muted `#68696f`、line-control `#82838a`）。在真正需要之前，不要写 `data-theme` 切换逻辑，也不要组件内双写两套颜色。

---

## 5. 布局

单窗口、单列、单列表。没有侧边栏、没有多视图导航、没有检查器。

```text
┌──────────────────────────────────────────────────────────┐
│ 页头 44px    Feather Quill                    3 项待办   │
├──────────────────────────────────────────────────────────┤
│ 工具栏 44px  全部 12   待办 3   已完成 9                  │
├──────────────────────────────────────────────────────────┤
│                                                          │
│   [ 添加任务，回车保存            ]   [ 添加 ]            │
│                                                          │
│   ○ 写 UI 规范                                           │
│   ◉ 搭建脚手架                                           │
│                                                          │
│  （列表区域滚动，页头/工具栏/页脚固定）                    │
│                                                          │
├──────────────────────────────────────────────────────────┤
│ 页脚 32px   Quill 0.1.0 · Electron 45                   │
└──────────────────────────────────────────────────────────┘
```

规则：

1. 页头、工具栏、页脚 `shrink-0`，只有中间列表滚动；滚动条用细样式（见 §4.7 的 base 规则），不隐藏。
2. 内容列 `mx-auto w-full max-w-[640px] px-6`，页头/工具栏/页脚的分隔线与内容列无关，通栏显示。
3. 页头与工具栏之间不重复放标题；工具栏只放筛选，不放主操作按钮。
4. 新增输入框放在滚动区域之外、列表的正上方，滚动时不会滚走，也不做悬浮定位。
5. 列表底部留 24px 余量，避免最后一行贴住页脚。
6. 窗口最小 720 × 520：该宽度下内容列仍为 640px，不做断点折叠；200% 缩放时按 320 CSS px 等效宽度检查内容是否溢出。
7. 应用非无边框窗口，不使用自绘窗口按钮，不覆盖系统拖拽区。

---

## 6. 组件规范

### 6.1 页头

- 高 44px，左右内边距 24px，底边 `line-subtle`。
- 左：Feather 图标 16px `fg-muted` + "Quill" 14px / 600 `fg`，间距 8px。
- 右：待办计数，12px `fg-muted`，`tabular-nums`，文案"3 项待办"。
- 页头不放假按钮、不放设置入口；首版没有设置页。

### 6.2 过滤标签（全部 / 待办 / 已完成）

- 位置：工具栏行，高 44px，与页头同宽，底边 `line-subtle`；标签之间 20px。
- 每个标签：14px，`fg-muted`；hover 变 `fg`（100ms，仅颜色）。
- 选中：`fg` + 500 字重 + 底部 2px 指示条（`bg-fg`，压在工具栏底线上，`-bottom-px`）。
- 计数：12px `fg-muted`，与标签文字间距 6px，`tabular-nums`。
- 选中态不能只靠文字变亮：下划线是指示条，也是"当前位置"的形状线索。
- 键盘：每项是 `<button>`，`aria-current="page"` 表示当前筛选；焦点环 2px `focus`、偏移 2px。
- 切换筛选不改变滚动位置以外的布局，不出现加载骨架；数据在内存中，切换即时完成。

### 6.3 任务行

结构：`<li>` 36px 高，flex，`rounded-sm`，左右内边距 8px，行间不加边框。

- 状态圈：可点区域 24 × 24px，内含 16px 圆，1.5px `line-control` 描边；hover 描边转 `fg-muted`。
- 已完成：圆填 `fg-muted`，内部 10px 对勾 `canvas` 色（不是绿色，也不靠色相表达完成）。
- 标题：14px / 21，`fg`，单行，`truncate`，左侧间距 8px；完成后标题转 `fg-muted`，不加删除线（完成状态由图标和明度共同表达）。
- 行 hover：`bg-state-hover`，100ms，只变底色，不位移、不加阴影。
- 行内动作（重命名、删除）：靠右，两个 28px 图标按钮；默认 `opacity-0`，`group-hover` 与 `group-focus-within` 时 `opacity-100`，100ms。
- 动作必须键盘可达：Tab 进入按钮时因 `focus-within` 而显现；不允许 `display: none` 或 `pointer-events-none` 把按钮藏掉。
- 长标题截断后，完整内容通过重命名（F2，或点重命名按钮）可达；不能只靠 `title` 属性。
- 状态圈实时更新：切换完成时按钮进入 `aria-busy`，等待 `window.api` 返回后再改状态；失败则保持原状态并在列表上方显示错误。首版不做乐观更新。

### 6.4 新增输入

- 位于列表顶部，与内容列同宽，底部间距 16px。
- 输入框 32px 高，`rounded-md`，底色 `control`，1px `line-control`，左右内边距 12px，14px 文字。
- 占位符："添加任务，回车保存"，`fg-muted`。
- 焦点：边框保持 `line-control`，外加 2px `focus` 焦点环、偏移 2px（不靠发光）。
- 右侧"添加"按钮 32px 高，主操作样式：`bg-action` 底 + `text-action-fg`，hover `bg-action-hover`（反色主操作，不用品牌色）。
- 输入为空时按钮禁用：`bg-subtle`、`text-fg-disabled`、无 hover。
- 回车提交；成功后清空输入框、焦点留在输入框（支持连续录入），新行追加在列表末尾。
- 提交中按钮显示 `aria-busy` 并阻止重复提交；提交失败保留输入内容，并在输入框下方显示 12px `danger` 错误（`role="alert"`），不弹 toast。
- 空白或纯空格标题由主进程拒绝，渲染层同样显示"任务标题不能为空"，而不是静默失败。

### 6.5 内联重命名

- 触发：行内"重命名"按钮，或行内任意元素聚焦时按 F2。
- 输入框替换标题位置：28px 高，`rounded-sm`，`bg-control`，边框 `focus` 色 1px，14px 文字；其余行元素保持原位，行高不变。
- Enter 保存，Esc 取消并恢复原文，失焦保存（空值按取消处理）。
- 保存失败：保持编辑态、保留输入、行下显示 12px `danger` 文案；不得关闭编辑态丢失输入。
- 保存成功后焦点回到该行。

### 6.6 图标按钮

- 28 × 28px，`rounded-sm`，透明底，图标 16px。
- 默认 `fg-muted`；hover `bg-state-hover` + `fg`；按下 `bg-state-pressed`。
- 破坏性动作（删除）hover 时文字转 `danger`，底色仍为中性 `state-hover`，不整片铺红。
- 每个图标按钮必须有 `aria-label`（"重命名任务：写 UI 规范"、"删除任务：写 UI 规范"），重复名称要带对象上下文。
- 禁用态去掉 hover 效果，`fg-disabled`。

### 6.7 删除确认对话框

用 Reka UI 的 `DialogRoot / DialogPortal / DialogOverlay / DialogContent / DialogTitle / DialogDescription / DialogClose`，不手写遮罩与焦点管理。

- 遮罩：`bg-scrim`，全屏固定。
- 面板：宽 400px，`max-w-[calc(100vw-32px)]`，`rounded-lg`，`bg-raised`，1px `line-strong`，内边距 24px，`shadow-dialog`。
- 标题："删除任务？" 20px / 600 `fg`，与正文间距 8px。
- 正文：14px / 21 `fg-secondary`，必须写明对象与后果，例如"「写 UI 规范」将被永久删除，此操作无法撤销。"
- 底部：右对齐，间距 8px，最多两个按钮。
  - 取消：次要按钮，32px，透明底 + `line` 边框 + `fg`，hover `state-hover`；初始焦点在此（默认焦点不能落在不可逆操作上）。
  - 删除：破坏性按钮，32px，透明底 + `danger` 文字 + 500 字重，hover `danger/10` 底；不整片填充红色。
- 焦点：打开时移入对话框，背景 inert，Tab 不逃逸；Esc 关闭并回到触发按钮。
- 进入 200ms（透明度 + `scale(.98 → 1)`），关闭 100ms；`prefers-reduced-motion` 下去掉缩放。
- 删除请求失败：对话框保持打开，正文下方显示 12px `danger` 文案，按钮恢复可点；成功后关闭并让焦点落到相邻行或新增输入框。

### 6.8 空状态

两种空状态，文案和动作必须区分，不能混用。

| 场景 | 标题 | 说明 | 动作 |
|---|---|---|---|
| 首次使用（库中无任务） | 还没有任务 | 任务只保存在这台电脑，离线也能用。 | 次要按钮"添加第一项任务"，点击聚焦新增输入框 |
| 筛选无结果（如待办为 0） | 没有待办任务 | 切回"全部"看看，或添加新任务。 | 次要按钮"查看全部"，切回全部筛选 |

- 布局：内容列内垂直居中，上下留白 64px，居中排列；图标 20px `fg-muted`，与标题间距 12px。
- 标题 14px / 500 `fg`；说明 15px / 24 `fg-muted`，最大宽度 40 个全角字符。
- 不使用大插画、不使用 40px 放大的 16px 图标（图标按绘制尺寸渲染）。
- 加载失败属于错误状态，不能伪装成"没有任务"。

### 6.9 错误与反馈

- 所有错误原地显示，说明"哪里失败、内容是否保留、下一步怎么办"；不使用全屏遮罩、不静默失败。
- 保存/删除失败保留用户输入；加载失败在列表区域显示标题 + 原因 + "重试"次要按钮。
- 错误文字 12px `danger`，与相关控件间距 4–8px，`role="alert"`。
- 首版不引入 toast、不引入全局错误横幅；页面级错误只在列表区域表达。
- 不使用红色边框作为唯一错误信号，必须同时有文字。

### 6.10 快捷键提示与页脚

- 页脚 32px，左右 24px，顶边 `line-subtle`，12px `fg-muted`，内容为"Quill 0.1.0 · Electron 45"这类只读信息，不放假链接。
- 需要提示快捷键时用 kbd：11px mono、20px 高、`rounded-xs`、`line` 边框、`fg-muted`，例如 `Enter`、`Esc`、`F2`。
- 只展示真实存在的快捷键，键名按平台正确书写（Windows 用 `Ctrl`，macOS 用 `⌘`）。

---

## 7. 状态契约

每个可交互元素都必须覆盖它可能进入的状态，不能只做默认态截图。

| 组件 | 默认 | hover | 按下 | 焦点 | 选中/当前 | 禁用 | 进行中 | 错误 |
|---|---|---|---|---|---|---|---|---|
| 过滤标签 | `fg-muted` | `fg`（100ms） | `state-pressed` 底 | 2px `focus` 环 | `fg` + 500 + 2px 下划线 | — | — | — |
| 任务行 | 透明 | `state-hover` | — | 行内按钮聚焦时显现 | 完成态：填充圆 + `fg-muted` 标题 | — | 状态圈 `aria-busy` | 列表顶部错误文案 |
| 状态圈 | 16px 圆 + `line-control` | 描边 `fg-muted` | 底色 `state-pressed` | 24px 可点区 + 焦点环 | 填充 `fg-muted` + 对勾 | — | 不接受第二次点击 | 保持原状态 + 文案 |
| 新增输入 | `control` 底 + `line-control` | 边框不变 | — | `focus` 环 2px | — | — | 按钮 `aria-busy` | `danger` 边框 + 文案 |
| 主按钮 | 反色填充 | 提亮 | 更亮 | 2px 环 | — | `bg-subtle` + `fg-disabled` | `aria-busy` | — |
| 次要按钮 | 透明 + `line` | `state-hover` | `state-pressed` | 2px 环 | — | `fg-disabled` | — | — |
| 图标按钮 | `fg-muted` | `state-hover` + `fg` | `state-pressed` | 2px 环 | — | `fg-disabled`，无 hover | — | — |
| 对话框 | 遮罩 + `raised` 面板 | 按钮各自响应 | 按钮各自响应 | 焦点移入，Esc 关闭 | — | 确认按钮提交中禁用 | 按钮 `aria-busy` | 面板内错误文案，不关闭 |

状态优先级：禁用忽略交互；进行中阻止重复提交；焦点始终可见；选中态不能被 hover 覆盖；错误不清除焦点。

---

## 8. 交互与键盘

- 所有功能都有纯键盘路径；快捷键只是加速，不是唯一入口。
- Tab 顺序：新增输入框 → 添加按钮 → 过滤标签（全部/待办/已完成）→ 任务行（状态圈 → 标题/重命名 → 删除）→ 页脚。DOM 顺序即视觉顺序。
- Enter / Space 切换状态圈；F2 或重命名按钮进入编辑；Enter 保存、Esc 取消。
- Esc 只在最上层可关闭层生效：先关对话框，再退出行内编辑，不一次性退出整个流程。
- 首版不实现单键快捷键（如 `n`、`?`），也就没有"键盘快捷键可关闭/可重映射"的负担；若将来引入，必须是可关闭或作用域化的（WCAG 2.1.4）。
- 不做 `Cmd/Ctrl+K` 命令面板：当前功能量不足以支撑它。
- 输入法组合期间不触发任何快捷键；快捷键处理要判断 `event.isComposing`。
- 焦点环不得被 `overflow: hidden` 裁切；必要时给容器留 2px 内边距。

---

## 9. 文案

- 语言：简体中文，全角标点；中英文之间留半角空格（"Electron 45"）。
- 句子式大小写；不使用全大写标签，不使用感叹号，不使用表情符号。
- 动作名必须具体且全应用一致：添加、保存、取消、删除、重命名、重试、查看全部。同一个动作在按钮、确认框、错误提示里用同一个词。
- 空状态动作跟随原因：筛选无结果给"查看全部"，首次使用给"添加第一项任务"。
- 错误说明事实与下一步："任务保存失败，内容已保留，请重试。"而不是"出错了"。
- 破坏性确认必须点名对象和后果，不写"确定要执行此操作吗？"。
- 按钮文字不使用"确定/提交"这类泛化词。

---

## 10. 无障碍

| 项 | 要求 |
|---|---|
| 正文对比度 | ≥4.5:1（`fg`、`fg-secondary`、`fg-muted` 在 canvas / surface / hover 叠加后均须达标） |
| 控件边界 | 输入框、状态圈、按钮边框 ≥3:1（`line-control` 在 `control` 上 4.0:1） |
| 焦点 | 2px `focus` 实线 + 2px 偏移，可见、不被裁剪、跟随控件圆角 |
| 目标尺寸 | 最小 24 × 24px（图标按钮 28px、状态圈 24px）；触摸场景 44px |
| 语义 | 状态圈用 `role="checkbox"` + `aria-checked`；对话框用 Reka 的语义；图标按钮有 `aria-label` |
| 键盘 | 主流程（新增、完成、重命名、删除、筛选）全部可完成；背景 inert；关闭后焦点回到触发元素 |
| 缩放 | 200% 字体缩放不丢内容；内容列在 320 CSS px 等效宽度下可重排 |
| 动效 | 尊重 `prefers-reduced-motion`；动画不阻塞输入 |
| 高对比 | 系统强制色模式下不覆写系统颜色、不隐藏焦点与选中标记 |
| 数字 | 计数用 `tabular-nums`；不使用 `zero` 特性改写正文数字 |

---

## 11. 实现约定

- **单一 token 源**：所有颜色/字号/圆角/动效定义在 `src/renderer/src/style.css` 的 `@theme`（§4.7）。组件里只出现语义 utility。
- **位置与尺寸**：行高 36px（`h-9`）、控件 32px（`h-8`）、紧凑 28px（`h-7`）、图标按钮 28px（`size-7`）、页头/工具栏 44px（`h-11`）、页脚 32px（`h-8`）。同一角色不得出现第二个高度。
- **Tailwind 用法**：`transition-colors duration-100`（不是 `transition-all`）；hover 用 `hover:bg-state-hover`；焦点用全局 `:focus-visible`，不要 `outline-none` 后不加替代。
- **组件库**：对话框等交互组件用 Reka UI，不重写焦点陷阱与 inert；不引入第二套 UI 库。
- **图标**：`lucide-vue-next`，`size="16"`，`stroke-width="1.5"`；空状态用 20px。不混用图标族，不用 emoji 代替图标。
- **Electron 窗口**：`BrowserWindow.backgroundColor` 改为 `#09090a`，并在 `app.whenReady()` 里设置 `nativeTheme.themeSource = 'dark'`，避免启动白闪与原生控件配色不一致。
- **界面语言**：界面文案中文，HTML `lang="zh-CN"` 保持不变；代码注释仍按 AGENTS.md 用英文。
- **依赖边界**：不新增动效库、主题切换库或 CSS-in-JS；不把 `.agents/skills/` 下的文件引入构建。
- **无卡片**：新增组件时先判断是不是"独立对象"。清单行不是卡片，筛选器不是卡片，空状态也不是卡片。

---

## 12. 验收清单

交付前逐条确认，判断依据是真实窗口截图，不是代码阅读。

**视觉与系统**

- [ ] 窗口底色 `#09090a`，启动无白闪；原生滚动条与深色主题一致。
- [ ] 组件中没有 `zinc/neutral/slate`、没有裸 `#hex`、没有任意值颜色。
- [ ] 字号只出现 11/12/14/15/20 五档，字重只有 400/500/600。
- [ ] 行高 36、控件 32、紧凑 28、图标 16/20，全应用无第二种取值。
- [ ] 圆角按角色：行 6、控件 8、对话框 12、kbd 4。
- [ ] 普通平面无阴影；只有对话框有 `shadow-dialog`。
- [ ] 中文、英文、长标题、空列表、数字计数下对齐不错位。
- [ ] 缩略图看不清楚时，第一眼落在任务列表而不是页头装饰。

**交互与状态**

- [ ] 每个可交互元素都覆盖默认 / hover / 按下 / 焦点 / 禁用 / 进行中 / 错误中适用的状态。
- [ ] 完成态是"填充圆 + 对勾 + 标题变浅"，不依赖绿色或删除线。
- [ ] 过滤选中是"文字变亮 + 500 + 下划线"，不只是颜色变化。
- [ ] hover 不位移、不缩放、不改变阴影；按下反馈比 hover 快。
- [ ] 回车新增后焦点留在输入框，可连续录入。
- [ ] 保存/删除失败保留输入，错误原地可见且可恢复。
- [ ] Esc 逐层关闭；对话框关闭后焦点回到触发按钮。
- [ ] 行内动作在 hover 与键盘聚焦时都可见，不存在只能鼠标发现的操作。

**无障碍**

- [ ] `fg` / `fg-secondary` / `fg-muted` 在 canvas、surface、hover 叠加底色上实测 ≥4.5:1。
- [ ] 输入框与状态圈边界实测 ≥3:1。
- [ ] 焦点环 2px 可见、不被容器裁切。
- [ ] 任意点击目标 ≥24 × 24px，且不重叠。
- [ ] 只用键盘走完新增 → 完成 → 重命名 → 删除 → 切换筛选。
- [ ] 200% 缩放与最小窗口 720 × 520 下无内容溢出或按钮被遮挡。
- [ ] 开启减少动效后无缩放/位移动画，功能不受影响。
- [ ] 输入法组合输入时不误触发快捷键。

**文案**

- [ ] 动作名统一（添加/保存/取消/删除/重命名/重试）。
- [ ] 空状态区分首次使用与筛选无结果。
- [ ] 删除确认写明对象与不可撤销的后果。
- [ ] 错误文案说明原因与下一步，而非"出错了"。

---

## 13. 明确不做

以下是"看起来像 Linear"但本项目不需要的东西，出现即视为超出范围：

- 侧边栏、多视图（看板/时间线/文档）、检查器。
- `Cmd/Ctrl+K` 命令面板、单键快捷键体系。
- Toast 通知、全局横幅、骨架屏。
- 主题切换与浅色主题（§4.8 只是预留）。
- 卡片网格、每行独立边框、行间分隔线。
- 渐变按钮、发光、玻璃模糊、鼠标跟随光斑。
- 大圆角（16px 以上用于面板）、胶囊按钮、彩色图标底块。
- 乐观更新（首版统一等待本地 IPC 返回）。
- 引入动效库或第二套组件库。

---

## 14. 常见错误对照

| 错误写法 | 问题 | 改成 |
|---|---|---|
| `text-zinc-500`、`bg-zinc-50` | 绕过 token，深色主题失效 | `text-fg-muted`、`bg-canvas` |
| 行高 44px 或 48px | 与 36px 基线混用，密度漂移 | 统一 `h-9` |
| `hover:scale-[1.02]` | 行是阅读面，位移像导航 | 只变 `bg-state-hover` |
| `transition-all` | 布局、颜色、尺寸一起动 | `transition-colors duration-100` |
| 输入框只给 6% 白边 | 控件边界不可识别（<3:1） | `border-line-control` |
| 完成态只用绿色 | 色相单独承载状态 | 填充圆 + 对勾 + 标题降级 |
| 对话框里放三个以上按钮 | 一个对话框只做一件事 | 取消 + 删除两个 |
| 错误一律 toast | 错误离开上下文就丢失 | 原地 `danger` 文案 |
| `outline-none` | 键盘用户失去焦点位置 | 保留 2px 焦点环 |
| 12px 浅灰当"精致" | 对比度不足、正文不可读 | `fg-muted` 且 ≥4.5:1 |

---

## 15. 参考与出处

- 参考 skill（本项目内原样副本）：[`.agents/skills/linear-style-design/SKILL.md`](../.agents/skills/linear-style-design/SKILL.md)，含 `references/color.md`、`typography.md`、`layout.md`、`components.md`、`motion-a11y.md`、`details.md`、`implementation.md`、`review-checklist.md`、`principles-and-evidence.md` 与 `assets/linear-tokens.css`。
- 上游仓库：<https://github.com/aihaipeng/Linear-Style-Design>（MIT），拉取于 2026-12-30，commit `9b399de77f71db0ccb47d73d2d1488ad100cc87d`；副本未做修改，来源与许可见 `.agents/skills/linear-style-design/SOURCE.md`。
- 对比度按 WCAG 2.2：正文 4.5:1（1.4.3）、非文本 3:1（1.4.11）、目标尺寸 24px（2.5.8）、重排（1.4.10）。
- 免责：本文是实现参考，不是 Linear 官方设计规范，也不代表 Linear 的产品决策。

### 变更记录

| 版本 | 日期 | 说明 |
|---|---|---|
| 1.0 | 2026-12-30 | 首版：token、布局、任务列表组件、状态契约、验收清单 |
