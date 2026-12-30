# Lamp UI 标准规范

本文是 Lamp 渲染层页面与组件的强制 UI 规范。新建页面、改造页面或新增共享组件前必须先阅读本文。

- 设计值的唯一来源：`src/renderer/src/style.css`
- 组件行为的唯一来源：`src/renderer/src/components/ui/**`
- 本文约束这些设计值的使用方式。若实现与本文冲突，以本文和现有 UI primitive 的正式实现为准，不允许在页面中自行创造例外。
- 本规范覆盖字号、行高、图标、圆角、阴影、间距、控件高度、页面布局、颜色语义、交互状态和无障碍要求。
- 若业务确实需要规范之外的新字号、圆角、阴影或控件规格，应先补充本规范及相应 token，再实现页面；禁止只在单个页面写任意值。

## 1. 核心原则

1. **任务优先**：内容、操作和信息层级优先，导航与工具栏不能持续抢夺视线。
2. **统一优先**：同一角色的标题、正文、标签、图标和控制高度，在所有页面保持一致。
3. **克制表达**：用字号、字重、颜色、留白和对齐建立层级，不靠夸张圆角、重阴影、渐变或大动画。
4. **语义颜色**：只使用 `style.css` 暴露的语义 token，禁止在页面中硬编码颜色。
5. **组件复用**：优先使用 `components/ui/**`；不要绕过已有 Button、Input、Select、Modal、Field、Alert、EmptyState 等组件重新拼一套。
6. **双语等价**：中文与英文必须使用同一信息层级；模板中不得直接写中文文案。
7. **状态完整**：默认、悬停、聚焦、按下、禁用、错误、空状态和加载状态都必须可辨认。

## 2. 字号与字重

### 2.1 强制字号档位

页面和组件只能使用以下字号。不要引入 `text-xs`、`text-sm` 或其他未列出的字号档位来代替这里的明确规格。

| 层级 | 字号 | 推荐行高 | 字重 | 使用场景 |
|---|---:|---:|---:|---|
| 页面/弹窗标题 | `22px` | `28px` / `leading-tight` | 500–600 | 页面主标题、Modal 标题 |
| 区块标题 | `16px` | `24px` | 500–600 | 页面内主要分区标题；普通列表优先用 14px |
| 标准 UI | `14px` | `20px` | 400–500 | 导航、正文、列表标题、按钮、输入框、菜单项、任务说明、笔记正文 |
| 次级信息 | `13px` | `18–20px` | 400–500 | 字段标签、说明文字、空状态描述、设置值、提示信息、Tooltip |
| 紧凑元数据 | `12.5px` | `18px` | 400–500 | 紧凑日期标签、数量、次要状态、快捷键说明 |
| 辅助说明 | `12px` | `18px` | 400–500 | 快捷键页脚、极短辅助文案、份量很小的次级提示 |
| 微型信息 | `11px` | `16px` | 500 | Kbd、品牌副标题、全大写分组标签；不得承载关键信息 |

### 2.2 对应 Tailwind 写法

```text
text-[22px] leading-tight
text-[16px]
text-[14px]
text-[13px]
text-[12.5px]
text-[12px]
text-[11px]
```

### 2.3 字重与文本样式

- 常规正文使用 `font-normal`（400）。
- 强调但仍属于 UI 文本时使用 `font-medium`（500）。
- 标题和需要明确的重点使用 `font-semibold`（600）。
- 不使用 700、800 作为常规 UI 强调；Markdown 语义加粗可保持 600。
- 中文正文保持正常字距，禁止对中文使用负字距。
- 全大写英文标签可增加字距，例如 `tracking-[0.12em]`；普通正文不额外加 tracking。
- 长文正文行高不得低于 `20px`；Markdown、笔记正文和任务描述使用 `14px / 24px`。
- 不得通过缩小正文来给页面“腾位置”。应先调整布局、截断策略或容器宽度。

