import { Router } from "express";
import { subscribe } from "../services/scheduler";

const router = Router();

// SSE 端点：推送梦境变化事件
router.get("/", (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*",
  });

  // 发送初始连接确认
  res.write("event: connected\ndata: {\"ok\":true}\n\n");

  // 心跳（防止连接超时）
  const heartbeat = setInterval(() => {
    res.write(": heartbeat\n\n");
  }, 30000);

  // 订阅变化
  const unsubscribe = subscribe((event) => {
    res.write(`event: mutation\ndata: ${JSON.stringify(event)}\n\n`);
  });

  // 客户端断开时清理
  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

export default router;
