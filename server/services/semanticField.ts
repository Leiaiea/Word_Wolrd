import type {
  Particle,
  Thought,
  ForgottenTrace,
  MutationInstructions,
  Archetype,
  DreamMood,
} from "shared/types";
import { createParticleDefaults, DEFAULT_DREAM_MOOD } from "shared/archetypeDefaults";
import { getModeById, DEFAULT_MODE_ID } from "shared/dreamModes";

export interface SemanticField {
  particles: Particle[];
  climate: string[];
  recent_thoughts: Thought[];
  forgotten: ForgottenTrace[];
  last_call_at: number;
  session_id: string;
  mood: DreamMood;
  modeId: string;
}

// 初始画布为空——用户输入第一个梦境后才开始生成
// 内存中的会话语义场（MVP 单会话）
let field: SemanticField = {
  particles: [],
  climate: [],
  recent_thoughts: [],
  forgotten: [],
  last_call_at: 0,
  session_id: `session_${Date.now()}`,
  mood: { ...DEFAULT_DREAM_MOOD },
  modeId: DEFAULT_MODE_ID,
};

// 暂停状态：暂停时跳过 LLM 调用和 tick
let paused = false;

export function isPaused(): boolean {
  return paused;
}

export function setPaused(p: boolean) {
  paused = p;
}

export function getSemanticField(): SemanticField {
  return field;
}

// 重置语义场：清空所有粒子、念头、遗忘痕迹、气候、氛围
// 可选 modeId 参数：重置时切换到新模式
export function resetField(modeId?: string) {
  const mode = modeId ? getModeById(modeId) : getModeById(DEFAULT_MODE_ID);
  field = {
    particles: [],
    climate: [],
    recent_thoughts: [],
    forgotten: [],
    last_call_at: 0,
    session_id: `session_${Date.now()}`,
    mood: { ...mode.mood },
    modeId: mode.id,
  };
  paused = false;
}

// 设置梦境模式（切换模式时调用，应用该模式的 mood）
export function setMode(modeId: string) {
  const mode = getModeById(modeId);
  field.modeId = mode.id;
  field.mood = { ...mode.mood };
}

// 获取当前模式 id
export function getModeId(): string {
  return field.modeId;
}

export function addThought(thought: string, type: "global" | "local") {
  field.recent_thoughts.push({
    text: thought,
    timestamp: Date.now(),
    type,
  });
  // 保留最近 5 条
  if (field.recent_thoughts.length > 5) {
    field.recent_thoughts = field.recent_thoughts.slice(-5);
  }
  updateClimate();
}

// 本地兜底 archetype 推断（LLM 会在后续 tick 中修正）
function inferArchetypeLocal(text: string): Archetype {
  const weather = ["云", "雨", "风", "雾", "雪", "雷", "晴"];
  const place = ["房子", "屋", "树", "桥", "路", "门", "窗", "墙", "塔", "庙"];
  const emotion = ["等待", "期待", "想念", "害怕", "希望", "孤独", "寂寞", "忧愁", "欢喜"];
  const thought = ["？", "?", "什么", "为什么", "怎么", "何时", "是否"];
  if (thought.some((k) => text.includes(k))) return "thought";
  if (weather.some((k) => text.includes(k))) return "weather";
  if (place.some((k) => text.includes(k))) return "place";
  if (emotion.some((k) => text.includes(k))) return "emotion";
  return "memory";
}