## 3. 图标

Lamp 统一使用 Lucide 图标，不允许混用其他图标库或使用 emoji 代替操作图标。

| 角色 | 尺寸 | Tailwind | 线条 | 使用场景 |
|---|---:|---|---:|---|
| 标准操作图标 | `16px` | `size-4` | `1.8` | 导航、按钮、菜单、行操作、表单、状态 |
| 强调/容器图标 | `18px` | `size-[18px]` | `1.8` | Settings 前置图标、Alert、EmptyState 插槽 |
| 特例图标 | `20px+` | 需评审 | 按场景 | 仅限插画、品牌或大空状态，不得用于普通操作 |

规则：

- 同一角色的图标尺寸必须一致。侧边栏、列表、菜单和按钮中的普通图标统一为 16px。
- 图标默认增加 `shrink-0`，避免文字挤压导致变形。
- 图标与文字的水平间距使用 `gap-2`（8px）、`gap-2.5`（10px）或 `gap-3`（12px），同类组件保持一致。
- Icon-only 按钮必须有 `aria-label` 和 Tooltip。
- 图标不能替代清晰的主操作文字；危险操作、主按钮和关键导航优先保留文字。
- 纯装饰图标使用 `aria-hidden="true"` 或空 `alt`；有语义的图标必须提供可访问名称。

## 4. 圆角

圆角必须按组件语义选择，不可为了“更柔和”全局放大。

| 圆角 | Tailwind | 像素 | 使用场景 |
|---|---|---:|---|
| 小圆角 | `rounded-sm` | 4px | Kbd、极小标签 |
| 行/菜单项圆角 | `rounded-md` | 6px | 菜单项、列表操作、日历单元格、紧凑行控件 |
| 控件圆角 | `rounded-lg` | 8px | Button、导航项、菜单容器、图标底块 |
| 输入/浮层圆角 | `rounded-xl` | 12px | Input、Select、Textarea、Toast、选择列表项 |
| 卡片圆角 | `rounded-card` | 12px | Card、Modal、Alert、EmptyState、设置分组 |
| 胶囊圆角 | `rounded-full` | 9999px | 仅限 Switch、Radio、头像、圆形状态容器 |

禁止：

- 禁止在普通 Card、Modal、Input 上使用 `rounded-2xl`、`rounded-3xl` 或更大的任意圆角。
- 禁止同一层级的 Button、Input、Card 使用互不关联的圆角值。
- 禁止为了视觉新鲜感单独修改某一页的圆角。

## 5. 阴影与边框

阴影只用于表达层级，不用于装饰。页面不得自行编写任意 `box-shadow`。

| Token | 使用场景 | 规则 |
|---|---|---|
| `shadow-soft` | Card、Alert、设置分组、选中分段项 | 普通内容面层的默认弱阴影 |
| `shadow-overlay` | Modal、Popover、Dropdown、Toast、详情面板、悬停/拖拽中的 Note | 浮层和脱离文档流的表面 |
| `shadow-field` | Input、Select、Textarea、可编辑字段表面 | 默认字段边界 |
| `shadow-field-hover` | 字段悬停 | 只替换 field 阴影，不叠加其他阴影 |
| `shadow-field-focus` | 字段聚焦 | 使用 accent 边界；不得再额外添加 outline 阴影 |
| `shadow-field-invalid` | 字段错误态 | 使用 danger 边界；不得另写任意阴影 |

规则：

- 普通导航、列表行和页面容器不使用阴影；用间距、背景和边框建立层级。
- 浮层必须同时具备正确 surface、边框/阴影和遮罩，不能只靠背景色区分。
- 禁止彩色阴影、发光阴影和大面积模糊阴影。
- 不使用 `shadow-sm`、`shadow-md`、`shadow-lg` 等 Tailwind 默认阴影作为正式组件样式；`Switch` thumb 的内部小阴影属于现有控件实现特例。
- 边框优先使用 `border-line`、`border-line-strong`、`border-accent` 等语义 token。

