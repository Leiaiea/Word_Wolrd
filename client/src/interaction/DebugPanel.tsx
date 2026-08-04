import { useEffect, useState } from "react";
import { useDreamStore } from "../stores/dreamStore";
import type { Archetype } from "shared/types";

const ARCHETYPE_COLORS: Record<Archetype, string> = {
  weather: "#7dc8e8",
  place: "#c8a878",
  object: "#a8c878",
  memory: "#c878a8",
  emotion: "#e8a878",
  thought: "#a8a8e8",
};

export function DebugPanel() {
  const [open, setOpen] = useState(false);
  const particles = useDreamStore((s) => s.particles);
  const dreamStatus = useDreamStore((s) => s.dreamStatus);
  const lastMutationEvent = useDreamStore((s) => s.lastMutationEvent);
  const dreamMood = useDreamStore((s) => s.dreamMood);
  const mergeMode = useDreamStore((s) => s.mergeMode);
  const setMergeMode = useDreamStore((s) => s.setMergeMode);
  const [, forceTick] = useState(0);

  // 每 500ms 强制刷新（显示 age/energy 的实时变化）
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => forceTick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [open]);

  // 按 Backquote 键（`/~ 所在的物理按键）切换，不受输入法影响
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // 不在输入框中时才响应
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Backquote") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  if (!open) {
    return (
      <div
        onClick={() => setOpen(true)}
        style={{
          position: "fixed",
          top: 24,
          left: 24,
          zIndex: 200,
          fontSize: 11,
          fontFamily: "monospace",
          color: "rgba(150, 150, 170, 0.5)",
          background: "rgba(20, 20, 30, 0.6)",
          backdropFilter: "blur(6px)",
          borderRadius: 6,
          border: "1px solid rgba(80, 80, 100, 0.3)",
          padding: "4px 10px",
          cursor: "pointer",
          userSelect: "none",
        }}
      >
        调试面板 `
      </div>
    );
  }

  const sorted = [...particles].sort((a, b) => b.energy - a.energy);
  const event = lastMutationEvent;

  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        left: 16,
        zIndex: 200,
        width: 380,
        maxHeight: "calc(100vh - 32px)",
        overflowY: "auto",
        background: "rgba(15, 15, 22, 0.92)",
        backdropFilter: "blur(12px)",
        borderRadius: 10,
        border: "1px solid rgba(100, 100, 130, 0.3)",
        padding: 14,
        fontFamily: "monospace",
        fontSize: 11,
        color: "rgba(200, 200, 220, 0.85)",
        lineHeight: 1.6,
      }}
    >
      {/* 头部 */}
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
        <span style={{ fontWeight: "bold", color: "rgba(220, 220, 240, 1)" }}>
          Debug Panel
        </span>
        <span style={{ color: "rgba(150, 150, 170, 0.6)", cursor: "pointer" }} onClick={() => setOpen(false)}>
          [关]
        </span>
      </div>

      {/* 状态概览 */}
      <div style={{ marginBottom: 12 }}>
        <div>status: <span style={{ color: "#e8c878" }}>{dreamStatus}</span></div>
        <div>particles: <span style={{ color: "#c8e878" }}>{particles.length}</span></div>
        <div style={{ marginTop: 4 }}>
          <span style={{ color: "rgba(160, 220, 200, 0.8)" }}>mood:</span>{" "}
          <span style={{ color: "#7dc8e8" }}>calm:{dreamMood.calm.toFixed(2)}</span>{" "}
          <span style={{ color: "#c878a8" }}>nost:{dreamMood.nostalgia.toFixed(2)}</span>{" "}
          <span style={{ color: "#a8a8e8" }}>str:{dreamMood.strangeness.toFixed(2)}</span>{" "}
          <span style={{ color: "#e87878" }}>inst:{dreamMood.instability.toFixed(2)}</span>
        </div>
        <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: "rgba(160, 220, 200, 0.8)" }}>merge:</span>
          {(["local", "llm"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMergeMode(m)}
              style={{
                background: mergeMode === m ? "rgba(120, 180, 255, 0.2)" : "transparent",
                border: `1px solid ${mergeMode === m ? "rgba(120, 180, 255, 0.5)" : "rgba(80, 80, 100, 0.3)"}`,
                borderRadius: 4,
                color: mergeMode === m ? "rgba(140, 180, 255, 0.95)" : "rgba(150, 150, 170, 0.6)",
                fontSize: 10,
                padding: "2px 8px",
                cursor: "pointer",
                fontFamily: "monospace",
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* 最近一次 LLM 指令 */}
      <div style={{ marginBottom: 12, padding: "8px 10px", background: "rgba(30, 30, 40, 0.6)", borderRadius: 6 }}>
        <div style={{ color: "rgba(160, 220, 200, 0.8)", marginBottom: 4 }}>
          ── 最近 LLM 指令 ──
        </div>
        {event ? (
          <>
            <div>source: {event.source}</div>
            <div>time: {new Date(event.timestamp).toLocaleTimeString()}</div>
            <div style={{ marginTop: 4 }}>
              {event.instructions.transform && event.instructions.transform.length > 0 && (
                <div>
                  <span style={{ color: "#e8a878" }}>transform:</span>{" "}
                  {event.instructions.transform.map((t) => `${t.from}→${t.to}`).join(", ")}
                </div>
              )}
              {event.instructions.spawn && event.instructions.spawn.length > 0 && (
                <div>
                  <span style={{ color: "#a8e878" }}>spawn:</span>{" "}
                  {event.instructions.spawn.map((s) => `${s.text}[${s.emotion.join("/")}]`).join(", ")}
                </div>
              )}
              {event.instructions.remove && event.instructions.remove.length > 0 && (
                <div>
                  <span style={{ color: "#e87878" }}>remove:</span>{" "}
                  {event.instructions.remove.map((r) => r.text).join(", ")}
                </div>
              )}
              {event.instructions.move && event.instructions.move.length > 0 && (
                <div>
                  <span style={{ color: "#78c8e8" }}>move:</span>{" "}
                  {event.instructions.move.map((m) => `${m.word}→${m.toward}`).join(", ")}
                </div>
              )}
              {event.instructions.merge && event.instructions.merge.length > 0 && (
                <div>
                  <span style={{ color: "#c878e8" }}>merge:</span>{" "}
                  {event.instructions.merge.map((m) => `${m.words.join("+")}=${m.result}`).join(", ")}
                </div>
              )}
              {event.instructions.archetype_assignments && event.instructions.archetype_assignments.length > 0 && (
                <div>
                  <span style={{ color: "#e8e878" }}>archetype:</span>{" "}
                  {event.instructions.archetype_assignments.map((a) => `${a.text}=${a.archetype}`).join(", ")}
                </div>
              )}
              {event.instructions.dream_state_update && (
                <div>
                  <span style={{ color: "#78e8c8" }}>mood_update:</span>{" "}
                  {Object.entries(event.instructions.dream_state_update).map(([k, v]) => `${k}:${v > 0 ? "+" : ""}${v}`).join(", ")}
                </div>
              )}
              {!event.instructions.transform && !event.instructions.spawn && !event.instructions.remove && !event.instructions.move && !event.instructions.merge && !event.instructions.dream_state_update && (
                <div style={{ color: "rgba(150, 150, 170, 0.5)" }}>(空指令)</div>
              )}
            </div>
          </>
        ) : (
          <div style={{ color: "rgba(150, 150, 170, 0.5)" }}>（尚未收到）</div>
        )}
      </div>

      {/* 粒子列表 */}
      <div style={{ color: "rgba(160, 220, 200, 0.8)", marginBottom: 4 }}>
        ── 粒子列表 ──
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {sorted.length === 0 && (
          <div style={{ color: "rgba(150, 150, 170, 0.5)" }}>（空画布）</div>
        )}
        {sorted.map((p) => (
          <div
            key={p.id}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "2px 4px",
              borderRadius: 3,
              background: p.animation ? "rgba(40, 40, 50, 0.4)" : "transparent",
            }}
          >
            <span
              style={{
                color: ARCHETYPE_COLORS[p.archetype],
                minWidth: 52,
                fontSize: 10,
              }}
            >
              {p.archetype}
            </span>
            <span style={{ color: "rgba(220, 220, 240, 0.95)", minWidth: 60 }}>
              {p.text}
            </span>
            <span style={{ color: "rgba(150, 150, 170, 0.7)" }}>
              e:{p.energy.toFixed(2)}
            </span>
            <span style={{ color: "rgba(150, 150, 170, 0.7)" }}>
              a:{Math.floor(p.age)}s
            </span>
            {(p.dream_pressure ?? 0) > 0.01 && (
              <span style={{ color: "rgba(232, 168, 120, 0.7)", fontSize: 9 }}>
                p:{(p.dream_pressure ?? 0).toFixed(2)}
              </span>
            )}
            {p.fresh && (
              <span style={{ color: "#e8e878", fontSize: 9 }}>fresh</span>
            )}
            {p.semantic_neighbors && p.semantic_neighbors.length > 0 && (
              <span style={{ color: "rgba(120, 200, 232, 0.6)", fontSize: 9 }}>
                sn:{p.semantic_neighbors.join(",")}
              </span>
            )}
            {p.bonds && p.bonds.length > 0 && (
              <span style={{ color: "rgba(140, 180, 255, 0.8)", fontSize: 9 }}>
                bond:{p.bonds.length}
              </span>
            )}
            {p.animation && (
              <span style={{ color: "#e8a878", fontSize: 9 }}>
                {p.animation.type}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
