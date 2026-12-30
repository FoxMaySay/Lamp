/**
 * Simplified Chinese messages: the schema source every other locale must satisfy.
 */

const zhCN = {
  app: {
    name: 'Quill',
  },
  header: {
    pending: '{count} 项待办',
  },
  filters: {
    label: '任务筛选',
    all: '全部',
    active: '待办',
    completed: '已完成',
  },
  add: {
    label: '新任务标题',
    placeholder: '添加任务，回车保存',
    action: '添加',
    empty: '任务标题不能为空',
  },
  list: {
    label: '任务列表',
    loading: '正在加载任务…',
  },
  todo: {
    markComplete: '标记“{title}”为已完成',
    markActive: '标记“{title}”为待办',
    rename: '重命名任务：{title}',
    delete: '删除任务：{title}',
    editLabel: '任务标题',
  },
  empty: {
    firstTitle: '还没有任务',
    firstDescription: '任务只保存在这台电脑，离线也能用。',
    firstAction: '添加第一项任务',
    activeTitle: '没有待办任务',
    activeDescription: '切回“全部”看看，或添加新任务。',
    completedTitle: '没有已完成任务',
    completedDescription: '完成任务后会出现在这里。',
    viewAll: '查看全部',
  },
  errors: {
    load: '任务加载失败，请重试。',
    add: '任务添加失败，内容已保留，请重试。',
    rename: '任务重命名失败，内容已保留，请重试。',
    toggle: '任务状态更新失败，请重试。',
    delete: '任务删除失败，请重试。',
    retry: '重试',
  },
  deleteDialog: {
    title: '删除任务？',
    description: '「{title}」将被永久删除，此操作无法撤销。',
    cancel: '取消',
    confirm: '删除',
  },
  settings: {
    title: '设置',
    open: '打开设置',
    back: '返回任务',
    appearance: '外观',
    theme: '主题',
    themeDescription: '选择界面外观。',
    themeDark: '深色',
    themeLight: '浅色',
    language: '语言',
    interfaceLanguage: '界面语言',
    languageDescription: '选择应用文案使用的语言。',
    languageZh: '简体中文',
    languageEn: 'English',
  },
}

export type MessageSchema = typeof zhCN

export default zhCN
