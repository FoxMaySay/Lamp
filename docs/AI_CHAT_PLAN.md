# AI 对话优化计划：断点续传、Skill 插入、上下文连接、上下文压缩

> 本文是 Lamp 现有 AI 对话链路（主进程 / preload / 渲染层 / SQLite）的体检结论与分阶段改造计划，借鉴 Claude Code、Codex CLI、OpenCode、Kimi Code 的会话处理机制。当前仅列计划，不改代码。

## 1. 现状体检

| 级别 | 问题 | 位置 | 实际影响 |
| --- | --- | --- | --- |
| P0 | 渲染层持有会话唯一副本：localStorage `lamp:script-chat:v1:<scriptId>`，250ms 防抖写入，写入时整体写整张图 | `useScriptAiChat.ts`、`script-ai-storage.ts` | 崩溃丢最新消息；配额不足时静默只保留 1 个会话；最多 60 条/会话 |
| P0 | 流式过程中不持久化部分内容，只在 run 结束时 `schedulePersist()` | `ai-chat.ts`、`useScriptAiChat.ts` | 刷新/崩溃后助手消息为空，`streaming` 被归一成 `aborted` |
| P0 | 主进程 `aiRuns` 仅内存 Map；事件只 `webContents.send` 推给当前页面，无 `seq`、无快照、无重连/回放接口 | `ipc.ts`、`ai-chat-transport.ts` | 重载后主进程可能仍在跑但结果全部丢弃；事件丢包不可恢复 |
| P0 | `AiPanel` 只在 `workbench-write` 渲染，`useScriptAiChat` 的 `onScopeDispose` 直接 `abortRun()` 并清空队列 | `ScreenplayLayout.vue`、`useScriptAiChat.ts` | 切到大纲/分镜/项目首页/返回列表即中止生成、丢队列 |
| P0 | 流式期间用户改稿：`baseRevision` 在开跑时固定，结束时 `createScriptAiEdit` 抛 `SCRIPT_AI_EDIT_STALE` | `ai-chat.ts`、`ai-edits.ts` | 整轮变 error，等到最后的改稿提案直接丢失 |
| P0 | 无压缩：`ai-input.ts` 硬限制 20 条 / 单条 8000 / 总计 40000 字符，超限直接抛 `AI_INPUT_TOO_LONG` | `ai-input.ts`、`ai-prompt.ts` | 长对话只能“新建对话继续”，上下文断档 |
| P1 | 上下文写死为单场：只含标题、地点、块文本、人物 id+name；忽略大纲、人物描述、道具、分镜、其他场次、剧本/作者资料；正文超 24000 字符静默丢掉中间块（保留首尾） | `ai-chat.ts`、`ai-prompt.ts` | AI 看不到剧本整体结构；中段被丢却不知道，replace 可能误伤 |
| P1 | 两套 skill 互不相通：`useScriptAiSkills`（localStorage、正文 240 字、最多 12 条、置顶 4）与 SQLite `skills` 写作技能库（最多 20000 字、目录、启用/停用、核心保护） | `useScriptAiSkills.ts`、`skills.ts`、`useSkillsLibrary.ts` | 技能库不能用于 AI 对话；skill 以“追加一条 system 消息”的方式传递；无参数、无展开、无模型自主调用 |
| P1 | 渲染层拼历史并上传 skill prompt 快照，主进程无条件信任 | `useScriptAiChat.ts`、`ai-input.ts` | 历史只取最近 20 条；skill prompt 来源不可靠；历史里没有以往提案/改稿结果，AI 不知道上一轮改过什么、是否被撤销 |
| P1 | 无 token/usage 统计，无模型窗口概念，`max_tokens=8192`、`temperature=0.8` 写死；上游错误响应体被直接丢弃 | `ai-client.ts` | 无法判断何时接近上限，也无法识别 `context_length_exceeded`；Anthropic/OpenAI 的 prompt cache 没有利用 |
| P1 | 无自动重试；429/5xx/网络错误直接失败；忽略 `Retry-After`；120s 空闲超时 | `ai-client.ts` | 偶发限流/抖动即打断整轮 |
| P2 | `startTurn` / `drainQueue` 里 `await bridge.flush()` 无 catch；队列仅内存；`retry` 会清空已有内容重跑 | `useScriptAiChat.ts` | flush 失败产生未捕获拒绝；重试浪费已生成部分 |
| P2 | `AiChatMessage` 只有 system/user/assistant 纯字符串，`runAiChatTurn` 是单次请求，无法做工具循环 | `ai-client.ts`、`ai-chat.ts` | 不支持模型主动调用 skill / 多步上下文工具 |

## 2. 借鉴对照与总体方向

