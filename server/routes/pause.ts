import { Router } from "express";
import { setPaused, isPaused } from "../services/semanticField";

const router = Router();

// 设置/查询暂停状态
router.post("/", (req, res) => {
  const { paused } = req.body as { paused?: boolean };
  if (typeof paused === "boolean") {
    setPaused(paused);
    console.log(`[Pause] ${paused ? "已暂停" : "已恢复"}`);
  }
  res.json({ ok: true, paused: isPaused() });
});

router.get("/", (req, res) => {
  res.json({ paused: isPaused() });
});

export default router;
