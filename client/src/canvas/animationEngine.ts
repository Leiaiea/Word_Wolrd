import type { Particle, DreamMood } from "shared/types";
import { createParticleDefaults } from "shared/archetypeDefaults";
import { useDreamStore, genParticleId } from "../stores/dreamStore";
import { getModeById, type ModePhysics } from "shared/dreamModes";
import { inferArchetypeLocal } from "../interaction/feedback";
import {
  computeBaseBehavior,
  computeSemanticGravity,
  computeBondAttraction,
  computeNoiseDisturbance,
} from "./physics";
import {
  checkMergeOpportunity,
  checkMutationOpportunity,
  checkForgettingOpportunity,
  checkMemoryEcho,
  checkBondOpportunity,
  checkSplitOpportunity,
  checkReplicateOpportunity,
} from "./lifecycle";

export class AnimationEngine {
  private rafId: number | null = null;
  private lastTime: number = 0;
  private running: boolean = false;
  // 生命周期检查累计时间（不每帧检查，每秒检查一次）
  private lifecycleAccumulator: number = 0;
  private echoAccumulator: number = 0;
  // store 实例（允许 DebugScene 用独立 store，隔离真实画布）
  private store: typeof useDreamStore;

  constructor(store: typeof useDreamStore = useDreamStore) {
    this.store = store;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.loop();
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private loop = () => {
    if (!this.running) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const t = now / 1000;

    const state = this.store.getState();

    // 暂停时：跳过所有物理和生命周期更新，只保持 rAF 循环
    if (state.paused) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }

    const { particles, effects } = state;
    const mood = state.dreamMood;
    const modePhysics = getModeById(state.modeId).physics;
    // 氛围调制参数
    const pressureMult = 0.7 + mood.instability * 0.8;   // 0.7-1.5
    const noiseMult = (0.8 + mood.strangeness * 0.6) * modePhysics.noiseLevel; // 模式调制

    // 四层架构更新
    const updated: Particle[] = [];
    const toRemove: string[] = [];

    for (const p of particles) {
      let np = { ...p };

      // 年龄增长（受模式 timeDilation 影响）
      np.age += dt * modePhysics.timeDilation;

      // 能量随年龄缓慢衰减（受模式 decayRate 影响；负值=生长）
      if (p.age > 30) {
        const decay = 0.003 * modePhysics.decayRate * 10; // 基准 0.003 * 模式倍率
        np.energy = Math.max(0.05, Math.min(1, p.energy - dt * decay));
      }

      // 17.4 Grow：associationRadius 随年龄增长（至上限），能量低时收缩
      // 用 archetype 默认半径作稳定基准，避免每帧复利乘导致指数溢出
      if (!p.animation) {
        const baseRadius = createParticleDefaults(p.archetype).dream.associationRadius;
        const ageGrowth = Math.min(0.05, p.age * 0.001); // 最多 +5%
        const energyFactor = p.energy > 0.3 ? 1 : p.energy / 0.3; // 能量低于0.3时收缩
        np.dream = {
          ...p.dream,
          associationRadius: baseRadius * (1 + ageGrowth) * energyFactor,
        };
      }

      // 梦境压力累积（16.5）：age + 语义关联 + 情绪 + 模糊度
      // 只对非动画粒子累积（动画中的粒子不变形）
      // instability 提高压力累积速率
      if (!p.animation) {
        const currentPressure = p.dream_pressure ?? 0;
        const ageFactor = p.age > 30 ? 0.01 : p.age > 15 ? 0.005 : 0;
        const neighborFactor = (p.semantic_neighbors?.length ?? 0) > 0 ? 0.005 : 0;
        const emotionFactor = (p.emotion?.length ?? 0) > 0 ? 0.003 : 0;
        const ambiguityFactor = p.dream.ambiguity * 0.008;
        np.dream_pressure = Math.min(1, currentPressure + dt * (ageFactor + neighborFactor + emotionFactor + ambiguityFactor) * pressureMult);
      }

      // 动画中的粒子不应用物理（move/merge 动画自己控制位置）
      const isAnimatingMove =
        p.animation?.type === "move" || p.animation?.type === "merge";

      if (!p.animation || p.animation.type === "spawn") {
        // === 1. 基础行为层 ===
        const base = computeBaseBehavior(p, dt, t);

        // === 2. 语义引力层 ===
        const gravity = computeSemanticGravity(p, particles);

        // === 2b. Bond 引力层（17.3 社会关系）===
        const bondForce = computeBondAttraction(p, particles, state.modeId);

        // === 3. 梦境扰动层 ===
        // strangeness 增强噪声扰动
        const noise = computeNoiseDisturbance(p, t);

        // 合成位移
        let newX = p.position.x + base.dx + gravity.ax + bondForce.ax + noise.dx * noiseMult;
        let newY = p.position.y + base.dy + gravity.ay + bondForce.ay + noise.dy * noiseMult;

        // 边界包裹（除了 weather 子类型有自己的边界规则）
        if (p.archetype !== "weather") {
          newX = ((newX % 1) + 1) % 1;
          newY = ((newY % 1) + 1) % 1;
        } else {
          newX = Math.max(0, Math.min(1, newX));
          newY = Math.max(0, Math.min(1, newY));
        }

        np.position = { x: newX, y: newY };
      }

      // === 4. 生命周期层 ===
      // 推进动画
      if (p.animation) {
        const elapsed = now - p.animation.startTime;
        const progress = Math.min(1, elapsed / p.animation.duration);
        np.animation = { ...p.animation, progress };

        if (progress >= 1) {
          const anim = p.animation;
          if (anim.type === "transform" && anim.toText) {
            np.text = anim.toText;
            np.animation = undefined;
            np.animating = false;
          } else if (anim.type === "remove") {
            toRemove.push(p.id);
          } else if (anim.type === "merge") {
            toRemove.push(p.id);
          } else if (anim.type === "move" && anim.targetPos) {
            np.position = anim.targetPos;
            np.animation = undefined;
            np.animating = false;
          } else {
            np.animation = undefined;
            np.animating = false;
          }
        }
      }

      if (np) updated.push(np);
    }

    // 生命周期检查（每 1 秒一次，避免每帧开销）
    this.lifecycleAccumulator += dt;
    let extraParticles: Particle[] = [];
    if (this.lifecycleAccumulator >= 1.0) {
      const elapsed = this.lifecycleAccumulator;
      this.lifecycleAccumulator = 0;
      const lifecycleResult = runLifecycleChecks(updated, mood, elapsed, modePhysics, state.modeId, state.mergeMode);
      toRemove.push(...lifecycleResult.toRemove);
      extraParticles = lifecycleResult.toAdd;
      // 应用变形指令
      for (const mutation of lifecycleResult.mutations) {
        const p = updated.find((pp) => pp.id === mutation.id);
        if (p) {
          p.animating = true;
          p.dream_pressure = 0; // 变形后重置压力
          p.animation = {
            type: "transform",
            progress: 0,
            duration: 1500,
            startTime: now,
            fromText: p.text,
            toText: mutation.newText,
          };
        }
      }
      // 应用消散指令
      for (const forget of lifecycleResult.forgetting) {
        const p = updated.find((pp) => pp.id === forget.id);
        if (p) {
          p.animating = true;
          p.animation = {
            type: "remove",
            progress: 0,
            duration: 2000,
            startTime: now,
            fragments: forget.fragments,
          };
        }
      }
      // 应用融合指令
      for (const merge of lifecycleResult.merges) {
        const p1 = updated.find((pp) => pp.id === merge.id1);
        const p2 = updated.find((pp) => pp.id === merge.id2);
        if (p1 && p2) {
          const midPos = {
            x: (p1.position.x + p2.position.x) / 2,
            y: (p1.position.y + p2.position.y) / 2,
          };
          p1.animating = true;
          p1.animation = {
            type: "merge",
            progress: 0,
            duration: 2000,
            startTime: now,
            targetPos: midPos,
            partnerId: p2.id,
            resultText: merge.resultText,
          };
          p2.animating = true;
          p2.animation = {
            type: "merge",
            progress: 0,
            duration: 2000,
            startTime: now,
            targetPos: midPos,
            partnerId: p1.id,
          };
          // 延迟创建结果粒子（2s 后 merge 动画完成时）
          const resultText = merge.resultText;
          setTimeout(() => {
            const archetype = inferArchetypeLocal(resultText);
            const defaults = createParticleDefaults(archetype);
            this.store.getState().addParticle({
              id: genParticleId(),
              text: resultText.slice(0, 20),
              archetype,
              position: midPos,
              velocity: { x: 0, y: 0 },
              energy: 0.8,
              age: 0,
              physics: defaults.physics,
              dream: defaults.dream,
              emotion: [...(p1.emotion || []), ...(p2.emotion || [])].slice(0, 3),
              semantic_neighbors: [],
              animating: true,
              animation: {
                type: "spawn",
                progress: 0,
                duration: 1000,
                startTime: performance.now(),
              },
            });
          }, 2000);
        }
      }

      // 应用 bond 形成（17.3 社会关系）
      for (const bond of lifecycleResult.bondsFormed) {
        const p1 = updated.find((pp) => pp.id === bond.id1);
        const p2 = updated.find((pp) => pp.id === bond.id2);
        if (p1 && p2) {
          if (!p1.bonds) p1.bonds = [];
          if (!p2.bonds) p2.bonds = [];
          if (!p1.bonds.includes(p2.id)) p1.bonds.push(p2.id);
          if (!p2.bonds.includes(p1.id)) p2.bonds.push(p1.id);
        }
      }
      // 应用 bond 断裂
      for (const bond of lifecycleResult.bondsBroken) {
        const p1 = updated.find((pp) => pp.id === bond.id1);
        const p2 = updated.find((pp) => pp.id === bond.id2);
        if (p1 && p1.bonds) {
          p1.bonds = p1.bonds.filter((id) => id !== p2!.id);
          if (p1.bonds.length === 0) delete p1.bonds;
        }
        if (p2 && p2.bonds) {
          p2.bonds = p2.bonds.filter((id) => id !== p1!.id);
          if (p2.bonds.length === 0) delete p2.bonds;
        }
      }

      // 17.5 应用 split（联想分裂）
      for (const split of lifecycleResult.splits) {
        const parent = updated.find((pp) => pp.id === split.parentId);
        if (parent) {
          // 父粒子重置压力
          parent.dream_pressure = 0;
          // 创建子粒子
          const defaults = createParticleDefaults(parent.archetype);
          const child: Particle = {
            id: genParticleId(),
            text: split.newText,
            archetype: parent.archetype,
            position: {
              x: Math.max(0.05, Math.min(0.95, parent.position.x + split.offset.x)),
              y: Math.max(0.05, Math.min(0.95, parent.position.y + split.offset.y)),
            },
            velocity: { x: 0, y: 0 },
            energy: parent.energy * 0.6, // 子粒子能量较低
            age: 0,
            physics: defaults.physics,
            dream: defaults.dream,
            emotion: [...(parent.emotion || [])],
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
          extraParticles.push(child);
        }
      }

      // 17.4 应用 replicate（本地繁殖）
      for (const rep of lifecycleResult.replications) {
        const parent = updated.find((pp) => pp.id === rep.parentId);
        if (parent) {
          const defaults = createParticleDefaults(parent.archetype);
          const child: Particle = {
            id: genParticleId(),
            text: parent.text, // 复制：文本相同
            archetype: parent.archetype,
            position: {
              x: Math.max(0.05, Math.min(0.95, parent.position.x + rep.offset.x)),
              y: Math.max(0.05, Math.min(0.95, parent.position.y + rep.offset.y)),
            },
            velocity: { x: 0, y: 0 },
            energy: parent.energy * 0.8, // 复制体能量略低
            age: 0,
            physics: defaults.physics,
            dream: defaults.dream,
            emotion: [...(parent.emotion || [])],
            semantic_neighbors: [...(parent.semantic_neighbors || [])],
            // 复制体不是 fresh——继承父粒子的 archetype 和语义信息
            fresh: false,
            animating: true,
            animation: {
              type: "spawn",
              progress: 0,
              duration: 1200,
              startTime: now,
            },
          };
          extraParticles.push(child);
        }
      }
    }

    // memory 回响检查（每 5 秒一次）
    this.echoAccumulator += dt;
    if (this.echoAccumulator >= 5.0) {
      this.echoAccumulator = 0;
      const echoes = checkMemoryEcho(updated, now, mood, state.modeId);
      extraParticles.push(...echoes);
    }

    // 合并结果
    let finalParticles = updated.filter((p) => p !== null && !toRemove.includes(p.id));
    if (extraParticles.length > 0) {
      finalParticles = [...finalParticles, ...extraParticles];
    }

    // 清理过期效果
    const activeEffects = effects.filter((e) => now - e.startTime < e.duration);

    // 批量更新 store
    this.store.setState({
      particles: finalParticles,
      effects: activeEffects,
    });

    this.rafId = requestAnimationFrame(this.loop);
  };
}

// 生命周期检查结果
interface LifecycleResult {
  toRemove: string[];
  toAdd: Particle[];
  mutations: { id: string; newText: string }[];
  forgetting: { id: string; fragments: string[] }[];
  merges: { id1: string; id2: string; resultText: string }[];
  bondsFormed: { id1: string; id2: string }[];
  bondsBroken: { id1: string; id2: string }[];
  splits: { parentId: string; newText: string; offset: { x: number; y: number } }[];
  replications: { parentId: string; offset: { x: number; y: number } }[];
}

function runLifecycleChecks(particles: Particle[], mood: DreamMood, dt: number, modePhysics: ModePhysics, modeId: string, mergeMode: "local" | "llm"): LifecycleResult {
  const result: LifecycleResult = {
    toRemove: [],
    toAdd: [],
    mutations: [],
    forgetting: [],
    merges: [],
    bondsFormed: [],
    bondsBroken: [],
    splits: [],
    replications: [],
  };

  // Bond 检查（17.3 社会关系）
  const bondResult = checkBondOpportunity(particles, dt, mood, modePhysics);
  result.bondsFormed = bondResult.formed;
  result.bondsBroken = bondResult.broken;

  // 画布粒子上限（避免繁殖过载）
  const MAX_PARTICLES = 40;
  const allowReplicate = particles.length < MAX_PARTICLES;

  for (const p of particles) {
    // 跳过正在动画的粒子
    if (p.animation) continue;

    // 消散检查
    const forget = checkForgettingOpportunity(p, mood);
    if (forget) {
      result.forgetting.push(forget);
      continue;
    }

    // 17.5 Split 检查（优先于 mutation，联想分裂）
    const split = checkSplitOpportunity(p, mood);
    if (split) {
      result.splits.push(split);
      continue; // split 后不再检查 mutation
    }

    // 17.4 Replicate 检查（繁殖，优先于 mutation）
    if (allowReplicate) {
      const replicate = checkReplicateOpportunity(p, mood, modePhysics);
      if (replicate) {
        result.replications.push(replicate);
        continue;
      }
    }

    // 变形检查
    const mutation = checkMutationOpportunity(p, mood, modeId);
    if (mutation) {
      result.mutations.push(mutation);
      continue;
    }
  }

  // 融合检查（需要全局视角）
  const merges = checkMergeOpportunity(particles, mood, mergeMode, modeId);
  result.merges.push(...merges);

  return result;
}

// 全局单例
export const animationEngine = new AnimationEngine();
