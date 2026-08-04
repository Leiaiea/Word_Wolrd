import { Router } from "express";
import type { DisturbRequest } from "shared/types";
import { addThought, syncParticlesFromClient, isPaused, updateMoodFromInput } from "../services/semanticField";
import { enqueueThought } from "../services/scheduler";

const router = Router();

router.post("/", (req, res) => {
  const { thought, particles } = req.body as DisturbRequest;
  if (!thought || typeof thought !== "string") {
    res.status(400).json({ error: "thought is required" });
    return;
  }

  // 同步前端粒子状态到后端（前端是 source of truth，lifecycle 层会本地修改粒子）
  if (particles && Array.isArray(particles)) {
    syncParticlesFromClient(particles);
  }

  // 记录念头
  addThought(thought, "global");

  // 根据输入启发式更新梦境氛围
  updateMoodFromInput(thought);

  // 暂停时不入队（念头已记录，恢复后下次 tick 会处理）
  if (!isPaused()) {
    const requestId = enqueueThought(thought);
    res.json({ ok: true, requestId });
  } else {
    res.json({ ok: true, requestId: null });
  }
});

export default router;