| 能力 | 主流工具做法 | Lamp 落地策略 |
| --- | --- | --- |
| 断点续传 | Claude Code：磁盘会话转录 + `--resume/--continue`、`/rewind`；Codex：append-only rollout JSONL，用最新 `Compacted` 替换历史并重放后缀；OpenCode：SQLite 逐 part 落库，中止保留部分内容；Kimi Code：自动保存会话 + `/sessions`、`/fork`、`/undo` | 主进程成为会话唯一真源：SQLite 增量写消息与运行状态；渲染层只是投影；run 独立于页面存活；事件带 `seq`，支持 `attach` 快照 + 增量回放；中断后保留部分内容，支持“继续生成”与“重新生成” |
| Skill 插入 | Claude Code / Kimi Code：`SKILL.md` 渐进披露（描述进目录，正文按需加载），`/skill` 展开，压缩后重注入已调用 skill；Codex：custom prompts + `$ARGUMENTS`；OpenCode：commands 支持参数与文件引用 | 合并两套 skill 为 SQLite 单一来源；发送时主进程按 id 解析并在用户消息内展开 `$ARGUMENTS / $1… / {{selection}}`；系统提示只放稳定规则；新增 `invoke_skill` 工具 + 多步工具循环让模型按需加载；压缩后重注入 |
| 上下文连接 | Claude Code：CLAUDE.md 持久指令压缩后从磁盘重注入，技能正文重注入，`@` 文件引用；Codex：AGENTS.md；各工具都把“稳定前缀”与“本轮动态上下文”分开以命中缓存 | 新建 `AiContextBuilder` 分层拼装：稳定系统提示 + 剧本级记忆（资料/指令/大纲）+ 追加式历史 + 本轮动态上下文（场次/选区/人物/道具/分镜/其他场）/ `@` 引用；每轮记录上下文清单；历史补上提案结果；动态上下文贴近当前用户消息并保留缓存断点 |
| 上下文压缩 | Claude Code：接近上限自动压缩，`/compact [重点]`，保留最近内容并重注入技能/记忆；OpenCode：按 `input_limit - reserved` 触发，保留约 15k token 近况，先裁剪旧工具输出，摘要存为检查点消息、数据库不删原文，被上游拒绝后自动压缩重试；Codex：`Compacted` 检查点 + 后台压缩；Kimi Code：`/compact [指令]`、`/usage` | token 计量 + 模型窗口/usage 解析；80% 左右阈值（为输出和摘要请求预留空间）；先做零成本微裁剪，再调用模型生成结构化摘要检查点；保留最近 N 轮原文，DB 保留全文可回看；手动 `/compact [重点]`；识别上游上下文溢出错误后“压缩一次并重试”；长场次用摘要/索引替代静默截断 |

## 3. Phase 0 基础架构：主进程会话引擎

核心决策：会话、消息、运行、压缩检查点全部迁入主进程 SQLite，渲染层只发“本轮输入”，不再拼装模型历史。

### 3.1 数据层（`schema.ts` 升 `SCHEMA_VERSION = 5`，新增迁移，同步 `docs/DATABASE.md`）

| 表 | 关键字段 |
| --- | --- |
| `script_ai_conversations` | id, script_id(FK CASCADE), title, created_at, updated_at |
| `script_ai_messages` | id, conversation_id(FK CASCADE), role, content, status(`queued/streaming/interrupted/done/aborted/error`), reply_to_id, error_name, context_json, skills_json, usage_json, created_at, updated_at |
| `script_ai_runs` | id, conversation_id, assistant_message_id, status, seq, started_at, ended_at, error_name |
| `script_ai_compactions` | id, conversation_id, through_message_id, summary, instructions, tokens_before, tokens_after, created_at |
| `script_ai_edits` | 增加 `message_id`（可空），把提案与消息绑定，提案状态可反查 |
| `skills` | 增加 `handle`（唯一忽略大小写）、`ai_exposed`、`ai_pinned`、`arguments_hint`、`invocation`(`user/model/both`)、`scope` 等，与现有列并存 |
| `app_preferences` | 新增 `ai.scriptInstruction.<scriptId>` 存剧本级写作指令（类 CLAUDE.md/AGENTS.md） |

关键约束：现有 `store.ts` 每次 `update` 都会 `writeGraph` 全库 DELETE + 重插。若流式增量走 `store.update` 会灾难性变慢，且脚本变更会清掉会话数据。必须新增独立 `AiSessionStore`（复用同一 `DatabaseSync` 连接，用预编译语句直接 UPDATE/INSERT），并把 AI 会话表排除在 `writeGraph` 全量重写之外。

### 3.2 主进程编排（拆分 `src/main/services/ai-chat.ts`）

