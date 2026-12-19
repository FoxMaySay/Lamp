/**
 * Offline writing-skill catalog for short-drama scripts: core skills seeded on first run, extra
 * skills installed from the browse tab inside the project, and templates for the create tab.
 *
 * This is domain content rather than interface copy: it stays in the language of the craft
 * (Chinese) in both locales, the same way script text does.
 */

import type { ScriptAiDefaultSkillId } from '../ai/prompts'
import type { AppLocale } from '../types/app'
import type { SkillCategory, SkillInvocation } from '../types/settings'
import { getScriptAiPrompts } from '../ai/prompts'

export interface SkillCatalogSeed {
  catalogId: string
  name: string
  description: string
  category: SkillCategory
  content: string
  tags: string[]
  isCore: boolean
}

export const CORE_SKILL_SEEDS: SkillCatalogSeed[] = [
  {
    catalogId: 'three-act',
    name: '三幕短剧结构',
    description: '按开场钩子、升级冲突、反转收束拆解单集与整季结构，保证每集都有推进。',
    category: 'structure',
    content: [
      '# 三幕短剧结构',
      '',
      '## 第一幕：钩子（前 15%）',
      '- 开场 30 秒内抛出核心冲突或反常处境，不做背景铺陈。',
      '- 交代主角的欲望与阻力，让观众知道“他想要什么、谁在拦他”。',
      '',
      '## 第二幕：升级（中间 60%）',
      '- 每 1-2 场安排一次代价升级：关系恶化、秘密泄露、筹码被夺。',
      '- 中点必须出现一次方向反转，让主角从被动挨打转为主动出击。',
      '',
      '## 第三幕：收束（后 25%）',
      '- 危机推到最大后，用前面埋过的伏笔完成反转或爽点兑现。',
      '- 留一个指向下一集的悬而未决的问题，避免情绪一次性泄完。',
    ].join('\n'),
    tags: ['结构', '单集', '整季'],
    isCore: true,
  },
  {
    catalogId: 'scene-beat',
    name: '场景节拍',
    description: '为每一场戏标出目标、阻碍、转折与钩子四个节拍，防止场次变成流水账。',
    category: 'pacing',
    content: [
      '# 场景节拍',
      '',
      '## 四拍检查',
      '1. 目标：这场戏里主角想要拿到什么具体结果？',
      '2. 阻碍：谁或什么在阻止他？阻碍必须当场出现。',
      '3. 转折：本场结束时的信息或关系与开场不同。',
      '4. 钩子：最后一句台词或最后一个动作把观众推向下一场。',
      '',
      '## 常见问题',
      '- 只有信息交代、没有立场冲突的场次，合并或删除。',
      '- 连续两场承担同一功能时，保留冲突更强的一场。',
    ].join('\n'),
    tags: ['节奏', '场次'],
    isCore: true,
  },
]

