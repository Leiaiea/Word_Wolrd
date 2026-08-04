import type { Particle, Archetype, DreamMood } from "shared/types";
import { createParticleDefaults } from "shared/archetypeDefaults";
import { genParticleId } from "../stores/dreamStore";
import { getModeById, type ModePhysics } from "shared/dreamModes";

// 本地变形词库已移除（方案 A）：变形只从 LLM 提供的上下文信息中涌现
// 没有 latent_meaning/symbolic/semantic_neighbors 的粒子不变形，等 LLM 填充后再变
// 但模式词库作为最后兜底：候选池为空时从当前模式 wordBank 选

// 消散碎片生成：把词拆成字或相关碎片
function generateFragments(text: string): string[] {
  if (text.length <= 1) return [text];
  if (text.length === 2) return [text[0], text[1]];
  // 取首尾字 + 一个中间字
  return [text[0], text[Math.floor(text.length / 2)], text[text.length - 1]];
}

// 消散检查：age 超阈值 + 概率触发（instability 降低阈值）
export function checkForgettingOpportunity(
  p: Particle,
  mood: DreamMood
): { id: string; fragments: string[] } | null {
  // instability 越高，能量阈值越高（更容易消散）
  const energyThreshold = 0.15 + mood.instability * 0.1;
  const ageThreshold = 45 - mood.instability * 15;

  // 能量低于阈值的老粒子开始消散
  if (p.energy < energyThreshold && p.age > ageThreshold) {
    return { id: p.id, fragments: generateFragments(p.text) };
  }

  // age 超过阈值有概率消散（instability 提高概率）
  const forgetAge = 90 - mood.instability * 30;
  const forgetProb = 0.02 * (1 + mood.instability);
  if (p.age > forgetAge && Math.random() < forgetProb) {
    return { id: p.id, fragments: generateFragments(p.text) };
  }

  // memory 类有概率自然消散（不稳定存在）
  if (p.archetype === "memory" && p.age > 30 && Math.random() < 0.005) {
    return { id: p.id, fragments: generateFragments(p.text) };
  }

  return null;
}

// 17.4 Replicate：本地繁殖
// 高能量 + calm 高时概率性复制自身（带小偏移，能量降低）
// 让生态自我维持，减少 LLM 依赖
// 只对 weather/place/object 类生效（自然类和物体类能繁殖，memory/emotion/thought 不能）
// 受 modePhysics.replicationChance 影响
export function checkReplicateOpportunity(
  p: Particle,
  mood: DreamMood,
  modePhysics: ModePhysics
): { parentId: string; offset: { x: number; y: number } } | null {
  // 只对自然类和物体类生效
  if (p.archetype !== "weather" && p.archetype !== "place" && p.archetype !== "object") return null;

  // fresh 粒子不繁殖（等 LLM 填充）
  if (p.fresh) return null;

  // 能量必须高
  if (p.energy < 0.7) return null;

  // calm 越高，繁殖概率越高（0.001-0.004），再乘以模式倍率
  const replicateProb = 0.001 * mood.calm * 4 * modePhysics.replicationChance;
  if (Math.random() >= replicateProb) return null;

  const offset = {
    x: (Math.random() - 0.5) * 0.1,
    y: (Math.random() - 0.5) * 0.1,
  };

  return { parentId: p.id, offset };
}

// 17.5 Split：联想分裂
// 高压粒子从 latent_meaning/symbolic 中释放一个相关概念作为新粒子
// 这是梦境联想的核心——"门"压力高了会自己生出"入口"
// 阈值比 mutation 高（0.9 vs 0.6-0.8），且必须有上下文信息
// 与 mutation 互斥：split 优先，split 不触发时才检查 mutation
export function checkSplitOpportunity(
  p: Particle,
  mood: DreamMood
): { parentId: string; newText: string; offset: { x: number; y: number } } | null {
  // fresh 粒子不分裂（LLM 还没填充上下文）
  if (p.fresh) return null;

  const pressure = p.dream_pressure ?? 0;
  // split 阈值比 mutation 高（0.85-0.95）
  const threshold = 0.95 - mood.instability * 0.1;
  if (pressure < threshold) return null;

  // 必须有上下文信息（split 是联想，不是无中生有）
  const candidates = [
    ...(p.latent_meaning || []),
    ...(p.symbolic || []),
  ].filter((t) => t !== p.text && t.length > 0);

  if (candidates.length === 0) return null;

  const newText = candidates[Math.floor(Math.random() * candidates.length)];
  const offset = {
    x: (Math.random() - 0.5) * 0.08,
    y: (Math.random() - 0.5) * 0.08,
  };

  return { parentId: p.id, newText, offset };
}