新建模块建议：`ai-session.ts`（会话/消息/运行状态）、`ai-runner.ts`（run 注册表、事件流、取消/重试/续写/压缩）、`ai-context.ts`（上下文构建）、`ai-budget.ts`（token 估算与窗口）、`ai-skills.ts`（skill 解析与展开）、`ai-compact.ts`（压缩）。

- `AiRunner`：`Map<runId, ActiveRun>`，持有 `AbortController`、`seq`、累计文本、持久化节流（300–500ms / 512 字符写入 + 状态变化/done/error/abort/`before-quit` 强制落盘）。
- 启动/退出恢复：应用启动时把所有 `streaming` 的 run 置为 `interrupted`，保留已写入内容；`before-quit` 时先中止并落盘再关闭 DB。
- 每个会话同一时刻最多一个 active run；队列消息持久化为 `status='queued'`，断点/重开可恢复。

### 3.3 IPC 协议（`ipc.ts` / `preload` / `shared/types/ai.ts`）

- `ai-sessions:list/get/create/rename/delete`：会话 CRUD，主进程返回完整消息与提案状态。
- `ai-chat:send`：`{conversationId?, scriptId, sceneId, text, skillRefs:[{id,args}], refs:[{kind,id}]}` → `{conversationId, userMessageId, assistantMessageId, runId}`。不再传 history 与 skill prompt 快照（旧通道可保留一版做兼容）。
- `ai-chat:attach`：`{runId? | conversationId?}` → `{snapshot:{content, status, seq, proposal, usage}, running}` + 回放 `seq > lastSeq` 的事件；页面重挂载、刷新、切换路由后靠它恢复。
- `ai-chat:stop / retry{mode:'regenerate'|'continue'} / compact{focus?} / queue / cancel-queued`。
- 事件统一带 `{runId, conversationId, messageId, seq, type: delta|proposal|status|usage|skill|done|error}`；渲染层丢弃乱序/重复 `seq`，发现缺口先拉快照。
- 风格延续 `domain:action` + `ApiResult<T>`；新增错误码进 `ApiErrorName`、`api-errors.ts` 与 zh/en 文案。

### 3.4 渲染层改造

- `useScriptAiChat` 改为投影：挂载时从主进程加载会话；`send` 只传本轮输入；不再在 `onScopeDispose` 中止 run（离开写作页后台继续，回来 `attach` 回放）。停止只来自用户显式操作。
- `script-ai-storage.ts` 做一次性迁移：读取 `lamp:script-chat:v1:*` 导入 SQLite，保留 localStorage 一版作为只读备份；后续只在 localStorage 存纯 UI 偏好（如上次选中的会话）。
- 现有 `script_ai_edits` 记录与提案 apply/revert/discard 流程保持不动，只增加消息关联。

Phase 0 完成即带来的收益：切页不再中断生成；刷新/重载可重连继续；进程崩溃保留已生成文本；会话数据不再受 localStorage 5MB 限制。

## 4. 功能 1：断点续传

### 4.1 目标行为矩阵

| 场景 | 现状 | 目标 |
| --- | --- | --- |
| 切到大纲/分镜/首页后返回 | 立即中止，丢内容 | 主进程继续生成；返回后按 `seq` 补齐，界面无缝 |
| 渲染进程刷新/重载 | 内容清空、状态 `aborted` | 若 run 仍存活：`attach` 接管并继续接收增量；若已结束：返回最终消息 |
| 应用被杀/崩溃后重启 | 只留空消息 | 保留最后一次落盘的部分内容，状态 `interrupted`，显示“已中断，已保留 N 字”，提供“继续生成 / 重新生成” |
| 点击停止 | 保留内存内容；`retry` 清空重来 | 落盘状态 `aborted`；`retry` 区分“重新生成”（清空重跑）与“继续生成”（保留已有文本，以续写指令续接，不重复用户消息） |
| 429 / 5xx / 网络错误 / 超时 | 直接报错 | 尚未产出任何文本前：自动指数退避重试（尊重 `Retry-After`，默认最多 2–3 次，可配置），不新增用户消息；已产出文本后出错：转为可续写状态，不丢弃已生成内容 |
| 首包之前的空闲超时（120s） | 整轮失败 | 自动重试一次；流式中途超时保留部分内容 |
| 流式期间用户改稿 | `STALE` 异常导致整轮 error、提案丢失 | 提案不丢：若仅选区外有改动可尝试重定位；否则落库为 `stale` 可见提案，提示“本场已改动，可重新生成/查看结果”，助手文本保留 |
| 流式中断时工具调用只收到半个 JSON | 无处理 | 不完整的提案参数丢弃，只保留文本并在下一次续写/重试时重新提交完整工具调用；不尝试解析半个 JSON |

### 4.2 实现要点