export const SKILL_CATALOG_SEEDS: SkillCatalogSeed[] = [
  ...CORE_SKILL_SEEDS,
  {
    catalogId: 'hook-reversal',
    name: '钩子与反转',
    description: '短剧每集结尾的悬念设计与反转回收方法，避免为反转而反转。',
    category: 'structure',
    content: [
      '# 钩子与反转',
      '',
      '## 钩子类型',
      '- 信息差：观众知道而角色不知道，或反过来。',
      '- 倒计时：把决定压进剩余时间里。',
      '- 身份错位：一句话让关系瞬间对调。',
      '',
      '## 反转三条底线',
      '1. 反转需要的线索必须在本集前文出现过至少一次。',
      '2. 反转后人物动机仍然成立，不能只靠新信息硬翻。',
      '3. 反转要改变接下来两场的博弈位置，而不只是制造惊讶。',
    ].join('\n'),
    tags: ['钩子', '反转', '悬念'],
    isCore: false,
  },
  {
    catalogId: 'character-profile',
    name: '人物小传',
    description: '用欲望、恐惧、秘密与口头禅四项为角色立传，让人物在冲突中不跑偏。',
    category: 'character',
    content: [
      '# 人物小传',
      '',
      '## 四要素',
      '- 表层欲望：他在剧情里明确追求的东西。',
      '- 深层恐惧：他最不愿被戳穿的事实。',
      '- 秘密：一旦公开会改变关系走向的信息。',
      '- 说话方式：句长、口头禅、面对上位者时的语气变化。',
      '',
      '## 写法提示',
      '- 每个配角至少写清“想要什么”和“挡了谁的路”。',
      '- 反派也要有可理解的动机，避免纯工具人。',
    ].join('\n'),
    tags: ['人物', '小传'],
    isCore: false,
  },
  {
    catalogId: 'dialogue-polish',
    name: '对白打磨',
    description: '压掉解释性台词，用潜台词和动作链让冲突在对话里直接发生。',
    category: 'dialogue',
    content: [
      '# 对白打磨',
      '',
      '## 三改',
      '1. 删解释：把“因为……所以……”改成立场表态。',
      '2. 加潜台词：台词说一半，另一半由动作或停顿完成。',
      '3. 分阵营：同一件事，不同立场的人用词必须明显不同。',
      '',
      '## 检查',
      '- 遮住角色名，能否仅凭语气读出是谁在说话？',
      '- 每段对白是否推动关系变化，而不是重复上一场结论？',
    ].join('\n'),
    tags: ['对白', '潜台词'],
    isCore: false,
  },
  {
    catalogId: 'storyboard-prompt',
    name: '分镜提示',
    description: '把场次拆成可拍摄的镜头提示：景别、主体动作与情绪落点。',
    category: 'storyboard',
    content: [
      '# 分镜提示',
      '',
      '## 镜头描述顺序',
      '1. 景别：远景 / 全景 / 中景 / 近景 / 特写。',
      '2. 主体与动作：谁在画面里做什么。',
      '3. 情绪落点：这个镜头要让观众感受到什么。',
      '',
      '## 拆分建议',
      '- 一场戏先拆“信息镜头”，再补“情绪镜头”。',
      '- 关键道具和反转台词必须有独立特写镜头。',
    ].join('\n'),
    tags: ['分镜', '镜头'],
    isCore: false,
  },
  {
    catalogId: 'outline-breakdown',
    name: '大纲拆解',
    description: '把故事大纲按集与场拆成可落笔的节拍表，检查主线与副线配比。',
    category: 'outline',
    content: [
      '# 大纲拆解',
      '',
      '## 拆解步骤',
      '1. 先定每集的钩子与结尾悬念，再往回填中间场次。',
      '2. 主线每集至少有两次推进，副线每集至少出现一次。',
      '3. 给每场标注功能：推进 / 关系 / 信息 / 情绪。',
      '',
      '## 自查',
      '- 删掉任一集，主线是否仍然连贯？如果连贯，这一集需要加码。',
    ].join('\n'),
    tags: ['大纲', '节拍表'],
    isCore: false,
  },
  {
    catalogId: 'genre-kit',
    name: '题材套路库',
    description: '常见短剧题材的高频设定与爆点节奏，作为起稿时的参照而非模板照搬。',
    category: 'genre',
    content: [
      '# 题材套路库',
      '',
      '## 常见题材',
      '- 都市逆袭：身份落差 + 当众翻盘 + 代价后置。',
      '- 甜宠：高频互动 + 误会窗口不超过两集。',
      '- 悬疑：每集给一条新线索，同时推翻一条旧判断。',
      '- 古装权谋：每场对话至少两层试探。',
      '',
      '## 使用方式',
      '先选一个主套路，再至少加入一个与套路相悖的人物动机，避免全剧可预测。',
    ].join('\n'),
    tags: ['题材', '套路'],
    isCore: false,
  },
]

export interface SkillTemplateSeed {
  id: string
  name: string
  description: string
  category: SkillCategory
  content: string
}

export const SKILL_TEMPLATES: SkillTemplateSeed[] = SKILL_CATALOG_SEEDS.slice(0, 6).map(seed => ({
  id: seed.catalogId,
  name: seed.name,
  description: seed.description,
  category: seed.category,
  content: seed.content,
}))

export interface AiSkillSeed {
  id: string
  name: string
  description: string
  category: SkillCategory
  content: string
  handle: string
  argumentsHint: string
  aiExposed: boolean
  aiPinned: boolean
  invocation: SkillInvocation
}

const DEFAULT_AI_SKILL_CATEGORIES: Record<ScriptAiDefaultSkillId, SkillCategory> = {
  'continue-scene': 'craft',
  'rewrite-selection': 'dialogue',
  'add-dialogue': 'dialogue',
  'check-format': 'craft',
}

export function getDefaultAiSkillSeeds(locale: AppLocale): AiSkillSeed[] {
  const defaults = getScriptAiPrompts(locale).defaultSkills
  return (Object.keys(defaults) as ScriptAiDefaultSkillId[]).map(id => ({
    id: `ai-default:${id}`,
    name: defaults[id].label,
    description: defaults[id].description,
    category: DEFAULT_AI_SKILL_CATEGORIES[id],
    content: defaults[id].prompt,
    handle: defaults[id].handle,
    argumentsHint: defaults[id].argumentsHint,
    aiExposed: true,
    aiPinned: true,
    invocation: 'both',
  }))
}