## 6. 颜色与主题

颜色只允许通过 `style.css` 中的语义 token 使用：

- 页面背景：`bg-canvas`
- 主内容表面：`bg-surface`
- 次级表面：`bg-surface-2`、`bg-surface-3`
- 主文字：`text-ink`
- 次文字：`text-ink-soft`
- 弱化信息：`text-muted`
- 分割线：`border-line`、`border-line-strong`；需要弱化时使用 `border-line-subtle`（如日历网格、卡片内部分隔）
- 交互填充：`bg-fill`、`bg-fill-hover`
- 品牌强调：`accent` 系列
- 状态色：`success`、`warning`、`danger` 及其 soft/foreground 组合
- 统计热力图：`bg-heat-0` 至 `bg-heat-4` 五档热度色阶，仅用于统计页的年度活跃热力图，不得作为普通背景或状态色使用

禁止：

- 禁止在 Vue 文件或页面样式中写 `#hex`、`rgb()`、`hsl()` 或临时透明度颜色。
- 禁止将状态色当作品牌色或普通装饰色。
- 禁止绕过 `.dark` 和 `.eyecare` 主题机制。
- 禁止只适配浅色主题；使用语义 token 后必须同时检查 dark 与 eyecare。

## 7. 间距、高度与布局

### 7.1 间距

使用 4px 基础节奏：`4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48`。

- 图标与文字：8–12px。
- 表单字段之间：12–24px。
- 页面主要区块之间：16–24px。
- 页面外边距：24px；大屏内容页优先 32px。
- 2px 仅用于紧凑控件内部微调，不用于常规布局节奏。

### 7.2 控件与行高

| 元素 | 标准高度 | Tailwind | 说明 |
|---|---:|---|---|
| 侧边栏导航行 | 40px | `h-10` | 14px 文本 + 16px 图标 |
| 普通任务行 | 40px | `h-10` | 同角色列表行保持一致 |
| 分段控制紧凑项 | 28px | `h-7` | 仅用于短选项 |
| 分段控制标准项 | 32px | `h-8` | 页面筛选等 |
| 小按钮 | 32px | `h-8` | 紧凑工具栏、行内操作 |
| 默认按钮 | 36px | `h-9` | 标准操作 |
| 大按钮 | 44px | `h-11` | 少数主要流程 |
| Icon-only 按钮 | 36px | `size-9` | 常规操作 |
| 紧凑 Icon-only 按钮 | 28px | `size-7` | 仅限悬停操作、关闭、行内控制 |
| Input / Select | 36px | `h-9` | 与默认按钮同高 |
| Settings 行 | 不小于 54px | `min-h-[54px]` | 舒适阅读与点击 |

同一行内的输入框、Select 和按钮必须使用同一高度。不要把 32px 输入框和 36px 按钮并排。

### 7.3 应用壳层

- 侧边栏宽度固定为 `232px`（`w-58`），保持拖拽区域可用。
- 一级导航选中态使用 `bg-accent-soft`；项目二级导航选中态使用更浅的 `bg-accent-faint`，不得与父级同色。
- 主内容区域必须占满剩余宽度，不允许页面自身制造横向滚动。
- 任务页最大内容宽度：`1100px`。
- 灵感页最大内容宽度：`1440px`。
- 日历页最大内容宽度：`1440px`；宽屏下月历与选中日期任务面板为双栏（面板宽 `300px`），窄屏下任务面板排列在月历下方。
- 设置页最大内容宽度：`720px`。
- 统计页最大内容宽度：`1100px`。
- 任务详情弹窗使用 `Modal` 的 `full` 尺寸。可编辑标题、删除和关闭位于同一行。正文与属性栏相隔 24px，属性栏宽 256px，空间不足时改为上下排列。
- 页面使用纵向滚动，仅内容区滚动；应用外壳保持 `overflow-hidden`。

