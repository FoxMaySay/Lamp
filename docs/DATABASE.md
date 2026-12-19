# 数据库架构

> 本文描述 lamp 本地持久化层（SQLite）的存储位置、连接配置、表结构、字段属性、索引及读写策略。实现代码见 `src/main/data/migrations/`（按领域分类）与 `src/main/data/store.ts`。

## 1. 总体设计

| 项 | 说明 |
| --- | --- |
| 存储引擎 | SQLite，通过 Electron 内置 Node 24 的原生模块 `node:sqlite`（`DatabaseSync`）访问 |
| 原生依赖 | 无。不引入 `better-sqlite3` 等需按平台重编译的第三方原生模块，macOS 与 Windows 使用同一份代码与构建产物 |
| 数据库文件 | `app.getPath('userData')/lamp.db` |
| Schema 版本 | `PRAGMA user_version = 10`（常量 `SCHEMA_VERSION`）；高版本数据库拒绝打开，低版本在原地升级后写回版本号 |
| 访问边界 | 仅主进程访问数据库；渲染进程通过 `window.api` / IPC 获取 DTO，不直接接触数据库或文件 |
| 数据模型 | 16 张表：`scripts` 为剧本聚合根，7 张剧本子表通过 `script_id` 外键归属剧本（`script_storyboards`、`script_ai_edits` 额外通过 `scene_id` 归属场次；`script_character_relations` 同时通过两个角色外键归属人物）；`script_ai_conversations` 归属剧本，`script_ai_messages` / `script_ai_runs` / `script_ai_compactions` 归属会话；`notes` 为独立的灵感便签；`app_profile`、`skills`、`app_preferences` 为单用户本机设置数据，不归属剧本 |

### 1.1 文件位置（跨平台）

数据库路径统一由 `app.getPath('userData')` 拼接 `lamp.db`，不使用硬编码路径分隔符；Windows 与 macOS 的差异仅由 Electron 解析：

| 系统 | 数据库文件 |
| --- | --- |
| macOS | `~/Library/Application Support/lamp/lamp.db` |
| Windows | `%APPDATA%\lamp\lamp.db`（即 `C:\Users\<用户名>\AppData\Roaming\lamp\lamp.db`） |
| Linux | `~/.config/lamp/lamp.db` |

数据库运行在 WAL 模式下，运行期间同目录会出现 `lamp.db-wal`、`lamp.db-shm` 两个伴随文件，正常退出时执行 `PRAGMA wal_checkpoint(TRUNCATE)` 并关闭连接。

### 1.2 实体关系

```text
scripts (1)
  ├── (0..1) script_outlines       [script_id PK, FK → scripts.id ON DELETE CASCADE]
  ├── (0..n) script_scenes         [script_id FK → scripts.id ON DELETE CASCADE]
  │             └── (0..n) script_storyboards [scene_id FK → script_scenes.id ON DELETE CASCADE]
  ├── (0..n) script_characters     [script_id FK → scripts.id ON DELETE CASCADE]
  │             └── (0..n) script_character_relations [from/to_character_id FK → script_characters.id ON DELETE CASCADE]
  ├── (0..n) script_props          [script_id FK → scripts.id ON DELETE CASCADE]
  └── (0..n) script_ai_conversations [script_id FK → scripts.id ON DELETE CASCADE]
                ├── (0..n) script_ai_messages   [conversation_id FK → script_ai_conversations.id ON DELETE CASCADE]
                ├── (0..n) script_ai_runs       [conversation_id FK → script_ai_conversations.id ON DELETE CASCADE]
                └── (0..n) script_ai_compactions [conversation_id FK → script_ai_conversations.id ON DELETE CASCADE]
```

### 1.3 连接 PRAGMA 配置

每次打开数据库连接时按顺序执行：

| PRAGMA | 值 | 作用 |
| --- | --- | --- |
| `journal_mode` | `WAL` | 写前日志，提升写入可靠性并允许崩溃恢复 |
| `synchronous` | `NORMAL` | WAL 下的推荐同步级别，兼顾性能与掉电安全 |
| `foreign_keys` | `ON` | 启用外键约束与级联删除 |
| `busy_timeout` | `5000`（毫秒） | 锁等待超时，避免短暂占用直接报错 |
| `user_version` | `10` | 记录 Schema 版本 |

## 2. 表结构

通用约定：

- **主键/外键 ID**：`TEXT`，UUIDv7 字符串（时间有序，由 `src/shared/utils/uuid7.ts` 生成）。
- **时间字段**：`TEXT`，ISO-8601 UTC 字符串（如 `2026-12-18T13:38:55.000Z`），由 `nowIso()` 生成；排序直接按字符串比较。
- **布尔字段**：`INTEGER`，`0` = 否、`1` = 是，带 `CHECK (x IN (0, 1))` 约束。
- **TEXT 无长度约束**：长度上限由应用层校验（`src/main/services/validation.ts`、`src/shared/types/script.ts` 常量）保证，数据库不重复设置 `CHECK(length(...))`。

