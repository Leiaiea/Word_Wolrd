// 前后端共享类型契约

// 6 种语义身份：决定粒子遵循什么样的梦境物理
export type Archetype =
  | "weather" // 云、雨、风——有自己的天气动力学
  | "place" // 老房子、树——梦境锚点
  | "object" // 门、拖鞋——可漂移的固体
  | "memory" // 小时候、纸船——幽灵般的不稳定存在
  | "emotion" // 等待、期待——依附性存在
  | "thought"; // 什么时候长大？——未完成的心理活动

export interface Physics {
  mobility: number; // 移动倾向：0=完全固定，1=自由漂移
  gravity: number; // 垂直运动倾向：0=无，1=强烈下落
  anchor: number; // 位置稳定性：0=游荡，1=锚定
  drift: number; // 随机扰动敏感度
}

export interface Dream {
  ambiguity: number; // 模糊度：越高越容易变形
  transformationRate: number; // 变形速率
  associationRadius: number; // 语义引力作用范围
}

// 全局梦境氛围：影响物理、生命周期、LLM 生成（16.9 Dream State）
export interface DreamMood {
  calm: number; // 0-1，平静度——高则漂移柔和、变化慢
  nostalgia: number; // 0-1，怀旧度——高则 memory echo 增强
  strangeness: number; // 0-1，陌生度——高则噪声扰动增强
  instability: number; // 0-1，不稳定度——高则变形/融合/消散更频繁
}

export interface Particle {
  id: string;
  text: string;

  // 语义身份：决定它遵循什么样的梦境物理
  archetype: Archetype;

  // 位置
  position: { x: number; y: number }; // 0-1 归一化世界坐标
  velocity: { x: number; y: number };

  // 生命状态
  energy: number; // 0-1，影响大小、清晰度、活跃程度
  age: number; // 存活时间（秒）

  // 物理属性（由 archetype 决定初始值，但会被梦境扰动改变）
  physics: Physics;

  // 梦属性
  dream: Dream;

  // 语义关系
  emotion: string[];
  semantic_neighbors: string[];

  // 前端动画状态
  animating?: boolean;
  animation?: AnimationState;
  targetPosition?: { x: number; y: number };
  _bbox?: { x: number; y: number; w: number; h: number };
  // 标记：新种子（未被 LLM 处理过 archetype）
  fresh?: boolean;
  // memory 类回响：记录上次复制时间
  lastEcho?: number;
  // thought 类旋转角度
  rotation?: number;
  // 梦境压力：累积到阈值时触发变形（0-1），由 age+关联+情绪+用户关注驱动
  dream_pressure?: number;
  // 潜在意义：变形时参考的语义核心（如"门"→["等待","入口","离开"]）
  latent_meaning?: string[];
  // 象征层：集体原型意义（如"门"→["选择","离开","秘密"]）（16.8）
  // 让 object 类能漂移到抽象意义，而非永远只是物理对象
  symbolic?: string[];
  // 17.3 社会关系：已建立 bond 的粒子 id 列表
  // bond = 持久弱引力 + 视觉连线，不消耗双方（区别于 merge）
  bonds?: string[];
}

export type AnimationType =
  | "spawn"
  | "transform"
  | "remove"
  | "move"
  | "merge";

export interface AnimationState {
  type: AnimationType;
  progress: number; // 0-1
  duration: number; // ms
  startTime: number;
  // transform: 旧文本 → 新文本
  fromText?: string;
  toText?: string;
  // remove: 分解碎片
  fragments?: string[];
  // move: 目标位置
  targetPos?: { x: number; y: number };
  // merge: 合并伙伴 id 和结果文本
  partnerId?: string;
  resultText?: string;
}

export interface MutationInstructions {
  keep?: string[];
  transform?: { from: string; to: string }[];
  spawn?: { text: string; emotion: string[]; near?: string }[];
  remove?: { text: string; fragments: string[] }[];
  move?: { word: string; toward: string }[];
  merge?: { words: [string, string]; result: string; emotion: string[] }[];
  archetype_assignments?: {
    text: string;
    archetype: Archetype;
    semantic_neighbors?: string[];
    latent_meaning?: string[];
    symbolic?: string[];
  }[];
  // LLM 可以微调梦境氛围（增量，-0.2 到 +0.2）
  dream_state_update?: Partial<DreamMood>;
}

export interface Thought {
  text: string;
  timestamp: number;
  type: "global" | "local";
}

export interface ForgottenTrace {
  text: string;
  fragments: string[];
  emotion: string[];
  influence: number; // 0-1，随时间衰减
  forgotten_at: number;
}

// SSE 推送的事件
export interface MutationEvent {
  source: "global" | "local" | "tick";
  instructions: MutationInstructions;
  climate: string[];
  mood: DreamMood;
  timestamp: number;
  requestId?: string; // 关联念头队列（tick 事件没有）
  failed?: boolean; // 标记该请求失败
}

// REST 请求体
export interface DisturbRequest {
  thought: string;
  // 前端当前粒子状态（用于同步后端语义场，避免前后端状态不一致）
  particles?: Particle[];
}

export interface SeedRequest {
  text: string;
  x: number;
  y: number;
}

export interface SeedResponse {
  ok: boolean;
  particleId: string;
}