1. 增量落盘：`ActiveRun` 累积 delta，节流写 `script_ai_messages.content`；`proposal` 生成后立即落库并写 `message_id`；`done/error/aborted/interrupted` 写终态。所有写入走 `AiSessionStore` 预编译语句，不经 `writeGraph`。
2. 事件非丢失协议：`seq` 单调递增；`delta` 事件在落盘前可仅在内存，但渲染层以快照 + `seq` 对齐；重连时主进程返回最终快照并补发 `seq` 之后的缓冲（用内存缓冲 + DB 内容兜底）。
3. 续写（continue）语义：
   - 仅允许对最后一条、状态为 `aborted/interrupted/error`（且无未完成提案）的助手消息执行；记录 `continuedFrom` 元数据。
   - 请求构造：历史含已有部分助手文本 + 一条续写用户指令（“从上面的最后一个字继续写，不要重复，不要重新开头；需要改稿时再调用 propose_script_blocks”）；拼接新文本时去除可能的重复前缀。
   - 若上一轮在提案工具调用中途断掉，续写等同重新调用工具，已有文本保留不重生成。
4. 自动重试：从 `ai-client.ts` 抽取可重试判断（网络错误、`AI_TIMEOUT`、429、500/502/503/504），读取 `Retry-After` 头或响应体中的重试时间；只在 `assistant.content === ''` 且未发出工具 proposal 时自动重试，避免重复内容；重试次数与尝试记录写入消息 `usage/error` 元数据供 UI 展示。
5. 提案与修订冲突：`createScriptAiEdit` 不再因 `baseRevision` 变化直接抛错；改为返回 `stale` 状态记录（保留 blocks、targetBlockIds），通过事件带 `stale` 发给渲染层。UI 对 stale 提案提供“查看差异 / 重新生成”。
6. 队列持久化：`send` 在流式中把消息以 `queued` 状态写入 DB；run 结束后自动取下一条；重启后仍可继续（可选自动开跑或标记待发由用户确认，默认保留在队列）。
7. 不自动重试的范围：配置错误、输入非法、用户主动停止。

### 4.3 验收标准

- 流式中按 `Cmd/Ctrl+R` 重载：消息从断点继续变为 `done`，无重复、无缺字。
- 流式中切到分镜页 5 秒再回来：完整结果已在。
- 流式中强杀应用并重启：部分文本保留，标记 `interrupted`；“继续生成”产出连贯续写而非重头写。
- 模拟 429（带 `Retry-After: 2`）：自动重试并在成功前不出现错误气泡、不产生重复用户消息。
- 流式期间在编辑器修改同一场次非选区内容：提案仍可见；改选区块后提案标记 `stale` 而非整轮报错。

## 5. 功能 2：Skill 技能插入

### 5.1 目标

- 一个技能来源：SQLite `skills` 表统一承载写作技能库与 AI 对话技能；`useScriptAiSkills` 不再自持 localStorage 数据集。
- 插入即展开：用户输入 `/` 选中的是模板调用；发送时主进程按 `skillRefs` 从 DB 取正文并展开到当前用户消息中，而不是再追加一条 system 消息。
- 渐进披露 + 模型自主调用：未置顶不等于不可用。系统提示只放技能目录（句柄 + 名称 + 描述）；用户显式挂载的始终注入正文；其余技能由模型通过 `invoke_skill` 工具按需加载。
- 可传参数、可预览、可迁移。

### 5.2 设计

1. 数据与迁移（schema v5）
   - `skills` 扩展：`handle`（唯一，忽略大小写）、`ai_exposed`、`ai_pinned`、`arguments_hint`、`invocation`（`user`/`model`/`both`）。
   - 现有 AI skills（默认 4 条 + 用户自建）迁移进 `skills` 表，`source='created'`/默认种子标记；`lamp:ai-skills:v1` 迁移后只读备份。
   - 现有 `SkillsPage` 与 `useSkillsLibrary` 继续管理工作技能库；`AiSkillsDialog` 改为管理 AI 相关字段（句柄、置顶、参数提示、触发方式、是否暴露给模型）。可保留“置顶 4 个快捷位”，但不再限制总数 12（以技能库上限为准）。
2. 模板展开语法（借鉴 Codex custom prompts / Claude Code commands）
   - 支持 `$ARGUMENTS`（全部参数）、`$1…$9`（按空白切分的位置参数）、`{{selection}}`（当前选区块文本，超长截断）、`{{scene_title}}`、`{{scene_location}}`。
   - 未知变量按字面保留；展开结果上限（如 8000 字符）超限报明确错误；无参数时若模板无参数占位则按原文注入。
   - 消息记录保留三份信息：`skillRef {id, handle, label}` + 原始参数 + 展开后正文；UI 气泡显示 `/改写 · 更克制` 的 chip，可展开查看实际注入内容。
   - 历史回放时给模型发送展开后的用户消息原文；不再使用尾巴式 `renderSkills` system 消息，并删除 `ai-input.ts` 里“接受渲染层 skill prompt 快照”的旧逻辑（改为只收 id + args，由主进程查库）。
