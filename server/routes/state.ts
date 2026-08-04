import { Router } from "express";
import type { Particle } from "shared/types";
import { getSemanticField, syncParticlesFromClient } from "../services/semanticField";

const router = Router();

// 返回当前语义场状态（粒子列表 + 梦境氛围）
router.get("/", (req, res) => {
  const field = getSemanticField();
  res.json({
    particles: field.particles.map((p) => ({
      id: p.id,
      text: p.text,
      archetype: p.archetype,
      position: p.position,
      energy: p.energy,
      age: p.age,
      physics: p.physics,
      dream: p.dream,
      emotion: p.emotion,
      semantic_neighbors: p.semantic_neighbors,
      latent_meaning: p.latent_meaning,
      symbolic: p.symbolic,
      dream_pressure: p.dream_pressure,
    })),
    climate: field.climate,
    mood: field.mood,
    modeId: field.modeId,
  });
});

// 前端同步粒子状态到后端（周期性调用，保证 30s tick 用的是最新画布状态）
router.post("/", (req, res) => {
  const { particles } = req.body as { particles?: Particle[] };
  if (particles && Array.isArray(particles)) {
    syncParticlesFromClient(particles);
  }
  res.json({ ok: true });
});

export default router;