### 2.1 `scripts`（剧本）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 剧本 ID（UUIDv7） |
| `name` | TEXT | 否 | — | `NOT NULL` | 剧本名，应用层上限 20 字符（`SCRIPT_NAME_MAX_LENGTH`），非纯符号 |
| `kind` | TEXT | 否 | — | `NOT NULL`，`CHECK (kind IN ('SHORT_DRAMA','SERIES','SHORT_STORY','LONG_FORM'))` | 剧本类型：短剧 / 剧集 / 短篇故事 / 长篇 |
| `is_starred` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (is_starred IN (0, 1))` | 是否星标，0 否 / 1 是 |
| `archived_at` | TEXT | 是 | `NULL` | — | 归档时间（ISO-8601）；`NULL` 表示未归档 |
| `deleted_at` | TEXT | 是 | `NULL` | — | 移入回收站时间（ISO-8601）；`NULL` 表示未删除。非空剧本对常规业务不可见，进入回收站满 30 天后在应用启动或读取列表时硬删除 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近内容变更时间（ISO-8601）；改名/封面/场次/正文/人物/分镜/大纲变化会更新，星标/归档不更新 |
| `cover_json` | TEXT | 是 | `NULL` | — | 项目首页封面 JSON（`title` / `role` / `author` / `date` / `contact` / `draft`），应用层逐项校验与限长；`NULL` 表示未自定义，由界面按剧本名称、创建时间与创作者资料生成默认值 |

索引：主键 `id`。

### 2.2 `script_outlines`（故事大纲）

剧本与大纲 1:1；仅在首次保存大纲后存在记录，无记录等价于空大纲。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `script_id` | TEXT | 否 | — | `PRIMARY KEY`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID |
| `content` | TEXT | 否 | `''` | `NOT NULL` | 大纲 Markdown 原文，应用层上限 100000 字符（`SCRIPT_OUTLINE_MAX_LENGTH`） |
| `content_chars` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (content_chars >= 0)` | 大纲字数（与正文同一计数规则） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近保存时间（ISO-8601） |

索引：主键 `script_id`。

### 2.3 `script_scenes`（场次）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 场次 ID（UUIDv7） |
| `script_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID |
| `title` | TEXT | 否 | — | `NOT NULL` | 场次标题，应用层上限 80 字符（`SCRIPT_SCENE_TITLE_MAX_LENGTH`），单行必填 |
| `location` | TEXT | 否 | `''` | `NOT NULL` | 场景地点，可为空，应用层上限 80 字符（`SCRIPT_SCENE_LOCATION_MAX_LENGTH`） |
| `sort_order` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (sort_order >= 0)` | 场次在剧本内的排序序号，从 0 起连续整数 |
| `blocks_json` | TEXT | 否 | `'[]'` | `NOT NULL` | 正文块数组的 JSON 文本，结构见 2.7 |
| `content` | TEXT | 否 | `''` | `NOT NULL` | 正文纯文本（由正文块序列化得到，用于兼容/导出），应用层上限 200000 字符（`SCRIPT_SCENE_CONTENT_MAX_LENGTH`） |
| `content_chars` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (content_chars >= 0)` | 正文字数（仅统计正文块文本） |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

索引：

- `idx_script_scenes_script_order (script_id, sort_order)`：按剧本读取场次并按排序输出。

### 2.4 `script_characters`（人物卡片）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 人物 ID（UUIDv7） |
| `script_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID |
| `name` | TEXT | 否 | — | `NOT NULL` | 人物名，应用层上限 40 字符（`SCRIPT_ENTITY_NAME_MAX_LENGTH`），单行必填 |
| `description` | TEXT | 否 | `''` | `NOT NULL` | 人物小传，可为空，应用层上限 2000 字符（`SCRIPT_DESCRIPTION_MAX_LENGTH`） |
| `speech_style` | TEXT | 否 | `''` | `NOT NULL` | 语言风格（语气、节奏、口头禅、称呼与禁忌），可为空，应用层上限 2000 字符（`SCRIPT_SPEECH_STYLE_MAX_LENGTH`） |
| `image` | TEXT | 否 | `''` | `NOT NULL` | 角色图片，可选；渲染层裁成 512×512 JPEG Data URL，空串表示无图，上限 400000 字符（`SCRIPT_CHARACTER_IMAGE_MAX_LENGTH`） |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

索引：

- `idx_script_characters_script (script_id)`：按剧本读取人物。

#### 2.4.1 `script_character_relations`（人物关系）

