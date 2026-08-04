import { useEffect, useCallback, useRef, useState } from "react";
import { DreamCanvas } from "./canvas/DreamCanvas";
import { GlobalInput } from "./interaction/GlobalInput";
import { ThoughtQueue } from "./interaction/ThoughtQueue";
import { DebugPanel } from "./interaction/DebugPanel";
import { DebugScene } from "./interaction/DebugScene";
import { ModeSelector } from "./interaction/ModeSelector";
import { useDreamStore } from "./stores/dreamStore";
import { triggerTremor } from "./interaction/feedback";
import { connectSSE, disconnectSSE, postDisturb, postSeed, getState, syncState, resetDream, setPausedDream } from "./api/sseClient";
import { DEFAULT_DREAM_MOOD } from "shared/archetypeDefaults";
import { getModeById } from "shared/dreamModes";
import { executeInstructions } from "./canvas/instructionExecutor";
import type { MutationEvent } from "shared/types";

export default function App() {
  const setParticles = useDreamStore((s) => s.setParticles);
  const setDreamStatus = useDreamStore((s) => s.setDreamStatus);
  const syncTimerRef = useRef<number | null>(null);
  // 每个念头的独立超时计时器（按 requestId 索引）
  const timeoutTimersRef = useRef<Map<string, number>>(new Map());
  const manifestingTimerRef = useRef<number | null>(null);
  const [resetHover, setResetHover] = useState(false);
  const [pauseHover, setPauseHover] = useState(false);
  const [debugHover, setDebugHover] = useState(false);
  const paused = useDreamStore((s) => s.paused);
  const [showModeSelector, setShowModeSelector] = useState(true);
  const [showDebugScene, setShowDebugScene] = useState(false);
  // 自动暂停：10 分钟无用户输入 → 暂停
  const lastActivityRef = useRef<number>(Date.now());
  const [autoPaused, setAutoPaused] = useState(false);

  // 标记用户活动（念头输入、种子输入、手动操作都算）
  const markActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  // D 键切换调试场景（排除输入框焦点）
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "KeyD") {
        e.preventDefault();
        setShowDebugScene((s) => !s);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    // 从后端获取粒子状态（可能为空——首次打开时画布空白）
    getState().then((state) => {
      if (state) {
        // 同步模式 + 氛围
        if (state.modeId) {
          useDreamStore.getState().setModeId(state.modeId);
        }
        if (state.mood) {
          useDreamStore.getState().setDreamMood(state.mood);
        }
        // 有进行中的会话（粒子非空）→ 直接进入，不显示模式选择器
        if (state.particles.length > 0) {
          setParticles(
            state.particles.map((p) => ({
              ...p,
              velocity: { x: 0, y: 0 },
              animating: false,
            }))
          );
          setShowModeSelector(false);
        }
      }
    });

    // 连接 SSE，接收后端推送的变化指令
    const handleMutation = (event: MutationEvent) => {
      console.log("[SSE] 收到变化指令:", event.source, event.instructions);

      // 存储最近一次指令（调试面板用）
      useDreamStore.getState().setLastMutationEvent(event);

      // 同步梦境氛围（后端可能已更新）
      if (event.mood) {
        useDreamStore.getState().setDreamMood(event.mood);
      }

      // 匹配队列中的念头（事件有 requestId 时）
      if (event.requestId) {
        const { updateThoughtStatus } = useDreamStore.getState();
        // 清除该念头的超时计时器（响应已到达）
        const timer = timeoutTimersRef.current.get(event.requestId);
        if (timer) {
          clearTimeout(timer);
          timeoutTimersRef.current.delete(event.requestId);
        }
        if (event.failed) {
          updateThoughtStatus(event.requestId, "failed");
        } else {
          updateThoughtStatus(event.requestId, "done");
          // done 状态 3s 后自动从队列移除
          const removeId = event.requestId;
          window.setTimeout(() => {
            useDreamStore.getState().removeThought(removeId);
          }, 3000);
        }
      }

      // 暂停时不执行变化指令，但保留指令记录供调试查看
      if (useDreamStore.getState().paused) return;

      // tick 事件或队列响应成功时执行变化
      if (!event.requestId || !event.failed) {
        setDreamStatus("manifesting");
        executeInstructions(event.instructions);
        if (manifestingTimerRef.current) {
          clearTimeout(manifestingTimerRef.current);
        }
        manifestingTimerRef.current = window.setTimeout(() => {
          // 队列空时回到 idle，否则保持 dreaming（队列还有待处理项）
          const queue = useDreamStore.getState().thoughtQueue;
          const hasActive = queue.some(
            (t) => t.status === "processing" || t.status === "queued"
          );
          useDreamStore.getState().setDreamStatus(hasActive ? "dreaming" : "idle");
          manifestingTimerRef.current = null;
        }, 3000);
      }
    };
    connectSSE(handleMutation);

    // 周期性同步前端粒子状态到后端（每 10 秒，保证 30s tick 用的是最新画布状态）
    syncTimerRef.current = window.setInterval(() => {
      const particles = useDreamStore.getState().particles;
      if (particles.length > 0) {
        syncState(particles);
      }
    }, 10000);

    return () => {
      disconnectSSE();
      if (syncTimerRef.current) {
        clearInterval(syncTimerRef.current);
      }
      // 清除所有念头的超时计时器
      for (const timer of timeoutTimersRef.current.values()) {
        clearTimeout(timer);
      }
      timeoutTimersRef.current.clear();
      if (manifestingTimerRef.current) {
        clearTimeout(manifestingTimerRef.current);
      }
    };
  }, [setParticles, setDreamStatus]);

  // 自动暂停：10 分钟无用户输入 → 暂停（每分钟检查一次）
  useEffect(() => {
    const AUTO_PAUSE_MS = 10 * 60 * 1000;
    const CHECK_INTERVAL = 60 * 1000;
    const interval = window.setInterval(() => {
      const { paused } = useDreamStore.getState();
      // 已暂停（手动或自动）→ 不重复暂停
      if (paused) return;
      if (Date.now() - lastActivityRef.current > AUTO_PAUSE_MS) {
        useDreamStore.getState().setPaused(true);
        setPausedDream(true);
        setAutoPaused(true);
        console.log("[auto-pause] 10 分钟无输入，已自动暂停");
      }
    }, CHECK_INTERVAL);
    return () => clearInterval(interval);
  }, []);

  const handleGlobalThought = useCallback(async (thought: string) => {
    // 全局念头：触发震颤 + 通知后端（携带当前粒子状态确保后端画布最新）
    markActivity();
    triggerTremor();
    const particles = useDreamStore.getState().particles;
    const requestId = await postDisturb(thought, particles);

    if (!requestId) {
      // 后端未入队（暂停或请求失败）→ 不加入队列
      return;
    }

    // 加入队列（addThoughtToQueue 会自动判断是 queued 还是 processing）
    const { addThoughtToQueue } = useDreamStore.getState();
    addThoughtToQueue(thought, requestId);

    // 为该念头启动独立超时（15s 未收到响应 → failed）
    const timer = window.setTimeout(() => {
      timeoutTimersRef.current.delete(requestId);
      const { updateThoughtStatus, setDreamStatus } = useDreamStore.getState();
      updateThoughtStatus(requestId, "failed");
      // 如果队列已无活动项，切换到 silent
      const queue = useDreamStore.getState().thoughtQueue;
      const hasActive = queue.some(
        (t) => t.status === "processing" || t.status === "queued"
      );
      if (!hasActive) {
        setDreamStatus("silent");
        window.setTimeout(() => {
          useDreamStore.getState().setDreamStatus("idle");
        }, 3000);
      }
    }, 45000);
    timeoutTimersRef.current.set(requestId, timer);
  }, [markActivity]);

  const handleSeed = useCallback(
    (text: string, worldX: number, worldY: number) => {
      markActivity();
      postSeed(text, worldX, worldY);
    },
    [markActivity]
  );

  const handleReset = useCallback(() => {
    markActivity();
    // 清空前端粒子 + 视口 + 状态
    const { setParticles, setViewport, setDreamStatus, setPaused } = useDreamStore.getState();
    setParticles([]);
    setViewport({ offsetX: 0, offsetY: 0, scale: 1 });
    setDreamStatus("idle");
    setPaused(false);
    setPausedDream(false);
    setAutoPaused(false);
    // 清除所有念头的超时计时器
    for (const timer of timeoutTimersRef.current.values()) {
      clearTimeout(timer);
    }
    timeoutTimersRef.current.clear();
    if (manifestingTimerRef.current) {
      clearTimeout(manifestingTimerRef.current);
      manifestingTimerRef.current = null;
    }
    // 重新打开模式选择器（切换即重置）
    setShowModeSelector(true);
  }, [markActivity]);

  const handleTogglePause = useCallback(() => {
    markActivity();
    const { paused, setPaused } = useDreamStore.getState();
    const newState = !paused;
    setPaused(newState);
    setPausedDream(newState);
    // 手动继续 → 清除自动暂停标记
    if (newState === false) {
      setAutoPaused(false);
    }
  }, [markActivity]);

  if (showModeSelector) {
    return <ModeSelector onSelected={() => setShowModeSelector(false)} />;
  }

  // 调试场景：切换显示（不并排），D 键切换
  if (showDebugScene) {
    return <DebugScene onExit={() => setShowDebugScene(false)} />;
  }

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        background: "#0a0a0f",
        overflow: "hidden",
        position: "relative",
        boxSizing: "border-box",
      }}
    >
      {/* 自动暂停提示条 */}
      {autoPaused && (
        <div
          style={{
            position: "fixed",
            top: 80,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 200,
            background: "rgba(30, 25, 20, 0.92)",
            backdropFilter: "blur(10px)",
            border: "1px solid rgba(255, 200, 120, 0.35)",
            borderRadius: 8,
            padding: "10px 18px",
            color: "rgba(255, 230, 190, 0.95)",
            fontSize: 13,
            fontFamily: "monospace",
            boxShadow: "0 4px 24px rgba(0, 0, 0, 0.4)",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span>已自动暂停（10 分钟无操作）</span>
          <button
            onClick={handleTogglePause}
            style={{
              background: "rgba(255, 200, 120, 0.15)",
              border: "1px solid rgba(255, 200, 120, 0.4)",
              borderRadius: 4,
              color: "rgba(255, 230, 190, 0.95)",
              fontSize: 12,
              padding: "3px 10px",
              cursor: "pointer",
              fontFamily: "monospace",
            }}
          >
            继续
          </button>
        </div>
      )}
      <DreamCanvas onSeed={handleSeed} />
      <ThoughtQueue onRetry={handleGlobalThought} />
      <GlobalInput onSubmit={handleGlobalThought} />
      <DebugPanel />

      {/* 右上角按钮组：调试 + 暂停 + 刷新 */}
      <div
        style={{
          position: "fixed",
          top: 24,
          right: 24,
          zIndex: 100,
          display: "flex",
          gap: 8,
        }}
      >
        {/* 调试场景按钮 */}
        <button
          onClick={() => {
            markActivity();
            setShowDebugScene(true);
          }}
          onMouseEnter={() => setDebugHover(true)}
          onMouseLeave={() => setDebugHover(false)}
          title="调试场景（按 D 切换）"
          style={{
            width: 40,
            height: 40,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(20, 20, 30, 0.7)",
            backdropFilter: "blur(8px)",
            borderRadius: "50%",
            border: `1px solid ${
              debugHover
                ? "rgba(180, 180, 240, 0.4)"
                : "rgba(80, 80, 100, 0.3)"
            }`,
            boxShadow: debugHover
              ? "0 0 20px rgba(180, 180, 240, 0.15)"
              : "none",
            transition: "border-color 0.3s, box-shadow 0.3s",
            cursor: "pointer",
            padding: 0,
          }}
        >
          {/* 烧瓶图标 */}
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
          >
            <path
              d="M6 2v4L3 12a1.5 1.5 0 0 0 1.4 2h7.2A1.5 1.5 0 0 0 13 12L10 6V2M5 2h6M6.5 8h3"
              stroke={debugHover ? "rgba(220, 220, 240, 0.95)" : "rgba(180, 180, 200, 0.6)"}
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        {/* 暂停按钮 */}
        <button
          onClick={handleTogglePause}
          onMouseEnter={() => setPauseHover(true)}
          onMouseLeave={() => setPauseHover(false)}
          title={paused ? "继续" : "暂停"}
          style={{
            width: 40,
            height: 40,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(20, 20, 30, 0.7)",
            backdropFilter: "blur(8px)",
            borderRadius: "50%",
            border: `1px solid ${
              paused
                ? "rgba(255, 240, 200, 0.4)"
                : pauseHover
                  ? "rgba(180, 180, 240, 0.4)"
                  : "rgba(80, 80, 100, 0.3)"
            }`,
            boxShadow: paused
              ? "0 0 20px rgba(255, 240, 200, 0.12)"
              : pauseHover
                ? "0 0 20px rgba(180, 180, 240, 0.15)"
                : "none",
            transition: "border-color 0.3s, box-shadow 0.3s",
            cursor: "pointer",
            padding: 0,
          }}
        >
          {paused ? (
            // 播放图标
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path
                d="M4 3l9 5-9 5V3z"
                fill={pauseHover || paused ? "rgba(220, 220, 240, 0.95)" : "rgba(180, 180, 200, 0.6)"}
              />
            </svg>
          ) : (
            // 暂停图标
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <rect x="4" y="3" width="3" height="10" rx="1" fill={pauseHover ? "rgba(220, 220, 240, 0.95)" : "rgba(180, 180, 200, 0.6)"} />
              <rect x="9" y="3" width="3" height="10" rx="1" fill={pauseHover ? "rgba(220, 220, 240, 0.95)" : "rgba(180, 180, 200, 0.6)"} />
            </svg>
          )}
        </button>

        {/* 刷新按钮 */}
        <button
          onClick={handleReset}
          onMouseEnter={() => setResetHover(true)}
          onMouseLeave={() => setResetHover(false)}
          title="重新开始"
          style={{
            width: 40,
            height: 40,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(20, 20, 30, 0.7)",
            backdropFilter: "blur(8px)",
            borderRadius: "50%",
            border: `1px solid ${
              resetHover
                ? "rgba(180, 180, 240, 0.4)"
                : "rgba(80, 80, 100, 0.3)"
            }`,
            boxShadow: resetHover
              ? "0 0 20px rgba(180, 180, 240, 0.15)"
              : "none",
            transition: "border-color 0.3s, box-shadow 0.3s",
            cursor: "pointer",
            padding: 0,
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            style={{
              transition: "transform 0.4s ease",
              transform: resetHover ? "rotate(180deg)" : "rotate(0deg)",
            }}
          >
            <path
              d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 3v3h-3"
              stroke={resetHover ? "rgba(220, 220, 240, 0.95)" : "rgba(180, 180, 200, 0.6)"}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
