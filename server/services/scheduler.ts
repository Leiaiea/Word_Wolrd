import type { MutationEvent } from "shared/types";
import { generateMutation } from "./llmService";
import { canCallLLM, getSemanticField, applyInstructions, isPaused, driftMood } from "./semanticField";

type Subscriber = (event: MutationEvent) => void;

const subscribers = new Set<Subscriber>();
const TICK_INTERVAL = 15000; // 15 秒
const MIN_PARTICLES_FOR_TICK = 1;

let tickTimer: NodeJS.Timeout | null = null;

export function startScheduler() {
  if (tickTimer) return;
  tickTimer = setInterval(() => {
    tick("tick");
  }, TICK_INTERVAL);
  console.log("[Scheduler] 启动，每 45s 演化一次");
}

export function stopScheduler() {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

// 订阅变化事件（SSE 用）
export function subscribe(fn: Subscriber): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

// === 念头串行队列 ===
interface ThoughtTask {
  id: string;
  thought: string;
  source: "global" | "local";
}

let queue: ThoughtTask[] = [];
let processing = false;

// 念头入队，返回 requestId 供前端匹配
export function enqueueThought(thought: string): string {
  const id = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  queue.push({ id, thought, source: "global" });
  processQueue();
  return id;
}

// 串行处理队列：一次只处理一个 LLM 调用
async function processQueue() {
  if (processing) return;
  const task = queue.shift();
  if (!task) return;

  // 暂停时不处理队列
  if (isPaused()) {
    // 放回队列头部，等恢复后处理
    queue.unshift(task);
    return;
  }

  // 短暂延迟：确保 disturb 的 HTTP 响应（requestId）先到达前端，
  // 否则 mock 模式下 SSE 事件会比 addThoughtToQueue 先到，导致 requestId 匹配失败
  await new Promise((r) => setTimeout(r, 150));

  processing = true;
  try {
    const event = await generateMutation(task.source);
    if (event) {
      event.requestId = task.id;
      applyInstructions(event.instructions);
      for (const fn of subscribers) fn(event);
    } else {
      // generateMutation 返回 null（如达到限额）→ 标记失败
      for (const fn of subscribers) {
        fn({
          requestId: task.id,
          failed: true,
          source: task.source,
          instructions: {},
          climate: getSemanticField().climate,
          mood: getSemanticField().mood,
          timestamp: Date.now(),
        });
      }
    }
  } catch (err) {
    console.error("[Scheduler] 处理失败:", err);
    for (const fn of subscribers) {
      fn({
        requestId: task.id,
        failed: true,
        source: task.source,
        instructions: {},
        climate: getSemanticField().climate,
        mood: getSemanticField().mood,
        timestamp: Date.now(),
      });
    }
  }
  processing = false;
  processQueue(); // 处理下一个
}

// tick 触发（不走队列，没有 requestId）
export async function tick(source: "global" | "local" | "tick") {
  // 暂停时跳过所有 LLM 调用和 tick
  if (isPaused()) return;

  // 队列正在处理时跳过 tick，避免和 processQueue 并发调用 LLM
  // （并发会触发 MiniMax 限流，disturb 的调用被拖延，导致前端 45s 超时 failed）
  if (processing) return;

  // 氛围缓慢回归默认值（每次 tick 5%）
  driftMood();

  const field = getSemanticField();

  // tick 模式：粒子太少或冷却中则跳过
  if (source === "tick") {
    if (field.particles.length < MIN_PARTICLES_FOR_TICK) return;
    if (!canCallLLM()) return;
  }

  try {
    const event = await generateMutation(source);
    if (!event) return;

    // 后端应用指令（更新语义场状态）
    applyInstructions(event.instructions);

    // 推送给所有订阅者
    for (const fn of subscribers) {
      fn(event);
    }
  } catch (err) {
    console.error("[Scheduler] tick 生成失败:", err);
  }
}