// 变形检查：压力驱动而非随机概率（16.5）
// 压力由 animationEngine 每帧累积，达到阈值时触发变形
// instability 降低变形阈值（更容易触发）
// 方案 A+C：fresh 粒子不变形（等 LLM 填充）；无上下文信息不变形
export function checkMutationOpportunity(
  p: Particle,
  mood: DreamMood,
  modeId: string
): { id: string; newText: string } | null {
  // C: fresh 粒子不变形——LLM 还没填充 archetype/latent_meaning，变形会产出无意义词
  if (p.fresh) return null;

  const pressure = p.dream_pressure ?? 0;
  // instability 越高，阈值越低（0.6-0.8）
  const threshold = 0.8 - mood.instability * 0.2;
  if (pressure < threshold) return null;

  // 压力达到阈值，触发变形
  // 候选池：latent_meaning + symbolic + semantic_neighbors
  const candidates = [
    ...(p.latent_meaning || []),
    ...(p.symbolic || []),
    ...(p.semantic_neighbors || []),
  ].filter((t) => t !== p.text && t.length > 0);

  if (candidates.length > 0) {
    const newText = candidates[Math.floor(Math.random() * candidates.length)];
    return { id: p.id, newText };
  }

  // 最后兜底：从当前模式词库选（保证模式风格始终影响本地变化）
  const mode = getModeById(modeId);
  const modeCandidates = mode.wordBank.filter((t) => t !== p.text);
  if (modeCandidates.length > 0) {
    const newText = modeCandidates[Math.floor(Math.random() * modeCandidates.length)];
    return { id: p.id, newText };
  }

  return null;
}

// 17.3 Bond：社会关系追踪
// 记录两个粒子靠近的持续时间（秒），达到阈值后建立 bond
// key 格式："id1|id2"（id1 < id2 保证唯一）
const bondProximity = new Map<string, number>();
const BOND_FORM_THRESHOLD = 2; // 靠近 2 秒建立 bond
const BOND_BREAK_DISTANCE_MULT = 2.5; // 距离超过 associationRadius * 2.5 时开始倒计时断裂
const BOND_BREAK_THRESHOLD = 4; // 远离 4 秒断裂 bond

function bondKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

// Bond 检查：语义邻居靠近 → 建立 bond；远离 → 断裂 bond
// 受 modePhysics.bondRange 影响（范围倍率）
export function checkBondOpportunity(
  particles: Particle[],
  dt: number,
  mood: DreamMood,
  modePhysics: ModePhysics
): {
  formed: { id1: string; id2: string }[];
  broken: { id1: string; id2: string }[];
} {
  const formed: { id1: string; id2: string }[] = [];
  const broken: { id1: string; id2: string }[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < particles.length; i++) {
    const p1 = particles[i];
    if (p1.animation) continue;

    for (let j = i + 1; j < particles.length; j++) {
      const p2 = particles[j];
      if (p2.animation) continue;

      // 必须是语义邻居（双向检查）
      const isNeighbor =
        (p1.semantic_neighbors?.includes(p2.text) ||
          p2.semantic_neighbors?.includes(p1.text)) &&
        p1.text !== p2.text;
      if (!isNeighbor) continue;

      const key = bondKey(p1.id, p2.id);
      seen.add(key);

      const dx = p1.position.x - p2.position.x;
      const dy = p1.position.y - p2.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const radius = Math.min(
        p1.dream.associationRadius,
        p2.dream.associationRadius
      ) * modePhysics.bondRange; // 模式调制范围

      const alreadyBonded =
        p1.bonds?.includes(p2.id) && p2.bonds?.includes(p1.id);

      if (dist < radius * 0.4) {
        // 靠近：增加 proximity 计时
        const prev = bondProximity.get(key) ?? 0;
        const next = Math.min(BOND_BREAK_THRESHOLD + 1, prev + dt);
        bondProximity.set(key, next);

        // 达到阈值且未 bond → 建立
        if (!alreadyBonded && next >= BOND_FORM_THRESHOLD) {
          formed.push({ id1: p1.id, id2: p2.id });
        }
      } else if (dist > radius * BOND_BREAK_DISTANCE_MULT) {
        // 远离：减少 proximity 计时（可负）
        const prev = bondProximity.get(key) ?? 0;
        const next = prev - dt;
        bondProximity.set(key, next);

        // 已 bond 且远离足够久 → 断裂
        if (alreadyBonded && next < -BOND_BREAK_THRESHOLD) {
          broken.push({ id1: p1.id, id2: p2.id });
          bondProximity.delete(key);
        }
      }
      // 中间距离：不改变计时
    }
  }

  // 清理已不存在的粒子对
  for (const key of bondProximity.keys()) {
    if (!seen.has(key)) bondProximity.delete(key);
  }

  return { formed, broken };
}