人物关系是有向边：`from_character_id → to_character_id` 表示前者对后者的关系（例如 A → B「母亲」）。反向关系单独存一条，不做自动推断。删除角色时业务层显式删除相关关系，数据库外键同时提供级联删除。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 关系 ID（UUIDv7） |
| `script_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID |
| `from_character_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES script_characters(id) ON DELETE CASCADE` | 关系主体角色 ID |
| `to_character_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES script_characters(id) ON DELETE CASCADE` | 关系对象角色 ID |
| `relation` | TEXT | 否 | — | `NOT NULL` | 关系称谓，单行必填，应用层上限 40 字符（`SCRIPT_RELATION_LABEL_MAX_LENGTH`） |
| `note` | TEXT | 否 | `''` | `NOT NULL` | 关系备注，可为空，应用层上限 500 字符（`SCRIPT_RELATION_NOTE_MAX_LENGTH`） |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

约束与索引：

- `CHECK (from_character_id <> to_character_id)`：角色不能与自己建立关系。
- `idx_script_character_relations_script (script_id)`：按剧本读取关系。

### 2.5 `script_props`（道具）

当前版本没有道具编辑入口，表结构保留以支撑后续功能。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 道具 ID（UUIDv7） |
| `script_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID |
| `name` | TEXT | 否 | — | `NOT NULL` | 道具名，应用层上限 40 字符 |
| `description` | TEXT | 否 | `''` | `NOT NULL` | 道具描述，应用层上限 2000 字符 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

索引：

- `idx_script_props_script (script_id)`：按剧本读取道具。

### 2.6 `script_storyboards`（分镜镜头）

镜头归属场次（因此间接归属剧本）；删除场次时同时删除其分镜。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 分镜 ID（UUIDv7） |
| `script_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID（冗余列，便于按剧本直接查询） |
| `scene_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES script_scenes(id) ON DELETE CASCADE` | 所属场次 ID |
| `title` | TEXT | 否 | — | `NOT NULL` | 镜头标题，应用层上限 80 字符（`SCRIPT_STORYBOARD_TITLE_MAX_LENGTH`），单行必填 |
| `description` | TEXT | 否 | `''` | `NOT NULL` | 镜头描述，可为空，应用层上限 2000 字符 |
| `sort_order` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (sort_order >= 0)` | 镜头在该场次内的排序序号，从 0 起 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

索引：

- `idx_script_storyboards_script_scene_order (script_id, scene_id, sort_order)`：按剧本/场次顺序读取镜头。
- `idx_script_storyboards_scene (scene_id)`：支撑按场次级联删除与按场次查询。

### 2.7 `blocks_json` 结构

`script_scenes.blocks_json` 保存 `ScriptBlock[]` 的 JSON 数组文本：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 是 | 块 ID，最长 64 字符，缺省时由应用生成 UUIDv7 |
| `type` | string | 是 | 块类型，取值见 3.1 |
| `text` | string | 是 | 块文本，单块上限 2000 字符（`SCRIPT_BLOCK_TEXT_MAX_LENGTH`） |
| `characterId` | string | 否 | 关联的人物 ID；仅当人物属于当前剧本时保留 |
| `heading` | object | 否 | 仅 `scene` 类型块使用，包含 `number` / `shot` / `place` / `time` 四个字符串字段 |
| `plain` | boolean | 否 | 保留字段，按原样存取 |
| `shot` | string | 否 | 仅 `shot` 类型块使用，镜头类型 ID（`extreme-wide`、`wide`、`full`、`medium`、`medium-close`、`close`、`close-up`、`extreme-close-up`、`over-shoulder`、`reverse`、`pov`、`low-angle`、`high-angle`）；缺省表示未选镜头类型 |

单场最多 2000 个块（`SCRIPT_SCENE_BLOCK_MAX_COUNT`）。

### 2.8 `app_profile`（本机创作者资料）

单行表（`id = 1`），无记录等价于默认空资料；头像为渲染层裁剪后的 `image/jpeg` Data URL（上限 400000 字符）。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | INTEGER | 否 | — | `PRIMARY KEY`，`CHECK (id = 1)` | 固定为 1 |
| `nickname` | TEXT | 否 | `''` | `NOT NULL` | 笔名，应用层必填，上限 16 字符 |
| `signature` | TEXT | 否 | `''` | `NOT NULL` | 创作签名，上限 60 字符 |
| `genre` | TEXT | 否 | `'short_drama'` | `NOT NULL` | 常用题材，取值见 `PROFILE_GENRES` |
| `avatar` | TEXT | 否 | `''` | `NOT NULL` | 头像 Data URL，空串表示无头像 |
| `updated_at` | TEXT | 是 | `NULL` | — | 最近保存时间（ISO-8601） |

