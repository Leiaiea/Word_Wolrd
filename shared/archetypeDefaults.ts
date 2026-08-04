import type { Archetype, Physics, Dream, DreamMood } from "./types";

// 各 archetype 的默认 physics + dream 属性
// 参考 概念设计.md 7.1 和 7.3
export const ARCHETYPE_DEFAULTS: Record<
  Archetype,
  {
    physics: Physics;
    dream: Dream;
    // 7.3 noise 影响比例
    noiseSensitivity: number;
  }
> = {
  weather: {
    physics: { mobility: 0.9, gravity: 0, anchor: 0.1, drift: 1.0 },
    dream: { ambiguity: 0.3, transformationRate: 0.2, associationRadius: 0.15 },
    noiseSensitivity: 1.0,
  },
  place: {
    physics: { mobility: 0.05, gravity: 0, anchor: 0.95, drift: 0.1 },
    dream: { ambiguity: 0.4, transformationRate: 0.1, associationRadius: 0.2 },
    noiseSensitivity: 0.1,
  },
  object: {
    physics: { mobility: 0.4, gravity: 0.1, anchor: 0.3, drift: 0.5 },
    dream: { ambiguity: 0.5, transformationRate: 0.3, associationRadius: 0.18 },
    noiseSensitivity: 0.5,
  },
  memory: {
    physics: { mobility: 0.5, gravity: 0, anchor: 0.2, drift: 0.6 },
    dream: { ambiguity: 0.9, transformationRate: 0.7, associationRadius: 0.25 },
    noiseSensitivity: 0.5,
  },
  emotion: {
    physics: { mobility: 0.3, gravity: 0, anchor: 0.1, drift: 0.4 },
    dream: { ambiguity: 0.6, transformationRate: 0.4, associationRadius: 0.3 },
    noiseSensitivity: 0.3,
  },
  thought: {
    physics: { mobility: 0.15, gravity: 0, anchor: 0.5, drift: 0.2 },
    dream: { ambiguity: 0.8, transformationRate: 0.5, associationRadius: 0.2 },
    noiseSensitivity: 0.2,
  },
};

// 天气类子类型判断（用于 7.1 基础行为层差异化）
export type WeatherSubType = "cloud" | "rain" | "wind" | "other";

// 简单关键词规则：用于本地快速判断 weather 子类型
// LLM 推断 archetype 时可一并返回 weatherSubType，但本地兜底用关键词
const CLOUD_KEYWORDS = ["云", "雾", "烟", "尘"];
const RAIN_KEYWORDS = ["雨", "雪", "泪", "滴"];
const WIND_KEYWORDS = ["风", "气", "息", "吹"];

export function inferWeatherSubType(text: string): WeatherSubType {
  if (CLOUD_KEYWORDS.some((k) => text.includes(k))) return "cloud";
  if (RAIN_KEYWORDS.some((k) => text.includes(k))) return "rain";
  if (WIND_KEYWORDS.some((k) => text.includes(k))) return "wind";
  return "other";
}

// 创建粒子时的默认属性
export function createParticleDefaults(archetype: Archetype) {
  const defaults = ARCHETYPE_DEFAULTS[archetype];
  return {
    archetype,
    physics: { ...defaults.physics },
    dream: { ...defaults.dream },
  };
}

// 默认梦境氛围（16.9 Dream State）
export const DEFAULT_DREAM_MOOD: DreamMood = {
  calm: 0.6,
  nostalgia: 0.3,
  strangeness: 0.2,
  instability: 0.2,
};