export function addSeedParticle(text: string, x: number, y: number): string {
  const id = `seed_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const archetype = inferArchetypeLocal(text);
  const defaults = createParticleDefaults(archetype);
  const particle: Particle = {
    id,
    text,
    archetype,
    position: { x, y },
    velocity: { x: 0, y: 0 },
    energy: 1.0,
    age: 0,
    physics: defaults.physics,
    dream: defaults.dream,
    emotion: [],
    semantic_neighbors: [],
    fresh: true,
  };
  field.particles.push(particle);
  return id;
}

export function syncParticlesFromClient(particles: Particle[]) {
  // 前端是 source of truth：前端 animationEngine 运行 lifecycle 层，
  // 会本地变形/消散/融合/回响粒子，后端必须同步才能给 LLM 正确的画布快照
  const clientIds = new Set(particles.map((p) => p.id));

  // 移除后端有但前端没有的（已被前端 lifecycle 消散/融合的）
  field.particles = field.particles.filter((p) => clientIds.has(p.id));

  // 更新/添加后端粒子（同步物理状态，但保留 LLM 语义推断字段以后端为准）
  for (const cp of particles) {
    const existing = field.particles.find((p) => p.id === cp.id);
    if (existing) {
      existing.text = cp.text;
      existing.archetype = cp.archetype;
      existing.position = cp.position;
      existing.energy = cp.energy;
      existing.age = cp.age;
      existing.physics = cp.physics;
      existing.dream = cp.dream;
      existing.emotion = cp.emotion;
      existing.lastEcho = cp.lastEcho;
      existing.dream_pressure = cp.dream_pressure;
      // semantic_neighbors / fresh / latent_meaning / symbolic 是 LLM 语义推断字段
      // 后端 applyInstructions 写入后，不能被前端 sync 覆盖（前端可能还是空值）
      // 只有后端没有值时才从前端取（前端 lifecycle 本地生成的新粒子）
      if (!existing.semantic_neighbors || existing.semantic_neighbors.length === 0) {
        existing.semantic_neighbors = cp.semantic_neighbors;
      }
      if (existing.fresh === undefined) {
        existing.fresh = cp.fresh;
      }
      if (!existing.latent_meaning) {
        existing.latent_meaning = cp.latent_meaning;
      }
      if (!existing.symbolic) {
        existing.symbolic = cp.symbolic;
      }
      existing.bonds = cp.bonds; // bonds 是前端 lifecycle 管理的
    } else {
      // 前端有但后端没有的（前端 lifecycle 本地生成的新粒子），加入后端
      field.particles.push({ ...cp });
    }
  }
}

// 梦境氛围管理（16.9 Dream State）

const MOOD_KEYWORDS: { dim: keyof DreamMood; words: string[]; delta: number }[] = [
  { dim: "nostalgia", words: ["小时候", "记得", "那年", "以前", "过去", "回忆", "从前"], delta: 0.15 },
  { dim: "strangeness", words: ["奇怪", "陌生", "不对", "诡异", "不对劲", "模糊", "看不清"], delta: 0.15 },
  { dim: "instability", words: ["害怕", "不安", "焦虑", "噩梦", "紧张", "慌", "逃"], delta: 0.15 },
  { dim: "calm", words: ["平静", "安静", "温暖", "安心", "舒服", "柔和"], delta: 0.15 },
];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

// 根据用户输入启发式更新氛围
export function updateMoodFromInput(thought: string) {
  for (const rule of MOOD_KEYWORDS) {
    if (rule.words.some((w) => thought.includes(w))) {
      field.mood[rule.dim] = clamp01(field.mood[rule.dim] + rule.delta);
      // 不稳定上升时平静下降
      if (rule.dim === "instability") {
        field.mood.calm = clamp01(field.mood.calm - 0.1);
      }
    }
  }
}

// 氛围缓慢回归默认值（每次 tick 调用）
export function driftMood() {
  const rate = 0.05; // 5%/tick 回归
  (Object.keys(field.mood) as (keyof DreamMood)[]).forEach((key) => {
    const target = DEFAULT_DREAM_MOOD[key];
    field.mood[key] = field.mood[key] + (target - field.mood[key]) * rate;
  });
}

// 更新语义气候：从 particle.emotion 加权统计 + recent_thoughts
function updateClimate() {
  const emotionCount = new Map<string, number>();
  for (const p of field.particles) {
    for (const em of p.emotion) {
      emotionCount.set(em, (emotionCount.get(em) || 0) + p.energy);
    }
  }
  const topEmotions = [...emotionCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([em]) => em);

  const thoughtWords = field.recent_thoughts
    .slice(-2)
    .map((t) => t.text.slice(0, 8));

  field.climate = [...new Set([...topEmotions, ...thoughtWords])].slice(0, 5);
}

// 应用 LLM 返回的变化指令到后端语义场
export function applyInstructions(instructions: MutationInstructions) {
  // transform: 更新后端粒子文本
  if (instructions.transform) {
    for (const t of instructions.transform) {
      const p = field.particles.find((pp) => pp.text === t.from);
      if (p) {
        p.text = t.to;
        p.fresh = false;
      }
    }
  }

  // spawn: 后端添加新粒子
  if (instructions.spawn) {
    for (const s of instructions.spawn) {
      const archetype = inferArchetypeLocal(s.text);
      const defaults = createParticleDefaults(archetype);
      field.particles.push({
        id: `spawn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        text: s.text,
        archetype,
        position: {
          x: 0.1 + Math.random() * 0.8,
          y: 0.1 + Math.random() * 0.8,
        },
        velocity: { x: 0, y: 0 },
        energy: 0.6 + Math.random() * 0.4,
        age: 0,
        physics: defaults.physics,
        dream: defaults.dream,
        emotion: s.emotion,
        semantic_neighbors: [],
        fresh: true,
      });
    }
  }

  // remove: 记录遗忘痕迹
  if (instructions.remove) {
    for (const r of instructions.remove) {
      const p = field.particles.find((pp) => pp.text === r.text);
      if (p) {
        field.forgotten.push({
          text: r.text,
          fragments: r.fragments,
          emotion: p.emotion,
          influence: 1.0,
          forgotten_at: Date.now(),
        });
        field.particles = field.particles.filter((pp) => pp.text !== r.text);
      }
    }
  }

  // merge: 移除旧词，添加融合结果
  if (instructions.merge) {
    for (const m of instructions.merge) {
      field.particles = field.particles.filter(
        (p) => !m.words.includes(p.text)
      );
      const archetype = inferArchetypeLocal(m.result);
      const defaults = createParticleDefaults(archetype);
      field.particles.push({
        id: `merge_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        text: m.result,
        archetype,
        position: {
          x: 0.1 + Math.random() * 0.8,
          y: 0.1 + Math.random() * 0.8,
        },
        velocity: { x: 0, y: 0 },
        energy: 0.8,
        age: 0,
        physics: defaults.physics,
        dream: defaults.dream,
        emotion: m.emotion,
        semantic_neighbors: [],
      });
    }
  }

  // 衰减遗忘痕迹
  field.forgotten = field.forgotten
    .map((f) => ({ ...f, influence: f.influence * 0.95 }))
    .filter((f) => f.influence > 0.05 && Date.now() - f.forgotten_at < 600000);

  // archetype_assignments: LLM 为 fresh 粒子推断 archetype
  if (instructions.archetype_assignments) {
    for (const a of instructions.archetype_assignments) {
      const p = field.particles.find((pp) => pp.text === a.text && pp.fresh);
      if (p) {
        p.archetype = a.archetype;
        const defaults = createParticleDefaults(a.archetype);
        p.physics = defaults.physics;
        p.dream = defaults.dream;
        if (a.semantic_neighbors) {
          p.semantic_neighbors = a.semantic_neighbors;
        }
        if (a.latent_meaning) {
          p.latent_meaning = a.latent_meaning;
        }
        if (a.symbolic) {
          p.symbolic = a.symbolic;
        }
        p.fresh = false;
      }
    }
  }

  // dream_state_update: LLM 微调梦境氛围（增量叠加）
  if (instructions.dream_state_update) {
    const update = instructions.dream_state_update;
    (Object.keys(update) as (keyof DreamMood)[]).forEach((key) => {
      const delta = update[key];
      if (typeof delta === "number") {
        field.mood[key] = clamp01(field.mood[key] + delta);
      }
    });
  }

  // 粒子上限 50：超过时标记最老的待移除
  if (field.particles.length > 50) {
    const sorted = [...field.particles].sort((a, b) => b.age - a.age);
    const toRemove = sorted.slice(50);
    field.particles = field.particles.filter((p) => !toRemove.includes(p));
  }

  updateClimate();
}

// 衰减遗忘痕迹（每次 LLM 调用前调用）
export function decayForgotten() {
  field.forgotten = field.forgotten
    .map((f) => ({ ...f, influence: f.influence * 0.95 }))
    .filter((f) => f.influence > 0.05 && Date.now() - f.forgotten_at < 600000);
}

// 构造 LLM prompt 用的画布快照
export function buildCanvasSnapshot() {
  // 按 energy 排序，最多 30 个
  const sorted = [...field.particles]
    .sort((a, b) => b.energy - a.energy)
    .slice(0, 30);

  // 压缩格式，节省 token
  const particleStrs = sorted.map((p) => {
    const parts = [
      `t:"${p.text}"`,
      `ar:"${p.archetype}"`,
      `e:${p.energy.toFixed(2)}`,
      `a:${Math.floor(p.age)}`,
      `em:[${p.emotion.map((e) => `"${e}"`).join(",")}]`,
      `x:${p.position.x.toFixed(2)}`,
      `y:${p.position.y.toFixed(2)}`,
    ];
    if (p.fresh) parts.push("fresh:true");
    if (p.semantic_neighbors.length > 0) {
      parts.push(`sn:[${p.semantic_neighbors.map((n) => `"${n}"`).join(",")}]`);
    }
    return `{${parts.join(",")}}`;
  });

  const thoughtsStr = field.recent_thoughts
    .map((t) => `"${t.text}"`)
    .join(",");

  const forgottenStr = field.forgotten
    .filter((f) => f.influence > 0.2)
    .map((f) => `{t:"${f.text}",inf:${f.influence.toFixed(2)}}`)
    .join(",");

  return {
    particles: particleStrs.join(",\n"),
    thoughts: thoughtsStr,
    climate: field.climate.join(","),
    forgotten: forgottenStr,
    particleCount: field.particles.length,
    mood: field.mood,
  };
}

export function canCallLLM(): boolean {
  const now = Date.now();
  // 冷却 15 秒
  return now - field.last_call_at > 15000;
}

export function markLLMCalled() {
  field.last_call_at = Date.now();
}

// 每日调用计数（简单实现）
let dailyCount = 0;
let dailyDate = new Date().toDateString();

export function getDailyCount(): number {
  const today = new Date().toDateString();
  if (today !== dailyDate) {
    dailyDate = today;
    dailyCount = 0;
  }
  return dailyCount;
}

export function incrementDailyCount() {
  getDailyCount(); // 触发日期重置
  dailyCount++;
}

export const DAILY_LIMIT = 300;