// 融合检查：两个粒子距离小于 associationRadius 时概率性合并
// instability 提高融合概率
// mergeMode === "llm" 时跳过本地融合，交给 LLM merge 指令处理
export function checkMergeOpportunity(
  particles: Particle[],
  mood: DreamMood,
  mergeMode: "local" | "llm",
  modeId: string
): { id1: string; id2: string; resultText: string }[] {
  // LLM 模式：本地不发起 merge，等 LLM 返回 merge 指令
  if (mergeMode === "llm") return [];

  const merges: { id1: string; id2: string; resultText: string }[] = [];
  const used = new Set<string>();
  // instability 越高，融合概率越高（0.015-0.030）
  const mergeProb = 0.015 * (1 + mood.instability);

  for (let i = 0; i < particles.length; i++) {
    const p1 = particles[i];
    if (used.has(p1.id) || p1.animation) continue;

    for (let j = i + 1; j < particles.length; j++) {
      const p2 = particles[j];
      if (used.has(p2.id) || p2.animation) continue;

      // 方向 B：语义关联的粒子走 bond 路径，不参与 merge
      // 已建立 bond 的粒子对，或互为 semantic_neighbors 的粒子对，跳过
      const alreadyBonded =
        (p1.bonds?.includes(p2.id) && p2.bonds?.includes(p1.id)) ||
        (p1.semantic_neighbors?.includes(p2.text) ||
          p2.semantic_neighbors?.includes(p1.text));
      if (alreadyBonded) continue;

      const dx = p1.position.x - p2.position.x;
      const dy = p1.position.y - p2.position.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // 距离小于两者的 associationRadius 较小值
      const radius = Math.min(p1.dream.associationRadius, p2.dream.associationRadius);
      if (dist < radius * 0.3) {
        // 概率性融合（不是所有靠近的都融合）
        if (Math.random() < mergeProb) {
          const resultText = generateMergeResult(p1, p2, modeId);
          merges.push({ id1: p1.id, id2: p2.id, resultText });
          used.add(p1.id);
          used.add(p2.id);
          break;
        }
      }
    }
  }

  return merges;
}

// 属性迁移修饰词：按 archetype 提供
const ATTRIBUTE_MODIFIERS: Record<Archetype, string[]> = {
  weather: ["潮湿的", "雾中的", "雨后的", "风中的", "阴冷的"],
  place: ["记忆里的", "远处的", "旧旧的", "空荡的"],
  object: ["褪色的", "半开的", "遗落的", "静止的"],
  memory: ["忘记了的", "模糊的", "那年的", "又想起的"],
  emotion: ["沉默的", "不安的", "温柔的", "空"],
  thought: ["未完成的", "说不清的", "也许的"],
};