### 2.9 `skills`（统一技能库：写作技能 + AI 对话技能）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 内置目录技能固定为 `catalog:<catalogId>`，其余为 UUIDv7 |
| `name` | TEXT | 否 | — | `NOT NULL` | 技能名，应用层去重（忽略大小写），上限 24 字符 |
| `description` | TEXT | 否 | `''` | `NOT NULL` | 一句话描述，上限 120 字符 |
| `category` | TEXT | 否 | — | `NOT NULL` | 分类，取值见 `SKILL_CATEGORIES` |
| `content` | TEXT | 否 | — | `NOT NULL` | Markdown 正文，上限 20000 字符 |
| `enabled` | INTEGER | 否 | `1` | `NOT NULL`，`CHECK (enabled IN (0, 1))` | 是否启用 |
| `source` | TEXT | 否 | — | `NOT NULL`，`CHECK (source IN ('builtin','created','imported'))` | 来源：内置 / 本地创建 / 本机导入 |
| `is_core` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (is_core IN (0, 1))` | 核心技能，不可停用或卸载 |
| `content_hash` | TEXT | 否 | — | `NOT NULL` | 正文 SHA-256 十六进制摘要 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |
| `handle` | TEXT | 是 | `NULL` | 唯一索引 `lower(handle)`（忽略大小写，`NULL` 不参与） | 技能调用名：用户 `/handle` 与模型 `invoke_skill` 共用；加载时自动为缺失句柄补齐 |
| `ai_exposed` | INTEGER | 否 | `0` | `CHECK (ai_exposed IN (0, 1))` | 是否暴露给 AI 技能目录（模型可发现并按需加载正文） |
| `ai_pinned` | INTEGER | 否 | `0` | `CHECK (ai_pinned IN (0, 1))` | 是否置顶到 AI 面板快捷位（最多 4 个） |
| `arguments_hint` | TEXT | 否 | `''` | `NOT NULL` | 参数提示（输入框 `/` 菜单与技能管理弹窗展示），上限 120 字符 |
| `invocation` | TEXT | 否 | `'both'` | `CHECK (invocation IN ('user', 'model', 'both'))` | 触发方式：用户 / 模型 / 两者；`user` 强制不暴露，`model` 强制暴露 |
| `scope` | TEXT | 否 | `'global'` | `NOT NULL` | 技能适用范围预留列 |

首次打开空库时由 `CORE_SKILL_SEEDS` 写入两条核心技能，并在 `app_preferences` 记录 `store.coreSkillsSeeded = 1`。首次加载时还会按当前界面语言由 `getDefaultAiSkillSeeds` 写入 4 条默认 AI 技能（`id` 前缀 `ai-default:`，置顶、暴露、`invocation='both'`），记录 `skills.aiDefaultsSeeded = 1`；旧版 `lamp:ai-skills:v1` 中的用户自建技能由渲染层经 `skills:import-ai-legacy` 一次性导入（按名称与句柄去重后跳过冲突项），导入后原 localStorage 保留为只读备份。核心技能与内置目录安装技能的 `handle` 取 `catalogId`，自定义技能缺省时由名称生成唯一句柄。

### 2.10 `app_preferences`（主进程偏好）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `key` | TEXT | 否 | — | `PRIMARY KEY` | 键名，如 `updates.autoCheck`、`updates.lastCheckedAt` |
| `value` | TEXT | 否 | — | `NOT NULL` | 字符串值（布尔存 `'true'` / `'false'`） |

主题、界面语言、工作台视图等纯渲染层偏好仍保存在 `localStorage` 的 `lamp:` 前缀键中。

AI 相关偏好键：`ai.provider` / `ai.baseUrl` / `ai.apiKey` / `ai.model` 存接口配置；`ai.contextWindow` / `ai.maxOutputTokens` / `ai.autoCompact` / `ai.compactKeepTokens` / `ai.compactThreshold` 存上下文窗口与压缩设置（未写入时按模型名保守默认）；`ai.maxRetries` 存自动重试次数；`ai.tokenCalibration` 存 `{model, ratio}` 形式的最近估算校准系数；`ai.scriptInstruction.<scriptId>` 存剧本级写作指令；`ai.sceneDigest.<sceneId>` 存长场次摘要 `{revision, text, createdAt}`，仅当场次修订仍匹配时生效。

### 2.11 `script_ai_edits`（AI 改稿提案）

AI 助手生成的剧本块提案。`pending` 记录携带生成时的场景修订指纹；应用时重新校验指纹后才写入场景，并保留写入前的块用于撤销。块内容始终从记录读取，渲染层只传 `editId`。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 提案 ID（UUIDv7） |
| `script_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID |
| `scene_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES script_scenes(id) ON DELETE CASCADE` | 目标场次 ID |
| `status` | TEXT | 否 | — | `NOT NULL`，`CHECK (status IN ('pending','applied','discarded','stale','reverted'))` | 处理状态 |
| `mode` | TEXT | 否 | — | `NOT NULL`，`CHECK (mode IN ('append','replace'))` | 追加到本场结尾 / 整体替换选区 |
| `base_revision` | TEXT | 否 | — | `NOT NULL` | 生成时的场景块修订指纹 |
| `message_id` | TEXT | 是 | `NULL` | `REFERENCES script_ai_messages(id) ON DELETE SET NULL` | 产生该提案的助手消息 ID（v5 新增，可反查提案状态） |
| `target_block_ids_json` | TEXT | 否 | `'[]'` | `NOT NULL` | `replace` 模式下的目标块 ID 数组 JSON |
| `blocks_json` | TEXT | 否 | `'[]'` | `NOT NULL` | 提案块数组 JSON，结构同 2.7 |
| `before_blocks_json` | TEXT | 否 | `'[]'` | `NOT NULL` | 应用前被替换的块 JSON，用于撤销 |
| `before_revision` | TEXT | 否 | `''` | `NOT NULL` | 应用前场景修订指纹 |
| `after_revision` | TEXT | 否 | `''` | `NOT NULL` | 应用后场景修订指纹，撤销时用于校验 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |
| `decided_at` | TEXT | 是 | `NULL` | — | 应用 / 忽略 / 失效 / 撤销时间（ISO-8601） |

