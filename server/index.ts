import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// .env 在项目根目录（monorepo 根），不是 server/
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import express from "express";
import cors from "cors";
import disturbRouter from "./routes/disturb";
import seedRouter from "./routes/seed";
import streamRouter from "./routes/stream";
import stateRouter from "./routes/state";
import resetRouter from "./routes/reset";
import pauseRouter from "./routes/pause";
import { startScheduler } from "./services/scheduler";

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// 路由
app.use("/api/dream/disturb", disturbRouter);
app.use("/api/dream/seed", seedRouter);
app.use("/api/dream/stream", streamRouter);
app.use("/api/dream/state", stateRouter);
app.use("/api/dream/reset", resetRouter);
app.use("/api/dream/pause", pauseRouter);

// 健康检查
app.get("/api/health", (req, res) => {
  res.json({ ok: true, time: Date.now() });
});

app.listen(PORT, () => {
  console.log(`[Server] Dream Weather 后端启动: http://localhost:${PORT}`);
  startScheduler();
});
