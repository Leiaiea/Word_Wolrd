// SSE 客户端：连接后端，接收变化指令

import type { MutationEvent, Particle } from "shared/types";

type Handler = (event: MutationEvent) => void;

let eventSource: EventSource | null = null;
let handler: Handler | null = null;
let reconnectTimer: number | null = null;

export function connectSSE(onEvent: Handler) {
  handler = onEvent;

  if (eventSource) {
    eventSource.close();
  }

  eventSource = new EventSource("/api/dream/stream");

  eventSource.addEventListener("mutation", (e) => {
    try {
      const data = JSON.parse((e as MessageEvent).data) as MutationEvent;
      handler?.(data);
    } catch (err) {
      console.error("[SSE] 解析失败:", err);
    }
  });

  eventSource.onerror = () => {
    console.log("[SSE] 连接断开，3s 后重连");
    eventSource?.close();
    eventSource = null;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = window.setTimeout(() => {
      if (handler) connectSSE(handler);
    }, 3000);
  };
}

export function disconnectSSE() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  handler = null;
}

// REST: 获取当前画布状态
export async function getState(): Promise<{
  particles: Array<{
    id: string;
    text: string;
    archetype: import("shared/types").Archetype;
    position: { x: number; y: number };
    energy: number;
    age: number;
    physics: import("shared/types").Physics;
    dream: import("shared/types").Dream;
    emotion: string[];
    semantic_neighbors: string[];
    latent_meaning?: string[];
    symbolic?: string[];
    dream_pressure?: number;
  }>;
  climate: string[];
  mood: import("shared/types").DreamMood;
  modeId: string;
} | null> {
  try {
    const resp = await fetch("/api/dream/state");
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

// REST: 同步粒子状态到后端（供 30s tick 使用最新画布状态）
export async function syncState(particles: Particle[]): Promise<void> {
  try {
    await fetch("/api/dream/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ particles }),
    });
  } catch (err) {
    console.error("[sync] 请求失败:", err);
  }
}

// REST: 提交全局念头（携带当前粒子状态，确保后端用最新画布生成变化）
// 返回 requestId 供前端匹配队列中的念头，失败返回 null
export async function postDisturb(
  thought: string,
  particles?: Particle[]
): Promise<string | null> {
  try {
    const resp = await fetch("/api/dream/disturb", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ thought, particles }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data.requestId || null;
  } catch (err) {
    console.error("[disturb] 请求失败:", err);
    return null;
  }
}

// REST: 提交局部种子
export async function postSeed(
  text: string,
  x: number,
  y: number
): Promise<void> {
  try {
    await fetch("/api/dream/seed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, x, y }),
    });
  } catch (err) {
    console.error("[seed] 请求失败:", err);
  }
}

// REST: 重置梦境（清空所有粒子，可选切换模式）
export async function resetDream(modeId?: string): Promise<void> {
  try {
    await fetch("/api/dream/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modeId }),
    });
  } catch (err) {
    console.error("[reset] 请求失败:", err);
  }
}

// REST: 设置暂停状态（暂停/恢复后端 LLM 调用和 tick）
export async function setPausedDream(paused: boolean): Promise<void> {
  try {
    await fetch("/api/dream/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused }),
    });
  } catch (err) {
    console.error("[pause] 请求失败:", err);
  }
}
