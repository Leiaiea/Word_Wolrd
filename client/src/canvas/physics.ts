import type { Particle } from "shared/types";
import { ARCHETYPE_DEFAULTS, inferWeatherSubType } from "shared/archetypeDefaults";
import { getModeById, type ModePhysics } from "shared/dreamModes";

// 简易噪声：多频率正弦波叠加
function noise(x: number, y: number, t: number): number {
  return (
    Math.sin(x * 1.3 + t * 0.7) * 0.5 +
    Math.sin(y * 2.1 - t * 0.5) * 0.3 +
    Math.sin((x + y) * 0.9 + t * 1.1) * 0.2
  );
}

// 每个粒子的独立噪声 offset
function particleNoiseOffset(id: string): { x: number; y: number } {
  let hashX = 0;
  let hashY = 0;
  for (let i = 0; i < id.length; i++) {
    hashX = (hashX * 31 + id.charCodeAt(i)) % 9973;
    hashY = (hashY * 37 + id.charCodeAt(i) * 7) % 9973;
  }
  return { x: hashX / 9973, y: hashY / 9973 };
}

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 7.1 基础行为层：根据 archetype 计算基础运动位移
 * 返回 { dx, dy } 归一化位移
 */
export function computeBaseBehavior(p: Particle, dt: number, t: number): { dx: number; dy: number } {
  switch (p.archetype) {
    case "weather":
      return weatherBehavior(p, dt, t);
    case "place":
      return placeBehavior(p, dt, t);
    case "object":
      return objectBehavior(p, dt, t);
    case "memory":
      return memoryBehavior(p, dt, t);
    case "emotion":
      return emotionBehavior(p, dt, t);
    case "thought":
      return thoughtBehavior(p, dt, t);
    default:
      return { dx: 0, dy: 0 };
  }
}

// A. 天气类
function weatherBehavior(p: Particle, dt: number, t: number): { dx: number; dy: number } {
  const sub = inferWeatherSubType(p.text);

  if (sub === "cloud") {
    // 云：水平缓慢漂移，限定上半区域
    const windSpeed = 0.02;
    const dx = windSpeed * dt;
    const dy = Math.sin(t + p.position.x * 5) * 0.0008;
    // 限定 y 在 0.05-0.35
    const newY = clamp(p.position.y + dy, 0.05, 0.35);
    return { dx, dy: newY - p.position.y };
  }

  if (sub === "rain") {
    // 雨：垂直下落，到底部循环
    const gravity = 0.15;
    const dy = gravity * dt;
    let newY = p.position.y + dy;
    let dx = 0;
    if (newY > 0.98) {
      // 落地消散，顶部重生
      newY = 0.02 + Math.random() * 0.1;
      dx = (Math.random() - 0.5) * 0.1; // 顶部随机水平偏移
    }
    return { dx, dy: newY - p.position.y };
  }

  if (sub === "wind") {
    // 风：高速横向扰动
    const dx = Math.sin(t * 3 + p.position.y * 10) * 0.01 * dt * 60;
    const dy = Math.sin(t * 2) * 0.0005;
    return { dx, dy };
  }

  // 其他天气：普通漂移
  const offset = particleNoiseOffset(p.id);
  return {
    dx: noise(offset.x * 10, offset.y * 10, t * 0.3) * 0.0005,
    dy: noise(offset.x * 10 + 5, offset.y * 10 + 5, t * 0.3) * 0.0005,
  };
}

// B. 地点类：记忆呼吸感
function placeBehavior(p: Particle, dt: number, t: number): { dx: number; dy: number } {
  // 极慢正弦晃动
  const dx = Math.sin(t * 0.1 + p.position.x * 3) * 0.0003;
  const dy = Math.cos(t * 0.15 + p.position.y * 3) * 0.0003;
  return { dx, dy };
}

// C. 物体类：能量驱动噪声漂移
function objectBehavior(p: Particle, dt: number, t: number): { dx: number; dy: number } {
  const offset = particleNoiseOffset(p.id);
  const mobility = p.physics.mobility * (0.3 + p.energy * 0.7);
  const strength = 0.0008 * mobility;
  return {
    dx: noise(offset.x * 10, offset.y * 10, t * 0.3) * strength,
    dy: noise(offset.x * 10 + 5, offset.y * 10 + 5, t * 0.3) * strength,
  };
}

// D. 记忆类：不稳定出现/消失 + 回响（回响由生命周期层处理，这里只做漂移）
function memoryBehavior(p: Particle, dt: number, t: number): { dx: number; dy: number } {
  const offset = particleNoiseOffset(p.id);
  const strength = 0.0006 * (0.4 + p.energy * 0.6);
  // 记忆类有更强的垂直漂移倾向（像浮起来）
  return {
    dx: noise(offset.x * 10, offset.y * 10, t * 0.4) * strength,
    dy: noise(offset.x * 10 + 5, offset.y * 10 + 5, t * 0.4) * strength - 0.0001,
  };
}

// E. 情绪类：依附性，基础行为是缓慢游荡（引力在语义引力层处理）
function emotionBehavior(p: Particle, dt: number, t: number): { dx: number; dy: number } {
  const offset = particleNoiseOffset(p.id);
  const strength = 0.0003;
  return {
    dx: noise(offset.x * 10, offset.y * 10, t * 0.2) * strength,
    dy: noise(offset.x * 10 + 5, offset.y * 10 + 5, t * 0.2) * strength,
  };
}

