/**
 * Simplified Chinese messages: the schema source every other locale must satisfy.
 */

const zhCN = {
  app: {
    tagline: '本地待办清单',
  },
  empty: {
    title: '还没有任务',
    description: '任务会保存在本机，离线也能使用。',
  },
}

export type MessageSchema = typeof zhCN

export default zhCN