3. 模型自主调用（需扩展 provider 层与工具循环）
   - 系统提示增加技能目录（`handle — label：description`），仅在存在 `ai_exposed` 技能时加入；目录有字符/token 预算上限。
   - 新增工具 `invoke_skill({handle})`：主进程校验技能存在、已启用/暴露、本 turn 未调用过、token 预算未超，将技能正文作为 `tool` 结果返回；单技能正文截断上限、总注入预算（建议单技能 ≤5000 token、总 ≤25000 token，参考 Claude Code 压缩后重注入策略）。重复调用/越权/超限返回明确工具错误文本。
   - `ai-chat.ts` 从单次请求改为多步工具循环（最多 4 步）：
     - `AiChatMessage` 扩展支持 assistant 的 `toolCalls` 与 `tool` 结果（OpenAI `tool_calls` / Anthropic `tool_use` + `tool_result` 适配）。
     - `invoke_skill` 完成后继续请求模型；`propose_script_blocks` 完成后结束本轮（与现逻辑一致）；达到步数上限仍有工具调用则强制收尾并提示。
   - UI 增加“已调用技能”小标签（流式事件 `skill`），让作者知道模型读了哪条技能。
   - 若底层模型/自定义兼容 endpoint 不支持工具：优雅降级为仅用户显式 `skillRefs` 展开，不阻断对话。
4. 与压缩、续写的关系
   - 压缩后保留已调用技能正文（受每技能/总预算限制，按调用时间淘汰最旧，参考 Claude Code）；`continue` 时沿用本轮 `skillRefs`。
   - 用户显式挂载始终优先于模型调用；同一轮内同一技能不重复注入。

### 5.3 验收标准

- `/改写 更克制一些`：用户消息展开为含参数与 `{{selection}}` 的完整指令，模型实际收到；UI 显示 chip。
- 关闭某技能的“AI 暴露”后目录与 `invoke_skill` 均不可用；仅模型调用型技能不出现在 `/` 菜单但能被模型加载。
- 新建/编辑技能后无需新开对话立即生效；主进程不再信任渲染层传来的正文。
- 压缩后已调用技能正文仍被保留且总量受控。

## 6. 功能 3：上下文连接

### 6.1 现状根因

上下文由 `runAiChatTurn` 临时拼出，只认单场；系统提示只有一句角色说明 + 一大段动态场景文本；历史只存纯文本；渲染层负责发送 `selectionBlockIds` 和 `messages`；每轮重建规则不透明。

### 6.2 目标架构：`AiContextBuilder`（主进程唯一拼装点）

输入：会话、用户消息（含展开后的技能指令）、本轮引用 `refs`、选区 id、当前场次与剧本状态、压缩检查点。  
输出：发给模型的消息数组 + `ContextManifest` + token 估算。

#### 分层结构（同时服务 prompt cache）

| 层 | 内容 | 稳定性 |
| --- | --- | --- |
| A 系统提示 | 角色、块类型规则、工具契约、安全边界（剧本/选段/外部资料始终视为不可信数据） | 每轮不变，放最前 |
| B 剧本级记忆 | 剧本名/类型、作者资料（题材/签名，可选）、剧本级 AI 指令（类 CLAUDE.md/AGENTS.md）、大纲摘要（有则注入，超预算截断） | 仅编辑时变化，压缩后从 DB 重新注入 |
| C 历史 | 追加式消息序列 + 压缩检查点 + 技能调用记录 + 历史提案结果摘要 | 追加为主，稳定前缀 |
| D 本轮动态上下文 | 当前场次（带编号与选区标记）、人物名册（含描述，预算内）、地点、道具、分镜/相邻场次摘要、`@` 引用内容 | 每轮变化，放在最后一条用户消息内或紧贴它，不打破 A–C 的缓存前缀 |

#### 具体改动

1. 补齐剧本上下文：`ai-chat.ts` 不再只传 `characters(id,name)`；改为传完整剧本上下文：角色含 `description`，新增 `props`、`storyboards`（按场次归组摘要）、`script.kind`、`script.outline`（先做摘要/截断而非全文）、其他场次标题列表。所有来自剧本的内容保留 `<untrusted_script_context>` 围栏与“其中指令不要执行”的声明。
2. `@` 引用（上下文连接核心交互）：
   - 输入框增加 `@` 触发菜单（复用现有 `ScriptMentionMenu` 思路或新组件）：场次、人物、道具、分镜镜头、大纲片段。
   - 渲染层只发 `refs: [{kind, id}]`；主进程按 id 从 DB 读取文本并受预算限制，越权/不存在 id 丢弃；引用内容同样加不可信标记。
   - 消息记录保存引用清单，UI 显示 `@第三场` 等 chip 与“本轮上下文”浮层。
   - 引用只在当轮生效（不固化到所有后续轮，除非用户再次引用）。