索引：

- `idx_script_ai_edits_script (script_id)`：按剧本读取提案记录；内存中仅保留最近 200 条。
- `idx_script_ai_edits_message (message_id)`：按助手消息反查提案。

### 2.12 `script_ai_conversations`（AI 对话）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 对话 ID（UUIDv7） |
| `script_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES scripts(id) ON DELETE CASCADE` | 所属剧本 ID |
| `title` | TEXT | 否 | `''` | `NOT NULL` | 对话标题，应用层上限 60 字符（`AI_CONVERSATION_TITLE_MAX_LENGTH`） |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近消息时间（ISO-8601） |

索引：

- `idx_script_ai_conversations_script (script_id, updated_at)`：按剧本读取对话并按更新时间倒序。

### 2.13 `script_ai_messages`（AI 对话消息）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 消息 ID（UUIDv7） |
| `conversation_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES script_ai_conversations(id) ON DELETE CASCADE` | 所属对话 ID |
| `role` | TEXT | 否 | — | `NOT NULL`，`CHECK (role IN ('user', 'assistant'))` | 消息角色 |
| `content` | TEXT | 否 | `''` | `NOT NULL` | 消息正文；流式回复按节流增量写入，终态前最后一次落盘 |
| `status` | TEXT | 否 | — | `NOT NULL`，`CHECK (status IN ('queued', 'streaming', 'interrupted', 'done', 'aborted', 'error'))` | 消息状态；应用启动时把遗留 `streaming` 置为 `interrupted` |
| `reply_to_id` | TEXT | 是 | `NULL` | — | 助手消息对应的用户消息 ID |
| `error_name` | TEXT | 是 | `NULL` | — | 失败时的稳定错误名（`ApiErrorName`） |
| `context_json` | TEXT | 否 | `'{}'` | `NOT NULL` | 本轮上下文清单：`sceneId` / `sceneTitle` / `selectionBlockIds` / `baseRevision` / `refs`（`[{kind,id,label}]`，实际注入的 `@` 引用）/ `truncated` / `omittedBlocks` / `tokens`（`{system,memory,context,history,skills,total,window}`）/ `continuedFrom` / `calledSkills`（本轮模型经 `invoke_skill` 加载的技能） |
| `skills_json` | TEXT | 否 | `'[]'` | `NOT NULL` | 用户消息挂载技能的展开记录 `[{id, handle, label, args?, expanded}]`：保留技能引用、原始参数与展开后正文；发送时由主进程按 id 从 `skills` 表读取并展开模板变量 |
| `usage_json` | TEXT | 是 | `NULL` | — | token 用量与重试计数：`inputTokens` / `outputTokens` / `promptTokens`（包含缓存读取与写入的总输入）/ `totalTokens` / `cachedTokens` / `cacheCreationTokens` / `retryCount`；OpenAI 与 Anthropic 的流式 usage 解析后写入，并用于校准 token 估算系数 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

索引：

- `idx_script_ai_messages_conversation (conversation_id, created_at, id)`：按对话顺序读取消息。

### 2.14 `script_ai_runs`（AI 运行记录）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 运行 ID（UUIDv7） |
| `conversation_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES script_ai_conversations(id) ON DELETE CASCADE` | 所属对话 ID |
| `assistant_message_id` | TEXT | 否 | — | `NOT NULL` | 本次运行的助手消息 ID |
| `status` | TEXT | 否 | — | `NOT NULL`，`CHECK (status IN ('running', 'done', 'aborted', 'error', 'interrupted'))` | 运行状态 |
| `seq` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (seq >= 0)` | 事件序列号（节流落盘与终态时更新） |
| `started_at` | TEXT | 否 | — | `NOT NULL` | 开始时间（ISO-8601） |
| `ended_at` | TEXT | 是 | `NULL` | — | 结束时间（ISO-8601） |
| `error_name` | TEXT | 是 | `NULL` | — | 失败时的稳定错误名 |

索引：

- `idx_script_ai_runs_conversation (conversation_id, started_at)`：按对话读取运行。
- `idx_script_ai_runs_message (assistant_message_id)`：按助手消息读取最近一次运行。

### 2.15 `script_ai_compactions`（上下文压缩检查点）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 检查点 ID（UUIDv7） |
| `conversation_id` | TEXT | 否 | — | `NOT NULL`，`REFERENCES script_ai_conversations(id) ON DELETE CASCADE` | 所属对话 ID |
| `through_message_id` | TEXT | 否 | — | `NOT NULL` | 摘要覆盖到的最后一条消息 ID |
| `summary` | TEXT | 否 | — | `NOT NULL` | 结构化摘要正文 |
| `instructions` | TEXT | 否 | `''` | `NOT NULL` | `/compact` 附加指令 |
| `tokens_before` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (tokens_before >= 0)` | 压缩前估算 token（含上一份摘要与待并入消息） |
| `tokens_after` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (tokens_after >= 0)` | 压缩后估算 token（新摘要 + 保留最近原文） |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |

索引：

- `idx_script_ai_compactions_conversation (conversation_id, created_at)`：按对话读取检查点。

说明：同一对话可有多条检查点，按 `created_at` 升序取最新一条作为当前生效检查点；再次压缩为增量更新，请求中带上上一份摘要与检查点之后的新消息。原始消息不删除，仅在被摘要覆盖后不再发给模型；渲染层按 `through_message_id` 在对应消息后插入可展开的压缩分隔线。`summary` 或 `instructions` 为空字符串以外的特殊语义由应用层处理（`/compact` 的附加要求存入 `instructions`）。检查点生效后，被摘要范围内作者挂载的技能正文与模型加载过的技能句柄会在构建上下文时按单技能/总量预算重新注入。

### 2.16 `notes`（灵感便签）

独立于剧本的便签表，按 `pinned` 倒序、`created_at` 倒序读取（置顶在前，其余最新在前）。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 便签 ID（UUIDv7） |
| `content` | TEXT | 否 | `''` | `NOT NULL` | 便签原文，可为空（Markdown 或纯文本），应用层上限 10000 字符（`NOTE_CONTENT_MAX_LENGTH`） |
| `height` | INTEGER | 否 | `200` | `NOT NULL`，`CHECK (height > 0)` | 卡片高度（像素），应用层限制在 120–720（`NOTE_HEIGHT_MIN` / `NOTE_HEIGHT_MAX`） |
| `pinned` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (pinned IN (0, 1))` | 是否置顶，置顶便签排在最前且边框使用主题色 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

