import type { MutationInstructions, Particle } from "shared/types";
import { createParticleDefaults } from "shared/archetypeDefaults";
import { useDreamStore, genParticleId } from "../stores/dreamStore";
import { inferArchetypeLocal } from "../interaction/feedback";

// 执行后端推送的变化指令：在粒子上启动对应动画
export function executeInstructions(instructions: MutationInstructions) {
  const state = useDreamStore.getState();
  const { particles, updateParticle, removeParticle, addParticle } = state;

  // transform: 变形动画
  if (instructions.transform) {
    for (const t of instructions.transform) {
      const p = particles.find((pp) => pp.text === t.from);
      if (!p) continue;
      updateParticle(p.id, {
        animating: true,
        animation: {
          type: "transform",
          progress: 0,
          duration: 1500,
          startTime: performance.now(),
          fromText: t.from,
          toText: t.to,
        },
      });
    }
  }

  // spawn: 新生粒子淡入
  if (instructions.spawn) {
    for (const s of instructions.spawn) {
      // 找 near 粒子，在其附近生成；否则随机位置
      let pos: { x: number; y: number };
      if (s.near) {
        const nearP = particles.find((pp) => pp.text === s.near);
        if (nearP) {
          pos = {
            x: Math.max(0.05, Math.min(0.95, nearP.position.x + (Math.random() - 0.5) * 0.15)),
            y: Math.max(0.05, Math.min(0.95, nearP.position.y + (Math.random() - 0.5) * 0.15)),
          };
        } else {
          pos = { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 };
        }
      } else {
        pos = { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 };
      }

      const archetype = inferArchetypeLocal(s.text);
      const defaults = createParticleDefaults(archetype);
      const newParticle: Particle = {
        id: genParticleId(),
        text: s.text.slice(0, 20),
        archetype,
        position: pos,
        velocity: { x: 0, y: 0 },
        energy: 0.6 + Math.random() * 0.4,
        age: 0,
        physics: defaults.physics,
        dream: defaults.dream,
        emotion: s.emotion,
        semantic_neighbors: [],
        fresh: true, // 标记为 fresh，等 LLM 推断 archetype + semantic_neighbors
        animating: true,
        animation: {
          type: "spawn",
          progress: 0,
          duration: 2000,
          startTime: performance.now(),
        },
      };
      addParticle(newParticle);
    }
  }

  // remove: 消散动画
  if (instructions.remove) {
    for (const r of instructions.remove) {
      const p = particles.find((pp) => pp.text === r.text);
      if (!p) continue;
      updateParticle(p.id, {
        animating: true,
        animation: {
          type: "remove",
          progress: 0,
          duration: 2000,
          startTime: performance.now(),
          fragments: r.fragments,
        },
      });
    }
  }

  // move: 漂移动画
  if (instructions.move) {
    for (const m of instructions.move) {
      const p = particles.find((pp) => pp.text === m.word);
      const target = particles.find((pp) => pp.text === m.toward);
      if (!p || !target) continue;
      updateParticle(p.id, {
        animating: true,
        animation: {
          type: "move",
          progress: 0,
          duration: 3000,
          startTime: performance.now(),
          targetPos: {
            x: Math.max(0.05, Math.min(0.95, target.position.x + (Math.random() - 0.5) * 0.1)),
            y: Math.max(0.05, Math.min(0.95, target.position.y + (Math.random() - 0.5) * 0.1)),
          },
        },
      });
    }
  }

  // merge: 融合动画
  if (instructions.merge) {
    for (const m of instructions.merge) {
      const p1 = particles.find((pp) => pp.text === m.words[0]);
      const p2 = particles.find((pp) => pp.text === m.words[1]);
      if (!p1 || !p2) continue;

      // 中点位置
      const midPos = {
        x: (p1.position.x + p2.position.x) / 2,
        y: (p1.position.y + p2.position.y) / 2,
      };

      // 两个粒子都向中点移动并合并
      updateParticle(p1.id, {
        animating: true,
        animation: {
          type: "merge",
          progress: 0,
          duration: 2000,
          startTime: performance.now(),
          targetPos: midPos,
          partnerId: p2.id,
          resultText: m.result,
        },
      });
      updateParticle(p2.id, {
        animating: true,
        animation: {
          type: "merge",
          progress: 0,
          duration: 2000,
          startTime: performance.now(),
          targetPos: midPos,
          partnerId: p1.id,
        },
      });

      // 在动画结束时，由 animationEngine 处理合并结果
      // 这里延迟创建结果粒子
      setTimeout(() => {
        const archetype = inferArchetypeLocal(m.result);
        const defaults = createParticleDefaults(archetype);
        const resultParticle: Particle = {
          id: genParticleId(),
          text: m.result.slice(0, 20),
          archetype,
          position: midPos,
          velocity: { x: 0, y: 0 },
          energy: 0.8,
          age: 0,
          physics: defaults.physics,
          dream: defaults.dream,
          emotion: m.emotion,
          semantic_neighbors: [],
          fresh: true, // 标记为 fresh，等 LLM 推断 archetype + semantic_neighbors
          animating: true,
          animation: {
            type: "spawn",
            progress: 0,
            duration: 1000,
            startTime: performance.now(),
          },
        };
        useDreamStore.getState().addParticle(resultParticle);
      }, 2000);
    }
  }

  // archetype_assignments: 更新 fresh 粒子的 archetype
  if (instructions.archetype_assignments) {
    // 重新从 store 获取最新粒子（spawn 可能刚添加了新粒子）
    const currentParticles = useDreamStore.getState().particles;
    for (const a of instructions.archetype_assignments) {
      const p = currentParticles.find((pp) => pp.text === a.text && pp.fresh);
      if (p) {
        const defaults = createParticleDefaults(a.archetype);
        updateParticle(p.id, {
          archetype: a.archetype,
          physics: defaults.physics,
          dream: defaults.dream,
          semantic_neighbors: a.semantic_neighbors || [],
          latent_meaning: a.latent_meaning || [],
          symbolic: a.symbolic || [],
          fresh: false,
        });
      }
    }
  }
}