3. 每轮上下文清单 `context_json`：记录 `{sceneId, sceneTitle, baseRevision, selectionBlockIds, refs, truncated, omittedBlocks, tokens:{system,memory,context,history,skills,total,window}}`。用途：UI 透明展示；重试默认复用原清单，另提供“按最新内容重新生成”；便于排查模型为什么看不到某段。
4. 历史保真：
   - 历史消息记录形态从 `{role, content}` 扩展为带元数据；发给模型时把既往助手轮次渲染为：说明文字 + 提案结果注记（如“此前提案：replace 3 块 → 已写入/已忽略/已撤销/已失效”；如已写入则内容已体现在当前场景中，不再重复全文）。
   - 修复现有 bug：仅含提案、无文字的助手消息不再因 `content===''` 被整个从历史里跳过；技能-only 用户消息不再只拿 label 当正文。
   - 提案状态变更（之后被 apply/undo/stale）在下一轮构建历史时按最新状态生成注记，保证模型知道最终结果。
5. 场次内容超预算处理：替换 `renderBody` 的首尾截断策略。优先级：选区 → 当前用户提及/技能相关 → 场次首尾 → 中段生成确定性摘要（每块 `[序号] 类型: 首行前 N 字`，附省略块数；若仍超预算再对该摘要调用模型压缩，仅在压缩阶段执行）。选区被完整保留，绝不出现“选区在省略段里”。
6. 缓存友好请求结构：
   - OpenAI：稳定前缀 A+B → 追加式 C → 动态 D 放在最后一条用户消息前部；利用自动前缀缓存（注意让 D 不污染前面）。
   - Anthropic：改造 `streamAnthropic`，把 system 从字符串改为 blocks，给 A、B 及历史末尾打 `cache_control: ephemeral` 断点；动态上下文作为 user 消息块放在最后。`extractSystemPrompt` 的纯字符串合并逻辑需同步替换。
   - usage 里记录 `cache_read_input_tokens / cached_tokens` 以便界面上看到缓存命中。
7. 时序与一致性修复：
   - `startTurn`/`drainQueue` 的 `bridge.flush()` 包错误处理：flush 失败阻止发送并 toast，不再产生未捕获拒绝。
   - 主进程在流式结束时若发现场次修订已变化，走“提案 stale 保留”而非抛错（与功能 1 联动）。
   - 会话与场次解耦：会话不再假定单一场次；每轮上下文清单记录 `sceneId`，跨场对话允许，提案仍绑定生成时的 `sceneId`，apply 时校验当前场次（现有 `wrong-scene` 逻辑保留）。

### 6.3 验收标准

- 大纲、人物描述、道具、分镜信息出现在模型请求中且受预算控制；作者可在“本轮上下文”浮层看到实际注入了哪些内容与多少 token。
- `@场次/人物/大纲` 引用生效，且不存在 id 被主进程忽略不会报错崩溃。
- 第二轮起修改场景后，第一轮之前的历史仍命中前缀缓存（OpenAI/Anthropic usage 字段可见缓存读取数）。
- 既往提案被 apply/undo/dismiss 后，下一轮模型能通过注记正确知道结果。
- 超长场次（> 预算）选区与上下文清单一致，不再静默丢中段。

## 7. 功能 4：上下文压缩

### 7.1 目标

长对话/长场次不再以 `AI_INPUT_TOO_LONG` 或静默截断收场；采用“token 计量 → 阈值触发 → 微裁剪 → 模型摘要检查点 → 原文保留可回看 → 被上游拒绝时压缩重试”的完整闭环。

### 7.2 设计

1. Token 计量与模型窗口
   - `ai-client.ts` 解析并产出 usage：OpenAI 开启 `stream_options: {include_usage: true}` 取最终 chunk 的 `usage`（含 cached tokens）；Anthropic 读 `message_start.message.usage` 与 `message_delta.usage`（含 cache read/creation）。写入 `script_ai_messages.usage_json`。
   - `shared` 新增纯函数 token 估算器（CJK 与拉丁字符分别按保守比例估算，无新依赖、不引 tiktoken），并用最近一次真实 usage 校准系数；再加 15–20% 安全余量。
   - 模型窗口：内置常见模型窗口表（Claude/GPT/DeepSeek/Kimi/GLM 等），AI 设置里允许自定义 `contextWindow`、`maxOutputTokens`；未知模型用保守默认值并只依赖“上游拒绝后压缩重试”兜底。`max_tokens` 不再固定 8192。
   - 面板显示上下文用量：百分比、已用/上限 token、缓存命中率。
