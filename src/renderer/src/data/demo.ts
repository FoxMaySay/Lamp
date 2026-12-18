/**
 * Sample content for the studio walkthrough.
 *
 * Nothing here comes from a model: every block rendered from this file must carry the sample
 * marker, otherwise it reads as a real generation result.
 */

export interface EpisodeBeat {
  no: number
  title: string
  beat: string
  hook: string
}

export interface HookItem {
  id: string
  type: string
  episode: string
  text: string
}

export interface CharacterProfile {
  id: string
  name: string
  role: string
  age: string
  tagline: string
  bio: string
}

export interface DialogueLine {
  speaker: string
  line: string
}

export interface ScriptDraft {
  id: string
  title: string
  synopsis: string
  genre: string
  episodes: number
  updatedAt: string
  status: 'draft' | 'ready'
}

export const genreOptions = ['都市逆袭', '悬疑推理', '古装权谋', '甜宠日常'] as const

export const toneOptions = ['爽感优先', '反转密集', '治愈克制', '电影质感'] as const

export const episodeOptions = [12, 24, 40, 60] as const

export const synopsisExamples = [
  '被合伙人踢出局的程序员，用一款失败的记账 App 反向收购了老东家。',
  '殡仪馆化妆师能听见死者最后一句遗言，她开始替他们讨债。',
  '假千金回到乡下，发现全村的狗都认识她。',
] as const

export const episodeBeats: EpisodeBeat[] = [
  {
    no: 1,
    title: '裁员现场的重逢',
    beat: '林默在全员会上被前合伙人当众羞辱，签字走人。',
    hook: '散会后他掏出一款早已下架的记账 App，账号余额跳出七位数。',
  },
  {
    no: 2,
    title: '一百万个沉默账户',
    beat: '苏晚做尽调时发现，这款 App 的真实日活是一场没人知道的奇迹。',
    hook: '她调出后台的最后一秒日志：有人在上线前夜，手动改了一个字段。',
  },
  {
    no: 3,
    title: '反向尽调',
    beat: '林默约见老东家的技术负责人，用三年前的代码复现了当年的宕机。',
    hook: '对方认出那段代码的作者不是林默，而是已经“离职”的另一个人。',
  },
  {
    no: 4,
    title: '董事会上的一票',
    beat: '周启明提出拆分出售，林默以投资人身份首次坐上董事会。',
    hook: '表决前五分钟，律师递来一份股权代持协议。',
  },
  {
    no: 5,
    title: '收购要约',
    beat: '两家同时出价，苏晚被迫在旧关系和估值之间二选一。',
    hook: '林默给出的条件里，包含一条所有人都没料到的员工条款。',
  },
  {
    no: 6,
    title: '最后一票',
    beat: '董事会最终表决，周启明拿出林默当年签的竞业协议。',
    hook: '林默笑了：那份协议的签字日期，比他入职还早三天。',
  },
]

export const hookItems: HookItem[] = [
  {
    id: 'hook-open',
    type: '开场钩',
    episode: '第 1 集',
    text: '被扫地出门的第十分钟，他手机里跳出一条七位数的到账提醒。',
  },
  {
    id: 'hook-reveal',
    type: '反转钩',
    episode: '第 3 集',
    text: '他复现的宕机代码，作者签名是另一个“已经离职”的人。',
  },
  {
    id: 'hook-emotion',
    type: '情绪钩',
    episode: '第 5 集',
    text: '她把估值翻了三倍，却只问了一句：员工条款里的名字，是不是我。',
  },
  {
    id: 'hook-suspense',
    type: '悬念钩',
    episode: '第 6 集',
    text: '竞业协议的签字日期，比他的入职时间还早三天。',
  },
]

export const characters: CharacterProfile[] = [
  {
    id: 'char-linmo',
    name: '林默',
    role: '男主 · 前技术合伙人',
    age: '28 岁',
    tagline: '沉默的人，账算得最清楚',
    bio: '被踢出自己写的产品后没有辩解，只带走了一台旧笔记本。擅长用数据说话，情绪全部藏在语速里。',
  },
  {
    id: 'char-suwan',
    name: '苏晚',
    role: '女主 · 早期投资人',
    age: '26 岁',
    tagline: '只信数字，不信人',
    bio: '看穿了所有人，唯独没看懂林默为什么放弃期权。她的每一次让步，都记在一张看不见的表上。',
  },
  {
    id: 'char-zhou',
    name: '周启明',
    role: '反派 · 老东家 CEO',
    age: '45 岁',
    tagline: '规则是他写的',
    bio: '擅长把掠夺说成战略。他最大的错觉，是自己真的比林默更懂那款产品。',
  },
]

export const dialogueSample: DialogueLine[] = [
  { speaker: '周启明', line: '小默，公司不是你一个人的作品，是所有人的生意。' },
  { speaker: '林默', line: '您说得对，所以我把它做成了生意才回来。' },
  { speaker: '苏晚', line: '你知道这一票投下去，你连退路都没有了。' },
  { speaker: '林默', line: '我从来就没打算退。退路是留给还需要解释的人的。' },
]

export const drafts: ScriptDraft[] = [
  {
    id: 'draft-1',
    title: '逆流而上',
    synopsis: '被合伙人踢出局的程序员，用一款失败的记账 App 反向收购了老东家。',
    genre: '都市逆袭',
    episodes: 24,
    updatedAt: '今天 14:26',
    status: 'ready',
  },
  {
    id: 'draft-2',
    title: '最后一句话',
    synopsis: '殡仪馆化妆师能听见死者最后一句遗言，她开始替他们讨债。',
    genre: '悬疑推理',
    episodes: 24,
    updatedAt: '昨天 21:04',
    status: 'draft',
  },
  {
    id: 'draft-3',
    title: '假千金回村记',
    synopsis: '假千金回到乡下，发现全村的狗都认识她。',
    genre: '甜宠日常',
    episodes: 12,
    updatedAt: '12 月 15 日',
    status: 'ready',
  },
  {
    id: 'draft-4',
    title: '长安十二个时辰以后',
    synopsis: '守城小吏在宵禁后多巡了一刻钟，撞见本该已死的太子。',
    genre: '古装权谋',
    episodes: 40,
    updatedAt: '12 月 11 日',
    status: 'draft',
  },
  {
    id: 'draft-5',
    title: '甲方永远是对的',
    synopsis: '广告公司乙方实习生，用一份烂方案救回了甲方即将倒闭的品牌。',
    genre: '都市逆袭',
    episodes: 24,
    updatedAt: '12 月 08 日',
    status: 'draft',
  },
]

export const generationSteps = [
  '拆解一句话梗概',
  '搭出整季骨架',
  '为每集埋钩子',
  '补写人物小传',
] as const

export const studioTips = [
  '一句话里最好同时有“身份 + 反常动作”，模型更容易拆出冲突。',
  '先定钩子再定剧情：每集结尾那句台词，通常决定这一集能不能留住人。',
  '人物小传里写一条“他绝对不会做的事”，比写十条性格标签更有用。',
] as const