// F. 思绪类：17.4 Wander——追随 semantic_neighbor 而非向中心吸引
// 没有邻居时退回中心吸引
function thoughtBehavior(p: Particle, dt: number, t: number): { dx: number; dy: number } {
  // 有语义邻居时：随机选一个追随（用 t 作为周期切换目标）
  if (p.semantic_neighbors && p.semantic_neighbors.length > 0) {
    // 用粒子 id + 时间生成稳定但缓慢变化的目标索引
    let hash = 0;
    for (let i = 0; i < p.id.length; i++) {
      hash = (hash * 31 + p.id.charCodeAt(i)) % 9973;
    }
    const period = Math.floor(t / 8 + hash / 100); // 每 8 秒换一个邻居
    const targetIdx = period % p.semantic_neighbors.length;
    // 注意：这里只能算出文本，实际位置需要 semanticGravity 层处理
    // 这里返回一个轻微的"寻找"位移（向随机方向缓慢探索）
    const phase = (hash / 9973) * Math.PI * 2;
    const dx = Math.cos(t * 0.3 + phase) * 0.0003;
    const dy = Math.sin(t * 0.3 + phase) * 0.0003;
    return { dx, dy };
  }

  // 无邻居时：向中心缓慢吸引（原行为）
  const centerX = 0.5;
  const centerY = 0.5;
  const dx = (centerX - p.position.x) * 0.0002;
  const dy = (centerY - p.position.y) * 0.0002;
  return { dx, dy };
}

/**
 * 7.2 语义引力层：相关词之间的吸引力
 * 返回对 velocity 的修正
 */
export function computeSemanticGravity(p: Particle, allParticles: Particle[]): { ax: number; ay: number } {
  if (!p.semantic_neighbors || p.semantic_neighbors.length === 0) {
    return { ax: 0, ay: 0 };
  }

  let ax = 0;
  let ay = 0;
  const radius = p.dream.associationRadius;

  for (const other of allParticles) {
    if (other.id === p.id) continue;
    // 检查是否是语义邻居
    if (!p.semantic_neighbors.includes(other.text)) continue;

    const dx = other.position.x - p.position.x;
    const dy = other.position.y - p.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > radius || dist < 0.001) continue;

    // 引力随距离衰减，距离越近引力越弱（避免重叠）
    const force = (1 - dist / radius) * 0.0003;
    ax += (dx / dist) * force;
    ay += (dy / dist) * force;
  }

  return { ax, ay };
}

/**
 * 7.3 梦境扰动层：noise field 按 archetype 敏感度应用
 */
export function computeNoiseDisturbance(p: Particle, t: number): { dx: number; dy: number } {
  const defaults = ARCHETYPE_DEFAULTS[p.archetype];
  const sensitivity = defaults.noiseSensitivity;
  if (sensitivity < 0.01) return { dx: 0, dy: 0 };

  const offset = particleNoiseOffset(p.id);
  const strength = 0.0004 * sensitivity * p.physics.drift;
  return {
    dx: noise(offset.x * 10 + 20, offset.y * 10 + 20, t * 0.5) * strength,
    dy: noise(offset.x * 10 + 25, offset.y * 10 + 25, t * 0.5) * strength,
  };
}

/**
 * 17.3 Bond 引力层：已建立 bond 的粒子之间的持久弱引力
 * 区别于 semanticGravity：
 *   - 不随距离衰减（只要 bond 存在就有引力）
 *   - 强度更弱（维持关系，不会吸到重叠）
 *   - 双向作用
 * 受 modePhysics.bondStrength 影响
 */
export function computeBondAttraction(p: Particle, allParticles: Particle[], modeId: string): { ax: number; ay: number } {
  if (!p.bonds || p.bonds.length === 0) return { ax: 0, ay: 0 };

  // 模式物理参数（由调用方传入，支持独立 store）
  const modePhysics = getModeById(modeId).physics;

  let ax = 0;
  let ay = 0;
  const BOND_FORCE = 0.0004 * modePhysics.bondStrength; // 基础值 * 模式倍率（bond 罕见，引力需肉眼可见）
  const EQUILIBRIUM = 0.12; // 平衡距离：低于此转为斥力避免两词重叠
  const SYNC_FORCE = BOND_FORCE * 3; // 同步力：拉向 bond 对的质心，让两个词一起漂移

  for (const other of allParticles) {
    if (other.id === p.id) continue;
    if (!p.bonds.includes(other.id)) continue;

    const dx = other.position.x - p.position.x;
    const dy = other.position.y - p.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // 太远时不加引力（超过半径 3 倍）；太近跳过避免除零
    if (dist > 0.3 || dist < 0.001) continue;

    // 距离调节：近 → 斥力，远 → 引力（维持平衡距离，防止重叠）
    if (dist < EQUILIBRIUM) {
      const repel = ((EQUILIBRIUM - dist) / EQUILIBRIUM) * 5;
      ax -= (dx / dist) * BOND_FORCE * repel;
      ay -= (dy / dist) * BOND_FORCE * repel;
    } else {
      ax += (dx / dist) * BOND_FORCE;
      ay += (dy / dist) * BOND_FORCE;
    }

    // 同步运动：拉向 bond 对的质心
    // 质心 = 两者中点。把中点作为弱吸引目标 → 两词围绕共同质心运动
    // 效果：一个词被 noise 推开，另一个被质心引力拉着跟上 → 同步漂移
    const midX = (p.position.x + other.position.x) / 2;
    const midY = (p.position.y + other.position.y) / 2;
    const toMidX = midX - p.position.x;
    const toMidY = midY - p.position.y;
    ax += toMidX * SYNC_FORCE;
    ay += toMidY * SYNC_FORCE;
  }

  return { ax, ay };
}