### 7.4 页面标题与头部

- 页面标题前必须有短、粗的 accent 竖条：`bg-accent`，推荐 `h-5 w-1 rounded-full`。
- 标题与竖条使用 `gap-2.5` 或 `gap-3` 对齐。
- 页面标题使用 22px / 28px / 600。
- 页面标题上方禁止添加 eyebrow、kicker、全大写分组名或其他重复定位文案。
- 页面头部行使用 `min-h-9`（36px）；无论右侧是否有同排操作，标题都必须保持相同的纵向位置。
- 页面工具栏中的同组操作靠右排列；主操作使用 `Button variant="primary"`。
- 标题、描述和工具栏之间使用 12–20px 间距。

## 8. 组件规范

### Button

- 只能使用 `components/ui/Button.vue`。
- 文字统一 14px、500。
- `sm`: 32px；`md`: 36px；`lg`: 44px；`icon`: 36px。
- 按钮圆角：8px。
- 默认图标间距：8px。
- 同一操作组中只能有一个 primary。
- 危险操作使用 `danger` 或 `danger-soft`，不能自行拼红色。

### Input / Select / Textarea

- 使用现有 Input、Select、Textarea 与 Field 组合。
- 字号 14px；圆角 12px；字段高度 36px（Textarea 按内容扩展）。
- 使用 `shadow-field`、`shadow-field-hover`、`shadow-field-focus`。
- Field label 使用 13px / 500；hint 使用 12.5px。
- 错误优先通过现有 `invalid` 或 Alert 表达，不能只靠颜色变化。
- 任务详情标题使用 `variant="plain"`：无背景、无边框、无字段阴影，使用 22px / 600，可点击区域不小于 40px，并以 accent outline 表示焦点。
- 任务详情描述使用标准字段外观，显示态与编辑态均使用 14px / 24px、320px 最小高度、16px 水平内边距和 12px 垂直内边距。Markdown 段落和列表保持 24px 行高，空源码行按每行 `1lh` 保留，段落不再叠加默认外边距。一级和二级 Markdown 标题使用 16px / 24px。
- 任务详情右侧属性栏使用 `Select variant="plain"`，状态、优先级和日期均为 32px / 13px 属性行，图标与展开箭头对齐。日期属性行使用 `Calendar` 图标；设置了循环时文案显示“循环规则 · 日期”。

### 菜单、Dropdown、Popover

- 容器圆角 8px，条目圆角 6px，使用 `shadow-overlay`。
- 条目文字 14px，图标 16px，垂直内边距 6px 左右。
- Hover/highlight 只改变背景和文字色，不位移、不缩放。
- 菜单首项需与触发元素保持视觉对齐。

### Modal / Dialog

- 使用现有 Modal 或 Reka UI Dialog primitive。
- 容器 12px 圆角、`shadow-overlay`。
- 标题 22px，描述 13px，正文 14px。
- 默认内边距 20–24px，区块间距 16–24px。
- 危险确认按钮固定在 footer 右侧，文案必须明确动作。
- 当正文自身提供主标题时，可设置 `title-visible="false"` 隐藏视觉标题，但仍须传入标题以保留 Dialog 的无障碍名称。
- 确认弹窗需要覆盖另一个已打开的 Dialog 时使用 `stacked`，其遮罩和内容必须分别高于底层 Dialog。

### Card / 设置分组

- 普通 Card 使用 `rounded-card`、`border border-line`、`bg-surface`、`shadow-soft`。
- 设置分组行最小高度 54px，行标题 14px，右侧值 13px。
- 同组行通过分隔线或间距组织，不用外阴影堆叠。
- 空状态使用现有 EmptyState，图标容器 40px、图标 18px、标题 14px、描述 13px。

### 统计卡片与热力图