// 融合结果生成：属性迁移而非语言拼接（16.4）
// 当一方有 symbolic 时，可产生抽象融合
function generateMergeResult(p1: Particle, p2: Particle, modeId: string): string {
  // 优先：从语义邻居或 latent_meaning 中选（与画布上下文相关）
  const allNeighbors = [
    ...(p1.semantic_neighbors || []),
    ...(p2.semantic_neighbors || []),
    ...(p1.latent_meaning || []),
    ...(p2.latent_meaning || []),
  ].filter((n) => n !== p1.text && n !== p2.text);
  if (allNeighbors.length > 0 && Math.random() < 0.4) {
    return allNeighbors[Math.floor(Math.random() * allNeighbors.length)];
  }

  // 如果一方有 symbolic，40% 概率直接用 symbolic 中的词（抽象意义涌现）
  const allSymbolic = [
    ...(p1.symbolic || []),
    ...(p2.symbolic || []),
  ].filter((s) => s !== p1.text && s !== p2.text);
  if (allSymbolic.length > 0 && Math.random() < 0.4) {
    return allSymbolic[Math.floor(Math.random() * allSymbolic.length)];
  }

  // 按 archetype 组合决定融合类型
  const [a1, a2] = [p1.archetype, p2.archetype];
  const set = new Set([a1, a2]);

  // 确定主体（被修饰的词）和修饰来源
  // place/object 作为主体，weather/emotion 作为属性
  let main: Particle, attr: Particle;
  if (set.has("place") || set.has("object")) {
    main = a1 === "place" || a1 === "object" ? p1 : p2;
    attr = main === p1 ? p2 : p1;
  } else if (set.has("memory")) {
    main = a1 === "memory" ? p1 : p2;
    attr = main === p1 ? p2 : p1;
  } else {
    main = p1;
    attr = p2;
  }

  // 生成属性迁移式结果
  const modifiers = ATTRIBUTE_MODIFIERS[attr.archetype];
  const modifier = modifiers[Math.floor(Math.random() * modifiers.length)];

  // 控制长度：主体 ≤4 字时加修饰，否则只用主体
  if (main.text.length <= 4) {
    return `${modifier}${main.text}`;
  }

  // 主体太长时，从邻居选
  if (allNeighbors.length > 0) {
    return allNeighbors[Math.floor(Math.random() * allNeighbors.length)];
  }

  // 最后兜底：从当前模式词库选
  const mode = getModeById(modeId);
  const modeCandidates = mode.wordBank.filter((t) => t !== p1.text && t !== p2.text);
  if (modeCandidates.length > 0) {
    return modeCandidates[Math.floor(Math.random() * modeCandidates.length)];
  }

  // 没有上下文信息时，返回主体本身（不强制产出无意义词）
  return main.text;
}

// memory 回响：扩散而非复制（16.7）
// 记忆不是复制自身，而是扩散到相关概念
// nostalgia 增强 echo 概率
export function checkMemoryEcho(
  particles: Particle[],
  now: number,
  mood: DreamMood,
  modeId: string
): Particle[] {
  const echoes: Particle[] = [];
  // nostalgia 越高，echo 概率越高（0.005-0.015）
  const echoProb = 0.005 * (1 + mood.nostalgia * 2);

  for (const p of particles) {
    if (p.archetype !== "memory") continue;
    if (p.animation) continue;

    // 上次回响超过 30 秒才有机会再次回响
    if (p.lastEcho && now - p.lastEcho < 30000) continue;

    if (Math.random() < echoProb) {
      // 扩散目标：从 semantic_neighbors、latent_meaning、symbolic 中选
      const candidates = [
        ...(p.semantic_neighbors || []),
        ...(p.latent_meaning || []),
        ...(p.symbolic || []),
      ].filter((t) => t !== p.text && t.length > 0);

      // 没有扩散目标时，从当前模式词库选（保证模式风格影响 echo）
      const echoCandidates = candidates.length > 0
        ? candidates
        : getModeById(modeId).wordBank.filter((t) => t !== p.text);

      if (echoCandidates.length === 0) continue;

      const echoText = echoCandidates[Math.floor(Math.random() * echoCandidates.length)];
      const offset = {
        x: (Math.random() - 0.5) * 0.1,
        y: (Math.random() - 0.5) * 0.1,
      };
      const defaults = createParticleDefaults("memory");
      const echo: Particle = {
        id: genParticleId(),
        text: echoText,
        archetype: "memory",
        position: {
          x: Math.max(0.05, Math.min(0.95, p.position.x + offset.x)),
          y: Math.max(0.05, Math.min(0.95, p.position.y + offset.y)),
        },
        velocity: { x: 0, y: 0 },
        energy: p.energy * 0.7, // 回响能量较低
        age: 0,
        physics: defaults.physics,
        dream: defaults.dream,
        emotion: [...p.emotion],
        semantic_neighbors: [],
        fresh: true, // 标记为 fresh，等 LLM 推断 archetype
        animating: true,
        animation: {
          type: "spawn",
          progress: 0,
          duration: 1500,
          startTime: now,
        },
      };
      echoes.push(echo);
      // 标记原粒子已回响
      p.lastEcho = now;
    }
  }

  return echoes;
}
