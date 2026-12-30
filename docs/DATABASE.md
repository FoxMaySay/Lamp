# 数据库架构

> 本文描述 lamp 本地持久化层（SQLite）的存储位置、连接配置、表结构、字段属性、索引及读写策略。实现代码见 `src/main/data/migrations/` 与 `src/main/data/store.ts`。

## 1. 总体设计

| 项 | 说明 |
| --- | --- |
| 存储引擎 | SQLite，通过 Electron 内置 Node 的原生模块 `node:sqlite`（`DatabaseSync`）访问 |
| 原生依赖 | 无。不引入 `better-sqlite3` 等需按平台重编译的第三方原生模块 |
| 数据库文件 | `app.getPath('userData')/lamp.db` |
| Schema 版本 | `PRAGMA user_version = 11`（常量 `SCHEMA_VERSION`）；高版本数据库拒绝打开，低版本在原地升级后写回版本号 |
| 访问边界 | 仅主进程访问数据库；渲染进程通过 `window.api` / IPC 获取 DTO，不直接接触数据库或文件 |
| 数据模型 | 3 张表：`notes` 为灵感便签，`app_profile` 为单行创作者资料，`app_preferences` 为本机键值偏好 |

### 1.1 文件位置（跨平台）

数据库路径统一由 `app.getPath('userData')` 拼接 `lamp.db`，不使用硬编码路径分隔符；Windows 与 macOS 的差异仅由 Electron 解析：

| 系统 | 数据库文件 |
| --- | --- |
| macOS | `~/Library/Application Support/lamp/lamp.db` |
| Windows | `%APPDATA%\lamp\lamp.db`（即 `C:\Users\<用户名>\AppData\Roaming\lamp\lamp.db`） |
| Linux | `~/.config/lamp/lamp.db` |

数据库运行在 WAL 模式下，运行期间同目录会出现 `lamp.db-wal`、`lamp.db-shm` 两个伴随文件，正常退出时执行 `PRAGMA wal_checkpoint(TRUNCATE)` 并关闭连接。

### 1.2 实体关系

三张表互不引用：

