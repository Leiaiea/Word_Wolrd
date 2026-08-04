import { Router } from "express";
import type { SeedRequest, SeedResponse } from "shared/types";
import { addThought, addSeedParticle } from "../services/semanticField";

const router = Router();

router.post("/", (req, res) => {
  const body = req.body as SeedRequest;
  if (!body.text || typeof body.text !== "string") {
    res.status(400).json({ error: "text is required" });
    return;
  }
  if (typeof body.x !== "number" || typeof body.y !== "number") {
    res.status(400).json({ error: "x, y are required" });
    return;
  }

  // 后端记录种子粒子
  const particleId = addSeedParticle(body.text, body.x, body.y);

  // 种子不立即触发 LLM，等周期 tick
  // 但记录为一个念头（影响 climate）
  addThought(body.text, "local");

  const response: SeedResponse = { ok: true, particleId };
  res.json(response);
});

export default router;
