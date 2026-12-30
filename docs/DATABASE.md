# 数据库架构

> 本文描述 lamp 本地持久化层（SQLite）的存储位置、连接配置、表结构、字段属性、索引及读写策略。实现代码见 `src/main/data/migrations/` 与 `src/main/data/store.ts`。

## 1. 总体设计

| 项 | 说明 |
| --- | --- |
| 存储引擎 | SQLite，通过 Electron 内置 Node 的原生模块 `node:sqlite`（`DatabaseSync`）访问 |
| 原生依赖 | 无。不引入 `better-sqlite3` 等需按平台重编译的第三方原生模块 |
| 数据库文件 | `app.getPath('userData')/lamp.db` |
| Schema 版本 | `PRAGMA user_version = 19`（常量 `SCHEMA_VERSION`）；高版本数据库拒绝打开，低版本在原地升级后写回版本号 |
| 访问边界 | 仅主进程访问数据库；渲染进程通过 `window.api` / IPC 获取 DTO，不直接接触数据库或文件 |
| 数据模型 | 4 张表：`notes` 为灵感便签，`projects` 为任务项目，`tasks` 为个人任务，`app_preferences` 为本机键值偏好 |

### 1.1 文件位置（跨平台）

数据库路径统一由 `app.getPath('userData')` 拼接 `lamp.db`，不使用硬编码路径分隔符；Windows 与 macOS 的差异仅由 Electron 解析：

| 系统 | 数据库文件 |
| --- | --- |
| macOS | `~/Library/Application Support/lamp/lamp.db` |
| Windows | `%APPDATA%\lamp\lamp.db`（即 `C:\Users\<用户名>\AppData\Roaming\lamp\lamp.db`） |
| Linux | `~/.config/lamp/lamp.db` |

数据库运行在 WAL 模式下，运行期间同目录会出现 `lamp.db-wal`、`lamp.db-shm` 两个伴随文件，正常退出时执行 `PRAGMA wal_checkpoint(TRUNCATE)` 并关闭连接。

### 1.2 实体关系

项目与任务为一对多关系；便签和偏好保持独立：

```text
notes            (0..n) 灵感便签，独立存在，不归属任何父实体
projects         (1..n) 有序任务项目，始终至少保留一个自动维护的默认项目
tasks            (0..n) 个人任务，活动任务归属一个现存项目；软删除后保留项目归属以支持连同项目恢复
app_preferences  (0..n) 键值对
```

### 1.3 连接 PRAGMA 配置

每次打开数据库连接时按顺序执行：

| PRAGMA | 值 | 作用 |
| --- | --- | --- |
| `journal_mode` | `WAL` | 写前日志，提升写入可靠性并允许崩溃恢复 |
| `synchronous` | `NORMAL` | WAL 下的推荐同步级别，兼顾性能与掉电安全 |
| `foreign_keys` | `ON` | 保持与历史库一致的连接语义 |
| `busy_timeout` | `5000`（毫秒） | 锁等待超时，避免短暂占用直接报错 |
| `user_version` | `19` | 记录 Schema 版本 |

## 2. 表结构

通用约定：

- **主键/外键 ID**：`TEXT`，UUIDv7 字符串（时间有序，由 `src/shared/utils/uuid7.ts` 生成）。
- **时间字段**：`TEXT`，ISO-8601 UTC 字符串（如 `2026-12-18T13:38:55.000Z`），由 `nowIso()` 生成；排序直接按字符串比较。
- **布尔字段**：`INTEGER`，`0` = 否、`1` = 是，带 `CHECK (x IN (0, 1))` 约束。
- **枚举字段**：`TEXT` / `INTEGER`，由数据库 `CHECK` 与应用层守卫共同约束，例如 `tasks.status` 与 `tasks.priority`。
- **TEXT 无长度约束**：长度上限由应用层校验（`src/shared/types/note.ts` 与 `src/shared/types/task.ts` 常量）保证，数据库不重复设置 `CHECK(length(...))`。

### 2.1 `notes`（灵感便签）

