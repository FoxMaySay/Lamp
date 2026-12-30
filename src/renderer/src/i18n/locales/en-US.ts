/**
 * English messages; `satisfies MessageSchema` keeps keys and types aligned with zh-CN.
 */

import type { MessageSchema } from './zh-CN'

const enUS = {
  app: {
    tagline: 'Local todo list',
  },
  empty: {
    title: 'No tasks yet',
    description: 'Tasks stay on this computer and work offline.',
  },
} satisfies MessageSchema

export default enUS