```text
notes            (0..n) 灵感便签，独立存在，不归属任何父实体
app_profile      (0..1) 单行表，id 固定为 1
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
| `user_version` | `11` | 记录 Schema 版本 |

## 2. 表结构

通用约定：

- **主键/外键 ID**：`TEXT`，UUIDv7 字符串（时间有序，由 `src/shared/utils/uuid7.ts` 生成）。
- **时间字段**：`TEXT`，ISO-8601 UTC 字符串（如 `2026-12-18T13:38:55.000Z`），由 `nowIso()` 生成；排序直接按字符串比较。
- **布尔字段**：`INTEGER`，`0` = 否、`1` = 是，带 `CHECK (x IN (0, 1))` 约束。
- **TEXT 无长度约束**：长度上限由应用层校验（`src/shared/types/note.ts`、`src/shared/types/settings.ts` 常量）保证，数据库不重复设置 `CHECK(length(...))`。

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

### 2.2 `app_profile`（本机创作者资料）

单行表（`id = 1`），无记录等价于默认空资料；头像为渲染层裁剪后的 `image/jpeg` Data URL（上限 400000 字符）。

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `id` | INTEGER | 否 | — | `PRIMARY KEY`，`CHECK (id = 1)` | 固定为 1 |
| `nickname` | TEXT | 否 | `''` | `NOT NULL` | 笔名，应用层必填，上限 16 字符 |
| `signature` | TEXT | 否 | `''` | `NOT NULL` | 创作签名，上限 60 字符 |
| `genre` | TEXT | 否 | `'short_drama'` | `NOT NULL` | 常用题材，取值见 `PROFILE_GENRES` |
| `avatar` | TEXT | 否 | `''` | `NOT NULL` | 头像 Data URL，空串表示无头像 |
| `updated_at` | TEXT | 是 | `NULL` | — | 最近保存时间（ISO-8601） |

### 2.3 `app_preferences`（主进程偏好）

| 字段 | 类型 | 可空 | 默认值 | 约束 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `key` | TEXT | 否 | — | `PRIMARY KEY` | 键名，如 `window.state`、`updates.autoCheck`、`updates.lastCheckedAt`、`app.locale` |
| `value` | TEXT | 否 | — | `NOT NULL` | 字符串值（布尔存 `'true'` / `'false'`，窗口状态存 JSON） |

主题、界面语言、便签列数等纯渲染层偏好保存在 `localStorage` 的 `lamp:` 前缀键中，不进入此表。

### 2.4 完整 DDL

与 `src/main/data/migrations/settings.ts` 保持一致：

```sql
CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_profile (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  nickname TEXT NOT NULL DEFAULT '',
  signature TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT 'short_drama',
  avatar TEXT NOT NULL DEFAULT '',
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  height INTEGER NOT NULL DEFAULT 200 CHECK (height > 0),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

### 2.5 迁移组织方式

项目尚未正式上线，不按版本号拆分迁移文件，而是按领域分类存放在 `src/main/data/migrations/`，每次打开数据库时幂等执行：

| 文件 | 分类 | 内容 |
| --- | --- | --- |
| `settings.ts` | 设置与便签 | `app_preferences`、`app_profile`、`notes` |
| `index.ts` | 汇总 | 拼接建表与索引 SQL，维护 `SCHEMA_VERSION`、兼容列清单，以及被移除模块的旧表清理语句 |

打开数据库时先执行全部建表语句，再逐列检查并 `ALTER TABLE ADD COLUMN` 补齐 `RECONCILED_COLUMNS`；当 `user_version` 小于 `SCHEMA_VERSION`（11）时先执行 `DROP_LEGACY_TABLES_SQL` 删除已移除模块留下的表，随后把 `user_version` 写为 11，最后执行索引脚本。

被删除的历史表（按子表在前的顺序）：`script_ai_edits`、`script_ai_messages`、`script_ai_runs`、`script_ai_compactions`、`script_ai_conversations`、`script_storyboards`、`script_scenes`、`script_character_relations`、`script_characters`、`script_locations`、`script_props`、`script_worldviews`、`script_outlines`、`scripts`、`skills`。升级时会连同这些表里的历史数据一起移除，且不可恢复。

## 3. 读写与持久化策略

### 3.1 加载

- 首次访问时打开数据库、应用 Schema，然后把资料、偏好与便签读入内存聚合对象（`StoreFile`），本次进程内复用。
- 便签按 `(pinned DESC, created_at DESC, id DESC)` 顺序还原。

### 3.2 写入

- 所有领域服务通过 `LocalStore.update(state => ...)` 在内存聚合对象上做变更，领域校验在变更前完成；校验失败不落库，并把内存恢复为调用前快照。
- 变更完成后在**单个 `BEGIN IMMEDIATE ... COMMIT` 事务**内，清空 `notes` / `app_profile` / `app_preferences` 三张表再整体重新插入，保证内存与磁盘一致。
- 窗口状态这类高频写入走 `setPreference`，只 `INSERT ... ON CONFLICT DO UPDATE` 单行偏好，不重写整库。
- 任一 SQL 失败执行 `ROLLBACK`，内存恢复到变更前快照，并通过 IPC 返回 `STORE_WRITE_FAILED`（携带数据库路径与原因）。
- 每次写入都是同步提交，不再有延迟合并队列；`before-quit` 时 `flush()` 会执行 WAL checkpoint 并关闭连接，保证退出后无未落盘数据与残留 WAL。

### 3.3 删除

- 删除便签直接移除该行并重写整表。
- 删除便签不可恢复，界面在删除非空便签前弹出二次确认。

## 4. 数据库损坏与备份

- 打开数据库、执行 Schema 或校验版本失败时，记录日志，将 `lamp.db`、`lamp.db-wal`、`lamp.db-shm`（存在时）分别改名为 `*.corrupt-<时间戳>`，随后重建空库。
- 备份数据库时应在应用关闭后复制 `lamp.db`（若存在 `-wal` 文件需一并复制，或先正常退出完成 checkpoint）。

## 5. 内存聚合对象到表的映射

| 内存结构（`StoreFile`） | 数据库位置 |
| --- | --- |
| `version: 1`（仅结构字段，不落库） | SQLite `PRAGMA user_version`（固定为 11） |
| `profile` | `app_profile`（单行 `id = 1`，无记录时为 `null`） |
| `preferences` | `app_preferences`（键值对） |
| `notes[]` | `notes` |