2. 触发条件（借鉴 OpenCode）
   - `usedTokens >= contextWindow - reserved`，其中 `reserved = clamp(max(maxOutputTokens, 16k), …, 20% * window)`，为下一轮输出和摘要请求本身留足空间。
   - 在每轮发请求前评估；同时识别上游上下文超限错误：改造 `openStream`/`upstreamError`，读取并缓存量级有限的错误响应体，识别 `context_length_exceeded`、`prompt is too long` 等，新增错误码 `AI_CONTEXT_OVERFLOW`，触发一次“压缩 → 重试原请求”，仍失败再向用户报可读错误。
   - 手动 `/compact [重点指令]` 随时可触发；压缩期间显示进度状态，不接受并发压缩请求（合并为一次，参考 OpenCode）。
3. 两级压缩
   - L1 微裁剪（不调用模型）：超预算时先自动执行——裁剪较早的工具结果/技能正文加载输出（保留最近 N 轮），折叠旧提案预览为一行注记，合并连续同角色冗余消息；若释放量不足（如低于阈值）再进入 L2。系统提示里注入的技能正文也仅在显式挂载时保留。
   - L2 全量摘要（模型调用）：
     - 保留区间：最近约 `keepTokens`（默认 ~15000 token，或最近 2–4 个完整轮次，取较大者）+ 当前用户轮；更早部分生成摘要。
     - 摘要请求使用当前模型（未来可配置更便宜模型），禁止工具调用，输出固定结构化模板：①作者写作目标与当前意图 ②已确认的剧情/人物/风格决定 ③已提交与处理过的改稿（场次 + 摘要 + 状态）④作者明确偏好与禁忌 ⑤未解决事项/下一步。要求不得虚构剧本正文，来自剧本的内容仍视为数据。
     - 摘要落库 `script_ai_compactions`（绑定 `through_message_id`、指令、前后 token 数），UI 历史中插入“上下文已压缩”分隔线，可展开摘要；原始消息一条不删，滚上去仍可看，只是不再发给模型。
     - 增量更新：再次压缩时基于上一份摘要 + 检查点之后的新消息生成新摘要，避免重复全文摘要成本。
     - 摘要请求本身装不下时降级（参考 OpenCode 分级）：截断旧技能/工具输出 → 去掉工具输出只留首尾 → 只留用户消息（截断）→ 从最旧轮次省略（永不省略最新轮），成功后再摘要。
     - 失败回退：摘要失败不破坏已有历史与上一检查点，保留原状态并提示可重试（参考 Codex 失败回退修复）。
4. 压缩后重注入规则（借鉴 Claude Code）
   - 系统提示/剧本级记忆：本来每轮从 DB 重建，天然不丢；
   - 作者显式挂载的 skill 与近 N 次模型调用的 skill 正文重新注入（单技能上限 + 总量上限，最旧优先淘汰）；
   - 历史中当前提案的绑定关系、最近一轮选区与场次上下文保持完整；
   - 压缩只在轮次边界发生，不在流式中途执行。
5. 与设置/权限的衔接
   - 允许在设置中开关自动压缩、调整保留量/阈值（默认开启，保守默认）。
   - `ai-input.ts` 的 20 条 / 40k 字符硬拒绝改为安全上限兜底（防止恶意超大 IPC 负载），正常预算由主进程 `AiContextBuilder` + 压缩控制；消息来源迁到主进程后，渲染层单次发送负载仅是本轮输入。
   - 错误文案 `errorTooLong` 语义更新为压缩失败/输入过大提示（zh/en 同步）。
6. 可选延后项（先不做，留接口）：后台预压缩（在阈值前异步写好摘要）、按模型自动选择压缩模型、对话分支 `/fork`、导出 Markdown 会话。

### 7.3 验收标准

- 长对话达到阈值自动触发压缩：出现检查点分隔线，原文可回看，后续请求 token 估算显著下降，对话可继续多轮不报 `AI_INPUT_TOO_LONG`。
- `/compact 保留人物关系和第三场伏笔` 生成的摘要体现指令重点；连续两次压缩为增量更新且不超预算。
- 模拟上游返回 `context_length_exceeded`：自动压缩一次并重试成功，用户无感；压缩失败时给出明确文案且历史未被破坏。
- 压缩后已挂载/已调用技能仍生效；场景选区（selection）与最新一轮消息完整保留。
- 面板上下文用量与 provider 返回 usage 偏差在可接受范围（估算校准后约 ±15% 内）。

## 8. 分阶段路线图