索引：主键 `id`。列数偏好（2/3/4 列）属于纯渲染层偏好，保存在 `localStorage` 的 `lamp:inspiration-columns`。

## 3. 枚举与取值

### 3.1 枚举值

| 枚举 | 取值 | 落库位置 |
| --- | --- | --- |
| ScriptKind | `SHORT_DRAMA`、`SERIES`、`SHORT_STORY`、`LONG_FORM` | `scripts.kind`（有 CHECK 约束） |
| ScriptBlockType | `scene`、`action`、`character`、`dialogue`、`transition`、`note`、`shot`、`sound`、`subtitle` | `script_scenes.blocks_json` 内 `type`（应用层校验） |

### 3.2 完整 DDL

与 `src/main/data/migrations/` 下各分类文件保持一致：

```sql
CREATE TABLE IF NOT EXISTS scripts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('SHORT_DRAMA', 'SERIES', 'SHORT_STORY', 'LONG_FORM')),
  is_starred INTEGER NOT NULL DEFAULT 0 CHECK (is_starred IN (0, 1)),
  archived_at TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_outlines (
  script_id TEXT PRIMARY KEY NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  content TEXT NOT NULL DEFAULT '',
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS script_scenes (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  blocks_json TEXT NOT NULL DEFAULT '[]',
  content TEXT NOT NULL DEFAULT '',
  content_chars INTEGER NOT NULL DEFAULT 0 CHECK (content_chars >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_script_scenes_script_order ON script_scenes(script_id, sort_order);

CREATE TABLE IF NOT EXISTS script_characters (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  speech_style TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_script_characters_script ON script_characters(script_id);

CREATE TABLE IF NOT EXISTS script_character_relations (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  from_character_id TEXT NOT NULL REFERENCES script_characters(id) ON DELETE CASCADE,
  to_character_id TEXT NOT NULL REFERENCES script_characters(id) ON DELETE CASCADE,
  relation TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (from_character_id <> to_character_id)
);
CREATE INDEX IF NOT EXISTS idx_script_character_relations_script ON script_character_relations(script_id);

CREATE TABLE IF NOT EXISTS script_props (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_script_props_script ON script_props(script_id);

CREATE TABLE IF NOT EXISTS script_storyboards (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES script_scenes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_script_storyboards_script_scene_order
  ON script_storyboards(script_id, scene_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_script_storyboards_scene ON script_storyboards(scene_id);

CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  height INTEGER NOT NULL DEFAULT 200 CHECK (height > 0),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_profile (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  nickname TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT 'short_drama',
  avatar TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS script_ai_conversations (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_script_ai_conversations_script ON script_ai_conversations(script_id, updated_at);

CREATE TABLE IF NOT EXISTS script_ai_messages (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES script_ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('queued', 'streaming', 'interrupted', 'done', 'aborted', 'error')),
  reply_to_id TEXT,
  error_name TEXT,
  context_json TEXT NOT NULL DEFAULT '{}',
  skills_json TEXT NOT NULL DEFAULT '[]',
  usage_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_script_ai_messages_conversation
  ON script_ai_messages(conversation_id, created_at, id);

CREATE TABLE IF NOT EXISTS script_ai_runs (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES script_ai_conversations(id) ON DELETE CASCADE,
  assistant_message_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'aborted', 'error', 'interrupted')),
  seq INTEGER NOT NULL DEFAULT 0 CHECK (seq >= 0),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  error_name TEXT
);
CREATE INDEX IF NOT EXISTS idx_script_ai_runs_conversation ON script_ai_runs(conversation_id, started_at);
CREATE INDEX IF NOT EXISTS idx_script_ai_runs_message ON script_ai_runs(assistant_message_id);

CREATE TABLE IF NOT EXISTS script_ai_compactions (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES script_ai_conversations(id) ON DELETE CASCADE,
  through_message_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  tokens_before INTEGER NOT NULL DEFAULT 0 CHECK (tokens_before >= 0),
  tokens_after INTEGER NOT NULL DEFAULT 0 CHECK (tokens_after >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_script_ai_compactions_conversation
  ON script_ai_compactions(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS script_ai_edits (
  id TEXT PRIMARY KEY NOT NULL,
  script_id TEXT NOT NULL REFERENCES scripts(id) ON DELETE CASCADE,
  scene_id TEXT NOT NULL REFERENCES script_scenes(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'applied', 'discarded', 'stale', 'reverted')),
  mode TEXT NOT NULL CHECK (mode IN ('append', 'replace')),
  base_revision TEXT NOT NULL,
  target_block_ids_json TEXT NOT NULL DEFAULT '[]',
  blocks_json TEXT NOT NULL DEFAULT '[]',
  before_blocks_json TEXT NOT NULL DEFAULT '[]',
  before_revision TEXT NOT NULL DEFAULT '',
  after_revision TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  decided_at TEXT,
  message_id TEXT REFERENCES script_ai_messages(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_script_ai_edits_script ON script_ai_edits(script_id);
CREATE INDEX IF NOT EXISTS idx_script_ai_edits_message ON script_ai_edits(message_id);

CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  content TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  source TEXT NOT NULL CHECK (source IN ('builtin', 'created', 'imported')),
  is_core INTEGER NOT NULL DEFAULT 0 CHECK (is_core IN (0, 1)),
  content_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  handle TEXT,
  ai_exposed INTEGER NOT NULL DEFAULT 0 CHECK (ai_exposed IN (0, 1)),
  ai_pinned INTEGER NOT NULL DEFAULT 0 CHECK (ai_pinned IN (0, 1)),
  arguments_hint TEXT NOT NULL DEFAULT '',
  invocation TEXT NOT NULL DEFAULT 'both' CHECK (invocation IN ('user', 'model', 'both')),
  scope TEXT NOT NULL DEFAULT 'global'
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_skills_handle
  ON skills(lower(handle)) WHERE handle IS NOT NULL;
```