独立表，不归属任何剧本或父实体；按 `pinned` 倒序、`created_at` 倒序读取（置顶在前，其余最新在前）。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 便签 ID（UUIDv7） |
| `content` | TEXT | 否 | `''` | `NOT NULL` | 便签原文，可为空（Markdown 或纯文本），应用层上限 10000 字符（`NOTE_CONTENT_MAX_LENGTH`） |
| `height` | INTEGER | 否 | `200` | `NOT NULL`，`CHECK (height > 0)` | 卡片高度（像素），应用层限制在 120–720（`NOTE_HEIGHT_MIN` / `NOTE_HEIGHT_MAX`） |
| `pinned` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (pinned IN (0, 1))` | 是否置顶，置顶便签排在最前且边框使用主题色 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |

索引：主键 `id`。列数偏好（2/3/4 列）属于纯渲染层偏好，保存在 `localStorage` 的 `lamp:inspiration-columns`。

### 2.2 `projects`（任务项目）

项目的 `position` 是侧栏顺序的唯一来源；“置顶”会把目标项目移动到首位并重排其余项目的 `position`。`name` 为空字符串是自动维护的默认项目的保留标记，渲染层按当前界面语言显示“默认项目”或 “Default project”。活动项目数量始终至少为 1：首次读取且没有活动项目时自动创建默认项目；删除最后一个活动项目时也会立即创建新的默认项目。项目删除采用软删除，隐藏的项目行会保留，供已删除任务恢复时重新启用。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 项目 ID（UUIDv7） |
| `name` | TEXT | 否 | `''` | `NOT NULL` | 项目名称；空字符串仅用于自动维护的默认项目，普通创建和重命名要求非空且不超过 80 字符（`PROJECT_NAME_MAX_LENGTH`） |
| `position` | INTEGER | 否 | `0` | `NOT NULL` | 侧栏升序位置；置顶和删除后由主进程连续重排 |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601） |
| `deleted_at` | TEXT | 是 | `NULL` | — | 软删除时间（ISO-8601 UTC）；非空项目不进入侧栏，其任务仍在「已删除任务」中保留项目归属 |

索引：主键 `id`。活动项目列表按 `(position ASC, created_at ASC, id ASC)` 读取。

### 2.3 `tasks`（个人任务）

任务通过可空的 `project_id` 归属项目；活动任务始终指向现有活动项目。按 `created_at` 正序装载，列表服务再按「状态分组顺序 + 组内创建时间倒序」排序（`done` 按完成时间、`canceled` 按更新时间倒序）。`deleted_at` 非空的任务不进入活动列表，而是按删除时间倒序出现在设置页的「已删除任务」中。删除项目会同时软删除该项目及其活动任务，但保留任务的 `project_id`；恢复任务时会一并恢复对应项目。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | TEXT | 否 | — | `PRIMARY KEY` | 任务 ID（UUIDv7） |
| `project_id` | TEXT | 是 | `NULL` | — | 所属项目 ID；活动任务由应用层保证指向现有活动项目，项目软删除后归档任务仍保留归属 |
| `title` | TEXT | 否 | — | `NOT NULL` | 标题，单行；应用层要求非空且不超过 200 字符（`TASK_TITLE_MAX_LENGTH`） |
| `description` | TEXT | 否 | `''` | `NOT NULL` | Markdown 描述，应用层上限 10000 字符（`TASK_DESCRIPTION_MAX_LENGTH`） |
| `status` | TEXT | 否 | `'todo'` | `NOT NULL`，`CHECK (status IN ('todo', 'in_progress', 'done', 'canceled'))` | 状态；数组顺序 `todo → in_progress → done → canceled` 同时是列表分组顺序 |
| `priority` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (priority IN (0, 1, 2, 3, 4))` | 优先级：`0` 无、`1` 低、`2` 中、`3` 高、`4` 紧急 |
| `starred` | INTEGER | 否 | `0` | `NOT NULL`，`CHECK (starred IN (0, 1))` | 是否星标；星标任务在任务列表中整行高亮 |
| `due_date` | TEXT | 是 | `NULL` | `CHECK (due_date IS NULL OR due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')` | 本地日历截止日期（`YYYY-MM-DD`），不含时间、不做时区换算；循环任务中为当前待完成的发生日期，完成后推进到下一次发生日期 |
| `recurrence` | TEXT | 否 | `'none'` | `NOT NULL`，`CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly'))` | 循环规则：不循环、每天、每周、每月；非 `none` 时要求 `due_date` 非空，清除截止日期时同步重置为 `none`。循环任务保持一行记录，完成当前发生时主进程把 `due_date` 推进到下一次并保持任务未完成；日历把未完成循环任务展开到当前及未来匹配日期，已取消/终态循环任务只出现在 `due_date` 当天。后续日期由 `src/shared/utils/task.ts` 计算（每周按 7 天递推，每月按锚定日对齐并在短月取月末） |
| `recurrence_anchor_day` | INTEGER | 是 | `NULL` | `CHECK (recurrence_anchor_day IS NULL OR recurrence_anchor_day BETWEEN 1 AND 31)` | 每月循环的日号锚点（1–31）；仅在 `recurrence = 'monthly'` 时非空，跨过短月后仍保留原始日号（如 31 日经 2 月 28 日后下一次仍回到 31 日）；其他循环为 `NULL` |
| `completed_at` | TEXT | 是 | `NULL` | — | 进入 `done` 时写入，离开 `done` 时置空（ISO-8601 UTC） |
| `created_at` | TEXT | 否 | — | `NOT NULL` | 创建时间（ISO-8601） |
| `updated_at` | TEXT | 否 | — | `NOT NULL` | 最近更新时间（ISO-8601），任意字段变更都会刷新 |
| `deleted_at` | TEXT | 是 | `NULL` | — | 软删除时间（ISO-8601 UTC）：非空表示任务在「已删除任务」中，活动列表不再返回 |