- 统计卡片（指标卡、分布卡、热力图卡）统一使用 `rounded-card`、`border border-line`、`bg-surface`、`shadow-soft`。
- 指标卡数值使用 22px / 28px / 600 的标题档位并启用 `tabular-nums`；标签 13px，辅助说明 12.5px。
- 分布行由标签（13px）、数量（13px / 500）和占比（12.5px）组成，进度条高 6px、圆角 4px，轨道使用 `bg-surface-2`。
- 热力图横向撑满卡片可用宽度，单元格为正方形（最小 10px，空间不足时横向滚动），间距 `3px`、圆角 `2px`，按 `bg-heat-0` 至 `bg-heat-4` 分档；月份标签 12px，星期标签 11px。
- 热力图按周一至周日排列，跨年补齐的空白格与今天的高亮描边不得使用硬编码颜色。

### 列表与任务行

- 标准行高 40px；标题 14px；辅助元数据 12.5–13px。
- Hover 只改变背景色；不能让行上浮或缩放。
- 行内操作图标 16px；紧凑图标按钮 28px。
- 必须提供键盘可达的等价操作，不能只依赖 hover 显示的按钮。

### 日历与日期任务条

- 月历容器使用 `rounded-card`、`border border-line`、`bg-surface`、`shadow-soft`；月份翻页、今天按钮和状态筛选位于卡片顶部工具条（`px-4 py-3`，底部分隔线），页面头部只保留标题。卡片内部的分隔线（工具条、星期栏、单元格）统一使用 `border-line-subtle`，外边框保持 `border-line`。
- 星期栏高 36px，使用卡片表面色，文字 12.5px；月历单元格最小高度 `96px`，内边距 6px，随任务条数量向下撑开，单元格之间用 `border-line-subtle` 分隔且不使用独立阴影；非本月单元格使用 `bg-canvas` 与弱化日期文字。
- 日期按钮为 24px 圆形，文字 13px；今天使用 `bg-accent text-accent-ink` 的日期圆底，选中日期（非今天）使用 `bg-accent-soft text-accent-soft-foreground`。选中单元格使用 `bg-accent-faint` 与 `ring-1 ring-inset ring-accent`，不额外添加发光或阴影。
- 单元格内任务条高 24px、水平内边距 8px、文字 12.5px / 18px、`rounded-md`，前置 6px 状态圆点：待办使用 `bg-surface-2 text-ink-soft`，进行中使用 `bg-warning-soft text-warning-soft-foreground`，已完成使用 `bg-success-soft text-success-soft-foreground`，已取消使用 `bg-surface-2 text-muted`；已完成和已取消任务使用删除线与弱化文字。每格最多显示 3 条，超出的条目折叠为 24px 的“还有 N 项”按钮。
- 选中日期任务面板使用普通 Card 外观；面板头部使用 `bg-accent-faint` 和底部分隔线，日期数字使用 22px / 600，星期与年月使用 13px，今天使用 `bg-accent text-accent-ink` 胶囊。面板内任务行最小高度 40px、标题 14px，行内状态按钮 28px，图标 16px。

### 笔记卡片

- 正文 14px / 24px。
- Card 使用 `rounded-card`、`border-line`、`shadow-soft`；悬停/拖拽时可提升为 `shadow-overlay`。
- 顶部操作按钮 28px、图标 16px。
- 文本溢出由卡片内部滚动或截断处理，不能撑破 masonry 列。

### Alert / Toast / Tooltip

- Alert 标题 14px，正文 13px，图标 18px；inline 变体标题可为 13px。
- Toast 标题 14px，描述 13px，图标 16px，圆角 12px，使用 `shadow-overlay`。
- Tooltip 文字 13px，圆角 6px，使用 `shadow-overlay`。
- Tooltip 只补充说明，不能成为查看完整关键信息的唯一方式。

### Kbd 与快捷键提示

