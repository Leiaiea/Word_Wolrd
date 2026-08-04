import { useDreamStore, genEffectId, type Effect } from "../stores/dreamStore";
import type { Particle, Archetype } from "shared/types";
import { createParticleDefaults } from "shared/archetypeDefaults";

// 点击空白处的涟漪效果
export function spawnRipple(x: number, y: number) {
  const effect: Effect = {
    id: genEffectId(),
    type: "ripple",
    x,
    y,
    startTime: performance.now(),
    duration: 800,
  };
  useDreamStore.getState().addEffect(effect);
}

// 种子词生成时的光点
export function spawnSparkle(x: number, y: number) {
  const effect: Effect = {
    id: genEffectId(),
    type: "sparkle",
    x,
    y,
    startTime: performance.now(),
    duration: 600,
  };
  useDreamStore.getState().addEffect(effect);
}

// 全局念头提交时：所有粒子轻微震颤
export function triggerTremor() {
  const { particles, updateParticle } = useDreamStore.getState();
  for (const p of particles) {
    const jitter = {
      x: (Math.random() - 0.5) * 0.002,
      y: (Math.random() - 0.5) * 0.002,
    };
    updateParticle(p.id, {
      position: {
        x: Math.max(0, Math.min(1, p.position.x + jitter.x)),
        y: Math.max(0, Math.min(1, p.position.y + jitter.y)),
      },
    });
  }
}

// 本地兜底 archetype 推断（用户输入时立即创建粒子，不等 LLM）
// LLM 会在后续 tick 中修正
const WEATHER_KEYWORDS = ["云", "雨", "风", "雾", "雪", "雷", "晴"];
const PLACE_KEYWORDS = ["房子", "屋", "树", "桥", "路", "门", "窗", "墙", "塔", "庙"];
const EMOTION_KEYWORDS = ["等待", "期待", "想念", "害怕", "希望", "孤独", "寂寞", "想念", "忧愁", "欢喜"];
const THOUGHT_KEYWORDS = ["？", "?", "什么", "为什么", "怎么", "何时", "是否"];

export function inferArchetypeLocal(text: string): Archetype {
  if (THOUGHT_KEYWORDS.some((k) => text.includes(k))) return "thought";
  if (WEATHER_KEYWORDS.some((k) => text.includes(k))) return "weather";
  if (PLACE_KEYWORDS.some((k) => text.includes(k))) return "place";
  if (EMOTION_KEYWORDS.some((k) => text.includes(k))) return "emotion";
  // 默认为 memory（梦境中的意象最常见）
  return "memory";
}

// 创建种子粒子（画面内输入）
export function createSeedParticle(
  text: string,
  worldX: number,
  worldY: number
): Particle {
  const archetype = inferArchetypeLocal(text);
  const defaults = createParticleDefaults(archetype);
  return {
    id: `seed_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    text,
    archetype,
    position: {
      x: Math.max(0, Math.min(1, worldX)),
      y: Math.max(0, Math.min(1, worldY)),
    },
    velocity: { x: 0, y: 0 },
    energy: 1.0,
    age: 0,
    physics: defaults.physics,
    dream: defaults.dream,
    emotion: [],
    semantic_neighbors: [],
    fresh: true,
    animating: true,
    animation: {
      type: "spawn",
      progress: 0,
      duration: 500,
      startTime: performance.now(),
    },
  };
}