索引：主键 `id`。任务按状态（全部 / 待办 / 进行中 / 已完成 / 已取消）筛选，并可与紧急、今天到期、星标三个快捷条件叠加；筛选与分组在渲染层基于已加载数据计算，不落库、不额外建索引。筛选偏好保存在 `localStorage` 的 `lamp:tasks-filter` 和 `lamp:tasks-quick-filter`。

### 2.4 `app_preferences`（主进程偏好）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `key` | TEXT | 否 | — | `PRIMARY KEY` | 键名，如 `window.state`、`updates.autoCheck`、`updates.lastCheckedAt`、`app.locale` |
| `value` | TEXT | 否 | — | `NOT NULL` | 字符串值（布尔存 `'true'` / `'false'`，窗口状态存 JSON） |

主题、界面语言、便签列数、任务筛选等纯渲染层偏好保存在 `localStorage` 的 `lamp:` 前缀键中，不进入此表。

### 2.5 完整 DDL

与 `src/main/data/migrations/settings.ts`、`src/main/data/migrations/tasks.ts` 保持一致：

```sql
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

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'done', 'canceled')),
  priority INTEGER NOT NULL DEFAULT 0 CHECK (priority IN (0, 1, 2, 3, 4)),
  starred INTEGER NOT NULL DEFAULT 0 CHECK (starred IN (0, 1)),
  due_date TEXT CHECK (due_date IS NULL OR due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  recurrence TEXT NOT NULL DEFAULT 'none'
    CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly')),
  recurrence_anchor_day INTEGER
    CHECK (recurrence_anchor_day IS NULL OR recurrence_anchor_day BETWEEN 1 AND 31),
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
```

### 2.5 迁移组织方式

项目尚未正式上线，不按版本号拆分迁移文件，而是按领域分类存放在 `src/main/data/migrations/`，每次打开数据库时幂等执行：

| 文件 | 分类 | 内容 |
| --- | --- | --- |
| `settings.ts` | 设置与便签 | `app_preferences`、`notes` |
| `tasks.ts` | 项目与个人任务 | `projects`、`tasks` |
| `index.ts` | 汇总 | 拼接建表与索引 SQL，维护 `SCHEMA_VERSION`、兼容列清单，以及被移除模块的旧表清理语句 |

打开数据库时先执行全部建表语句，再逐列检查并 `ALTER TABLE ADD COLUMN` 补齐 `RECONCILED_COLUMNS`；当 `user_version` 小于 `SCHEMA_VERSION`（19）时先执行 `DROP_LEGACY_TABLES_SQL` 删除已移除模块留下的表，再把旧 `backlog` 任务迁移为 `todo`，然后为已有每月循环任务按 `due_date` 回填 `recurrence_anchor_day`，随后把 `user_version` 写为 19，最后执行索引脚本。版本 16 引入项目与任务的 `project_id`；版本 17 为 `projects` 补充 `deleted_at`，使项目软删除和随任务恢复成为可能；版本 18 为 `tasks` 补充 `recurrence`，已有任务默认 `none`；版本 19 为 `tasks` 补充 `recurrence_anchor_day`，保证每月循环跨短月后不丢失锚定日。首次项目列表读取会创建默认项目。