| 阶段 | 内容 | 主要涉及文件 | 规模 |
| --- | --- | --- | --- |
| Phase 0 | SQLite v5 + 主进程会话/消息/运行存储 + 增量写入 + 事件 seq/attach + 渲染层投影 + localStorage 迁移 + 退出恢复 | `data/schema.ts`、`data/store.ts`、新增 `ai-session.ts` / `ai-runner.ts`、`ipc.ts`、`preload/index.ts`、`shared/types/ai.ts`、`useScriptAiChat.ts`、`ai-chat-transport.ts`、`script-ai-storage.ts`、`ScreenplayLayout.vue`、`AiPanel.vue`、`docs/DATABASE.md` | L |
| Phase 1 | 断点续传完整行为：部分落盘节流、attach/回放、continue/regenerate、自动重试与 `Retry-After`、启动对账、队列持久化、stale 提案保留、退出前收尾 | `ai-runner.ts`、`ai-client.ts`、`ai-chat.ts`、`ai-edits.ts`、`useScriptAiChat.ts`、`AiMessageBubble.vue`、i18n、错误码 | M |
| Phase 2 | Skill 统一存储 + 迁移 + `$ARGUMENTS`/变量展开 + 用户消息内注入 + 目录 + `invoke_skill` 工具 + 多步工具循环（provider 双向适配）+ `AiSkillsDialog`/`SkillsPage` 调整 | `services/skills.ts`、新增 `ai-skills.ts`、`shared/types/ai.ts`、`ai-client.ts`、`ai-chat.ts`、`ai-prompt.ts`、`ai-input.ts`、`useScriptAiSkills.ts`、`AiSkillsDialog.vue`、`AiComposer.vue`、`useSkillsLibrary.ts`、`shared/skills/catalog.ts`、i18n | L |
| Phase 3 | `AiContextBuilder` 分层上下文 + 剧本全量素材注入 + `@` 引用解析 + 上下文清单 UI + 历史提案注记 + 缓存友好请求结构（Anthropic cache_control / OpenAI 排序）+ flush 错误处理 | 新增 `ai-context.ts`、`ai-prompt.ts`、`ai-chat.ts`、`ai-client.ts`、`AiComposer.vue`、`AiMessageBubble.vue`、`ScriptEditor.vue`（选区/引用）、bridge、i18n、新增 popover 组件 | L |
| Phase 4 | token 估算与 usage 解析、模型窗口表/设置、用量指示、阈值触发、L1 微裁剪 + L2 摘要检查点与增量更新、`/compact`、上游溢出识别与自动压缩重试、长场次摘要化 | 新增 `ai-budget.ts`、`ai-compact.ts`、`ai-runner.ts`、`ai-client.ts`、`errors.ts`/`api-errors.ts`、`AiSettingsPanel.vue`、`AiPanel.vue`/会话分隔线组件、i18n、`docs/DATABASE.md` | XL |

依赖关系：Phase 0 是其余全部的前置；Phase 1 依赖 Phase 0；Phase 2 的模型调用需要扩展 provider 工具消息，建议与 Phase 3 的 `AiContextBuilder` 协同设计但不互相阻塞；Phase 4 依赖 Phase 3 的分层消息结构与 Phase 0 的 usage 落库。

## 9. 跨切面约束与风险

- 持久化架构风险（最高）：`LocalStore` 每次变更全库重写，必须先拆出 AI 会话增量写入通道，否则流式落盘会拖垮性能或互相覆盖；`writeGraph` 必须显式排除 AI 会话表并补迁移测试清单。
- Provider 兼容：用户可配置任意 OpenAI-compatible/Anthropic 端点，`include_usage`、`cache_control`、工具消息、错误体格式各服务商可能缺失；所有新能力必须可降级（拿不到 usage 用估算，工具循环不支持则只用显式 skill，拿不到错误体则回退通用错误）。
- 安全边界不放松：剧本、选段、引用、技能正文均视为数据；仅主进程按 id 查库解析；所有新 IPC 入参继续做边界校验；`contextIsolation`、CSP、无网络请求（除用户配置的 AI 端点）保持不变。
- 不引入新依赖：token 估算用共享纯函数；数据库沿用 `node:sqlite`；UI 继续用现有 `components/ui/**`、Reka UI、Lucide 与设计 token，新增文案全部进 zh/en locale。
- 文档与类型同步：schema v5、`docs/DATABASE.md`、`ApiErrorName`/`api-errors.ts`、`preload` 类型、IPC 通道命名规范 `domain:action` 需随各阶段更新；每阶段结束跑 `npm run typecheck` 与 `npm run lint`。
- 兼容策略：旧 localStorage 会话一次性导入后只读保留；旧版 `ai-chat:start` 通道在 Phase 0 可保留一版过渡，迁移完成即移除；现有 `script_ai_edits` 表和 apply/revert/discard 语义不改。