### 3.3 迁移组织方式

项目尚未正式上线，不按版本号拆分迁移文件，而是按领域分类存放在 `src/main/data/migrations/`，每次打开数据库时幂等执行：

| 文件 | 分类 | 内容 |
| --- | --- | --- |
| `script.ts` | 剧本域 | `scripts`、`script_outlines`、`script_scenes`、`script_props`、`script_storyboards` 及索引 |
| `characters.ts` | 人物域 | `script_characters`、`script_character_relations` 及索引 |
| `ai.ts` | AI 域 | `script_ai_conversations`、`script_ai_messages`、`script_ai_runs`、`script_ai_compactions`、`script_ai_edits` 及索引 |
| `skills.ts` | 技能库 | `skills` 及句柄唯一索引 |
| `settings.ts` | 设置与便签 | `app_preferences`、`app_profile`、`notes` |
| `index.ts` | 汇总 | 拼接各分类的表与索引 SQL，并维护 `SCHEMA_VERSION` 与兼容列清单 |

每个分类文件导出 `TABLES_SQL`（`CREATE TABLE IF NOT EXISTS`）、`INDEXES_SQL`（`CREATE INDEX IF NOT EXISTS`）与 `RECONCILED_COLUMNS`（该分类中为兼容未上线前本地旧库而需补齐的列）。打开数据库时先执行全部建表语句，再逐列检查并 `ALTER TABLE ADD COLUMN` 补齐 `RECONCILED_COLUMNS`，随后把 `user_version` 写为 `SCHEMA_VERSION`（10）并执行全部索引脚本。后续新增表或列直接改对应分类文件，不再追加 v10 / v11 之类的版本迁移。

## 4. 读写与持久化策略

### 4.1 加载

- 首次访问时打开数据库、应用 Schema，然后把剧本域与设置域的表读入内存聚合对象（`StoreFile`，即一个剧本及其场次/人物/道具/分镜/大纲的嵌套结构，外加资料、偏好、技能与 AI 改稿记录），本次进程内复用。若 `skills` 为空且未写入种子标记，会补写核心技能；若存在缺失句柄的技能则按名称/目录 id 生成唯一句柄，并按 `skills.aiDefaultsSeeded` 补写当前语言的默认 AI 技能。
- AI 会话表（`script_ai_conversations`、`script_ai_messages`、`script_ai_runs`、`script_ai_compactions`）**不进入** `StoreFile`：由 `AiSessionStore` 复用同一 `DatabaseSync` 连接按需读写，避免每次流式落盘重写整个剧本图，也避免剧本保存把会话数据清掉。
- 场次按 `(sort_order, id)`、人物/道具/人物关系按 `(created_at, id)`、分镜按 `(sort_order, id)` 顺序还原。
- `blocks_json` 解析失败时按空数组处理，不阻断启动。

