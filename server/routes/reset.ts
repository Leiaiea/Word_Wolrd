import { Router } from "express";
import { resetField, getSemanticField } from "../services/semanticField";

const router = Router();

// 重置语义场：清空所有粒子、念头、遗忘痕迹
// 可选 modeId：切换到新模式（切换即重置）
router.post("/", (req, res) => {
  const { modeId } = (req.body || {}) as { modeId?: string };
  resetField(modeId);
  const field = getSemanticField();
  console.log(`[Reset] 语义场已重置，模式: ${field.modeId}`);
  res.json({ ok: true, modeId: field.modeId, mood: field.mood });
});

export default router;