- Kbd 使用 11px、20px 高度、4px 圆角。
- 快捷键提示属于辅助信息，可为 12px，但快捷键本身不能是唯一操作方式。
- 所有快捷键必须有鼠标/键盘可达的可见替代入口。

### Switch、Radio、Segmented Control

- Switch、Radio 可使用 `rounded-full`。
- Segmented Control 容器 8px 圆角，选项 6px 圆角。
- 分段项文字 13–14px，图标 16px；选中态使用 `bg-segment` 和 `shadow-soft`。
- 切换必须有清晰选中态、焦点态和禁用态。

## 9. 状态与动效

- 默认过渡使用 `transition-colors`；高频操作建议 `duration-150`。
- Hover 只改变颜色、背景或弱阴影，不移动整行。
- 按下反馈应快于 hover，且不得依赖长动画。
- Modal/浮层淡入可复用现有 `animate-fade-in`（240ms）。
- 不使用弹跳、旋转页面、持续脉动等干扰性动画。
- Loading 只允许使用现有 Loader 旋转或明确文字状态。
- 禁用元素使用 `disabled:opacity-50`，并移除 hover 反馈。
- 焦点态统一使用全局 `:focus-visible` accent outline；组件需要自定义阴影时仍必须保持清晰可见。

## 10. 文案与国际化

- 所有 UI 文案必须同时写入 `zh`、`en` locale bundle。
- Vue 模板中禁止硬编码中文；通过 `useI18n()` 的 `t()` 获取。
- 新页面必须有路由 `meta.titleKey`。
- 按钮使用动词开头，避免“确定/OK”这类缺少上下文的模糊文案。
- 中文和英文都不得用省略号隐藏主操作或关键错误信息。
- 日期、数量和文件大小通过现有格式化函数或 `Intl` 处理。

## 11. 可访问性

- 只显示图标的按钮必须有 `aria-label`，并配套 Tooltip。
- Dialog 必须有可访问标题和描述。
- 错误信息不能只用颜色表达。
- 可悬停、可拖拽的控件必须有键盘或按钮替代路径。
- Icon-only 按钮最小点击目标 28px；普通主要操作优先 36px。
- 不得移除全局焦点轮廓或让焦点在深色/护眼主题中不可见。
- 文本对比度必须满足 WCAG AA；最终颜色必须在实际主题中检查。

## 12. 实现约束

- 新页面优先组合现有 `components/ui/**`，不要复制一份改为局部样式。
- 新样式优先使用 Tailwind 语义类；确需 CSS 时写入共享样式并使用 token。
- 不要用任意值修补单个页面来解决布局问题；先检查容器宽度、间距和内容截断。
- 不要在页面里覆盖 Button、Input、Modal 的核心视觉规格。
- 不要新增第二套字号、图标、圆角或阴影尺度。
- 不要因为某一种语言更长就缩小字号；优先允许换行、增加宽度或调整布局。

## 13. 页面完成检查清单

提交页面前逐项确认：

- [ ] 标题前有 accent 竖条，没有 eyebrow/kicker。
- [ ] 所有字号只来自本规范档位。
- [ ] 主 UI 文本为 14px，辅助文本不低于合理的 11–13px 层级。
- [ ] 标准图标为 16px，容器图标为 18px，线条宽度 1.8。
- [ ] Button 为 8px 圆角，Input/Select/Textarea 为 12px 圆角，Card/Modal 为 12px 圆角。
- [ ] 普通表面只用 `shadow-soft`，浮层只用 `shadow-overlay`，字段只用 field 阴影。
- [ ] 页面颜色全部来自语义 token，没有十六进制或 rgb 颜色。
- [ ] 同行控件高度一致，标准控件为 36px。
- [ ] 空状态、加载、错误、禁用、悬停和焦点状态齐全。
- [ ] 中文和英文文案都已补齐并有 i18n key。
- [ ] `npm run typecheck` 与 `npm run lint` 通过。