被删除的历史表（按子表在前的顺序）：`script_ai_edits`、`script_ai_messages`、`script_ai_runs`、`script_ai_compactions`、`script_ai_conversations`、`script_storyboards`、`script_scenes`、`script_character_relations`、`script_characters`、`script_locations`、`script_props`、`script_worldviews`、`script_outlines`、`scripts`、`skills`、`app_profile`、`todos`。升级时会连同这些表里的历史数据一起移除，且不可恢复。其中 `todos` 是预发布阶段遗留的扁平待办表（自增整数主键、无状态字段），结构与新的 `tasks` 表不兼容，因此随升级丢弃而不是迁移。

## 3. 读写与持久化策略

### 3.1 加载

- 首次访问时打开数据库、应用 Schema，然后把偏好、便签、项目与任务读入内存聚合对象（`StoreFile`），本次进程内复用。
- 便签按 `(pinned DESC, created_at DESC, id DESC)` 顺序还原。
- 项目按 `(position ASC, created_at ASC, id ASC)` 顺序还原。
- 任务按 `(created_at ASC, id ASC)` 顺序装载，列表服务再按状态分组顺序与组内时间排序。

### 3.2 写入

- 所有领域服务通过 `LocalStore.update(state => ...)` 在内存聚合对象上做变更，领域校验在变更前完成；校验失败不落库，并把内存恢复为调用前快照。
- 变更完成后在**单个 `BEGIN IMMEDIATE ... COMMIT` 事务**内，清空 `notes` / `tasks` / `projects` / `app_preferences` 四张表再整体重新插入，保证内存与磁盘一致。任务的任何字段变更（含标题、Markdown 描述）都会触发整图重写，因此编辑器在失焦或快捷键保存时写入，不逐键写入。
- 窗口状态这类高频写入走 `setPreference`，只 `INSERT ... ON CONFLICT DO UPDATE` 单行偏好，不重写整库。
- 任一 SQL 失败执行 `ROLLBACK`，内存恢复到变更前快照，并通过 IPC 返回 `STORE_WRITE_FAILED`（携带数据库路径与原因）。
- 每次写入都是同步提交，不再有延迟合并队列；`before-quit` 时 `flush()` 会执行 WAL checkpoint 并关闭连接，保证退出后无未落盘数据与残留 WAL。

### 3.3 删除

- 删除便签直接移除该行并重写整表。
- 删除便签不可恢复，界面在删除非空便签前弹出二次确认。
- 删除任务为软删除：写入 `deleted_at` 并重写整表，任务从活动列表消失但行保留，可在设置页的「已删除任务」中恢复（清空 `deleted_at`）或彻底删除（移除该行）。
- 删除项目会写入项目的 `deleted_at`，同时把该项目下所有活动任务写入 `deleted_at`，并保留任务的 `project_id`，因此这些任务同样出现在「已删除任务」中。恢复其中任一任务时，对应项目会清除 `deleted_at` 并重新出现在侧栏。最后一个活动项目被删除时，同一事务内会创建新的默认项目。
- 彻底删除不可恢复，界面在彻底删除前弹出二次确认；普通删除只会移动任务到「已删除任务」，界面同样二次确认并在文案中说明可恢复。

## 4. 数据库损坏与备份

- 打开数据库、执行 Schema 或校验版本失败时，记录日志，将 `lamp.db`、`lamp.db-wal`、`lamp.db-shm`（存在时）分别改名为 `*.corrupt-<时间戳>`，随后重建空库。
- 备份数据库时应在应用关闭后复制 `lamp.db`（若存在 `-wal` 文件需一并复制，或先正常退出完成 checkpoint）。

## 5. 内存聚合对象到表的映射

| 内存结构（`StoreFile`） | 数据库位置 |
| --- | --- |
| `version: 1`（仅结构字段，不落库） | — |
| `preferences` | `app_preferences`（键值对） |
| `notes[]` | `notes` |
| `projects[]` | `projects` |
| `tasks[]` | `tasks` |
