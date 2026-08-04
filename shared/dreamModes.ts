import type { DreamMood } from "./types";

// 模式物理参数：从梦境框架.md 提取的核心维度
// 这些参数影响本地物理引擎和生命周期行为
export interface ModePhysics {
  timeDilation: number; // 时间流速倍率（影响 age 增长）
  decayRate: number; // 能量衰减率（负值=生长）
  mutationRate: number; // 变异概率倍率
  resurrectionChance: number; // 消散后复苏概率
  bondStrength: number; // bond 引力强度倍率
  bondRange: number; // bond 形成范围倍率
  replicationChance: number; // 繁殖概率倍率
  noiseLevel: number; // 噪声扰动倍率
}

export interface DreamModeConfig {
  id: string; // "healing" | "nightmare" | ...
  label: string; // 中文显示名："治愈梦"
  description: string; // 一句话描述，选择界面展示
  mood: DreamMood; // 该模式的默认氛围
  promptSection: string; // 追加到 system prompt 的风格引导段落
  wordBank: string[]; // 联想词库示例（8-15个词），LLM 生成时参考
  coreLaw: string; // 模式核心法则——最高优先级的风格锚点
  physics: ModePhysics; // 物理参数
}

export const DREAM_MODES: DreamModeConfig[] = [
  {
    id: "melancholy",
    label: "忧郁梦",
    description: "雨、旧物、未完成的等待",
    mood: { calm: 0.5, nostalgia: 0.6, strangeness: 0.2, instability: 0.3 },
    promptSection: `这个梦是忧郁的。词偏向：雨、旧物、等待、消失、余温。
情绪基调：淡淡的失落，不是悲痛。安静地接受。`,
    coreLaw: "所有消亡都是休眠，所有距离都是渴望的度量，所有旧物都在缓慢地寻找归处。",
    physics: {
      timeDilation: 2.5,
      decayRate: 0.08,
      mutationRate: 0.05,
      resurrectionChance: 0.35,
      bondStrength: 0.4,
      bondRange: 1.0,
      replicationChance: 0.3,
      noiseLevel: 0.6,
    },
    wordBank: ["雨", "旧物", "等待", "消失", "余温", "空", "褪色", "远处"],
  },
  {
    id: "healing",
    label: "治愈梦",
    description: "温暖、光、回归、安全",
    mood: { calm: 0.8, nostalgia: 0.4, strangeness: 0.1, instability: 0.1 },
    promptSection: `这个梦是治愈的。词偏向：温暖、光、回归、安全、柔和。
情绪基调：被包裹的安全感，温柔的回归。`,
    coreLaw: "一切伤口都会愈合，一切下落都会上升，一切分离都会以另一种形式重逢。",
    physics: {
      timeDilation: 0.5,
      decayRate: -0.1, // 生长
      mutationRate: 0.1,
      resurrectionChance: 0.95,
      bondStrength: 0.8,
      bondRange: 1.3,
      replicationChance: 1.2,
      noiseLevel: 0.3,
    },
    wordBank: ["温暖", "光", "回归", "安全", "柔和", "晨曦", "家", "安静"],
  },
  {
    id: "fantasy",
    label: "奇幻梦",
    description: "魔法、变形、不可能的事物",
    mood: { calm: 0.4, nostalgia: 0.2, strangeness: 0.8, instability: 0.4 },
    promptSection: `这个梦是奇幻的。词偏向：魔法、变形、不可能的组合、奇异的生物。
情绪基调：惊奇大于恐惧，不可思议的邂逅。`,
    coreLaw: "规则存在就是为了被打破，相信即看见，怀疑即消失。",
    physics: {
      timeDilation: 1.0,
      decayRate: 0.0,
      mutationRate: 0.6,
      resurrectionChance: 0.8,
      bondStrength: 0.6,
      bondRange: 0.8,
      replicationChance: 0.6,
      noiseLevel: 1.2,
    },
    wordBank: [
      "魔法",
      "变形",
      "飞行",
      "水晶",
      "不存在的颜色",
      "会说话的树",
      "颠倒",
      "星尘",
    ],
  },
  {
    id: "cosmos",
    label: "宇宙梦",
    description: "星辰、深渊、孤独的尺度",
    mood: { calm: 0.6, nostalgia: 0.3, strangeness: 0.6, instability: 0.2 },
    promptSection: `这个梦是宇宙的。词偏向：星辰、深渊、无尽的距离、孤独的尺度、引力。
情绪基调：渺小与壮丽并存，安静的敬畏。`,
    coreLaw: "尺度是幻觉，距离是折叠，你是星系也是尘埃，一切同时存在。",
    physics: {
      timeDilation: 0.1,
      decayRate: 0.0,
      mutationRate: 0.3,
      resurrectionChance: 0.0,
      bondStrength: 0.1,
      bondRange: 2.0,
      replicationChance: 0.2,
      noiseLevel: 0.8,
    },
    wordBank: ["星辰", "深渊", "轨道", "光年", "引力", "虚无", "星云", "永恒"],
  },
  {
    id: "childhood",
    label: "童年梦",
    description: "旧时光、夏天、那些人",
    mood: { calm: 0.6, nostalgia: 0.9, strangeness: 0.2, instability: 0.2 },
    promptSection: `这个梦是童年的。词偏向：旧时光、夏天、学校、那些人、旧物。
情绪基调：温暖中带着距离感，回不去的美好。`,
    coreLaw: "家具是活的，床下是另一个世界，大人看不见你，你可以飞如果你相信。",
    physics: {
      timeDilation: 0.8,
      decayRate: -0.2, // 生长
      mutationRate: 0.2,
      resurrectionChance: 0.9,
      bondStrength: 0.9,
      bondRange: 0.7,
      replicationChance: 1.0,
      noiseLevel: 0.7,
    },
    wordBank: ["夏天", "操场", "蝉鸣", "旧校服", "回家的路", "那年", "纸船", "黄昏"],
  },
  {
    id: "absurd",
    label: "荒诞梦",
    description: "错位、不合逻辑、奇特",
    mood: { calm: 0.2, nostalgia: 0.2, strangeness: 0.9, instability: 0.6 },
    promptSection: `这个梦是荒诞的。词偏向：错位、不合逻辑的组合、荒谬的情境。
情绪基调：困惑大于恐惧，逻辑失效的奇异感。`,
    coreLaw: "原因在结果之后，鱼在天上飞，你在吃椅子，椅子在吃你，这很正常。",
    physics: {
      timeDilation: 1.5,
      decayRate: 0.5,
      mutationRate: 0.9,
      resurrectionChance: 0.5,
      bondStrength: 0.2,
      bondRange: 0.5,
      replicationChance: 0.4,
      noiseLevel: 1.5,
    },
    wordBank: [
      "倒流的河",
      "会飞的石头",
      "没有脸的人",
      "颠倒",
      "错位",
      "不可能",
      "又对又错",
      "第三个方向",
    ],
  },
  {
    id: "nightmare",
    label: "噩梦",
    description: "追逐、黑暗、无法逃离",
    mood: { calm: 0.1, nostalgia: 0.1, strangeness: 0.5, instability: 0.8 },
    promptSection: `这个梦是噩梦。词偏向：追逐、黑暗、无法逃离、坠落、窥视。
情绪基调：恐惧与无力感，被什么追着跑。`,
    coreLaw: "空间在缩小，重力在增加，逃跑让你更近，静止让你消失，恐惧是唯一的真实。",
    physics: {
      timeDilation: 0.3,
      decayRate: 0.5,
      mutationRate: 0.3,
      resurrectionChance: 0.05,
      bondStrength: 0.9,
      bondRange: 1.5,
      replicationChance: 0.2,
      noiseLevel: 1.0,
    },
    wordBank: ["追逐", "黑暗", "坠落", "窥视", "逃不掉", "深处", "影子", "喘不过气"],
  },
  {
    id: "sweet",
    label: "美梦",
    description: "花、光、温柔的相遇",
    mood: { calm: 0.7, nostalgia: 0.3, strangeness: 0.3, instability: 0.1 },
    promptSection: `这个梦是美梦。词偏向：花、光、温柔的相遇、飞翔、美好。
情绪基调：轻盈的喜悦，美好的邂逅。`,
    coreLaw: "一切完美，一切轻盈，一切共振，你不需要做任何事，完美会找到你。",
    physics: {
      timeDilation: 0.1,
      decayRate: -0.3, // 生长
      mutationRate: 0.0,
      resurrectionChance: 1.0,
      bondStrength: 1.0,
      bondRange: 1.5,
      replicationChance: 1.5,
      noiseLevel: 0.2,
    },
    wordBank: ["花", "光", "飞翔", "相遇", "温柔", "春天", "微笑", "明亮"],
  },
];

export const DEFAULT_MODE_ID = "melancholy";

export function getModeById(id: string): DreamModeConfig {
  return DREAM_MODES.find((m) => m.id === id) || DREAM_MODES[0];
}