### 4.2 写入

- 所有领域服务通过 `LocalStore.update(state => ...)` 在内存聚合对象上做变更，领域校验在变更前完成；校验失败不落库，并把内存恢复为调用前快照。
- 变更完成后在**单个 `BEGIN IMMEDIATE ... COMMIT` 事务**内，把内存聚合对象整体写回：先清空图内子表与设置表，再按外键顺序重新插入（`scripts` → `script_outlines` / `script_scenes` / `script_characters` / `script_character_relations` / `script_props` / `script_storyboards`，以及 `script_ai_edits` / `app_preferences` / `app_profile` / `skills`）。`scripts` 采用 `INSERT ... ON CONFLICT(id) DO UPDATE` 就地更新，并只删除不在内存中的剧本行，避免 `ON DELETE CASCADE` 误删会话表。
- AI 会话表不参与上述图重写：`AiSessionStore` 用预编译语句对 `script_ai_messages` / `script_ai_runs` / `script_ai_conversations` 做增量 `INSERT` / `UPDATE`。流式回复按约 400ms 或每 512 字符节流写 `content`，状态变化、结束、出错、停止与 `before-quit` 时强制落盘。
- `script_ai_edits.message_id` 的绑定与解绑（旧会话导入、重新生成、删除对话）统一走 `store.update` 更新内存 `aiEdits`，避免整图重写把旧关联写回数据库。
- 应用启动时把数据库中仍为 `streaming` 的消息置为 `interrupted`、仍为 `running` 的运行置为 `interrupted`，保留最后一次已落盘的部分内容。
- 任一 SQL 失败执行 `ROLLBACK`，内存恢复到变更前快照，并通过 IPC 返回 `STORE_WRITE_FAILED`（携带数据库路径与原因）。
- 每次写入都是同步提交，不再有延迟合并队列；`before-quit` 时 `flush()` 会执行 WAL checkpoint 并关闭连接，保证退出后无未落盘数据与残留 WAL。

### 4.3 删除级联

- 回收站：删除剧本改为软删除，仅写入 `scripts.deleted_at`；回收站中的剧本对常规业务不可见，可还原（清空 `deleted_at`）或彻底删除。进入回收站满 30 天的剧本在应用启动与读取剧本列表时自动硬删除（`purgeExpiredTrash`）。
- 删除剧本（彻底删除或 30 天到期自动清理）：`scripts` 删除后由外键级联删除其大纲、场次、人物、道具、分镜、AI 改稿记录以及 AI 对话、消息、运行与压缩检查点；业务层同时清理内存中的 `aiEdits`。
- 删除场次：业务层显式删除该场次分镜与 AI 改稿记录，同时数据库 `scene_id` 外键也会级联删除对应 `script_storyboards` / `script_ai_edits` 行（双保险）。
- 删除对话：`script_ai_conversations` 删除后由外键级联删除其消息、运行与压缩检查点，`script_ai_edits.message_id` 由 `ON DELETE SET NULL` 置空，提案记录本身保留。

## 5. 数据库损坏与备份

### 5.1 数据库损坏

- 打开数据库、执行 Schema 或校验版本失败时，记录日志，将 `lamp.db`、`lamp.db-wal`、`lamp.db-shm`（存在时）分别改名为 `*.corrupt-<时间戳>`，随后重建空库。
- 备份数据库时应在应用关闭后复制 `lamp.db`（若存在 `-wal` 文件需一并复制，或先正常退出完成 checkpoint）。

## 6. 内存聚合对象到表的映射

| 内存结构（`StoreFile`） | 数据库位置 |
| --- | --- |
| `version: 1`（仅结构字段，不落库） | SQLite `PRAGMA user_version`（固定为 10） |
| `scripts[]` | `scripts` |
| `scripts[].outline` | `script_outlines`（1:1，可无记录） |
| `scripts[].scenes[]` | `script_scenes`（`blocks` → `blocks_json`） |
| `scripts[].characters[]` | `script_characters` |
| `scripts[].relations[]` | `script_character_relations` |
| `scripts[].props[]` | `script_props` |
| `scripts[].storyboards[]` | `script_storyboards` |
| `aiEdits[]` | `script_ai_edits` |
| `profile` | `app_profile`（单行 `id = 1`，无记录时为 `null`） |
| `preferences` | `app_preferences`（键值对） |
| `skills[]` | `skills`（含句柄与 AI 暴露/置顶/参数提示/触发方式列；读写走同一全图重写） |
| `notes[]` | `notes`（灵感便签，随全图重写） |
| （不在 `StoreFile` 中） | `script_ai_conversations` / `script_ai_messages` / `script_ai_runs` / `script_ai_compactions`，由 `AiSessionStore` 直接读写 |
