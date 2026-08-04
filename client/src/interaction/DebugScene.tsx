import { useRef, useEffect, useCallback } from "react";
import { createDreamStore, genParticleId } from "../stores/dreamStore";
import { AnimationEngine } from "../canvas/animationEngine";
import { render } from "../canvas/renderer";
import { createParticleDefaults } from "shared/archetypeDefaults";
import { DREAM_MODES } from "shared/dreamModes";
import type { Particle, Archetype } from "shared/types";

// 独立 store + engine（不干扰真实画布）
const debugStore = createDreamStore();
const debugEngine = new AnimationEngine(debugStore);

// 注入测试粒子（绕过 LLM：fresh:false，手动写 sn/latent/pressure）
function spawnTestParticle(
  text: string,
  archetype: Archetype,
  opts: {
    sn?: string[];
    latent?: string[];
    pressure?: number;
    energy?: number;
    age?: number;
    pos?: { x: number; y: number };
  } = {}
): Particle {
  const defaults = createParticleDefaults(archetype);
  return {
    id: genParticleId(),
    text,
    archetype,
    position: opts.pos ?? {
      x: 0.4 + Math.random() * 0.2,
      y: 0.4 + Math.random() * 0.2,
    },
    velocity: { x: 0, y: 0 },
    energy: opts.energy ?? 0.8,
    age: opts.age ?? 0,
    physics: defaults.physics,
    dream: defaults.dream,
    emotion: [],
    semantic_neighbors: opts.sn ?? [],
    latent_meaning: opts.latent,
    dream_pressure: opts.pressure,
    fresh: false,
  };
}

// 中心区域随机位置
function randomCenter(): { x: number; y: number } {
  return {
    x: 0.35 + Math.random() * 0.3,
    y: 0.35 + Math.random() * 0.3,
  };
}

// 粒子对：第一个随机，第二个靠近（dist ≈ 0.04，触发 bond/merge 距离阈值）
function randomPairPos(): [{ x: number; y: number }, { x: number; y: number }] {
  const p1 = randomCenter();
  const p2 = {
    x: Math.max(0.05, Math.min(0.95, p1.x + 0.04)),
    y: p1.y,
  };
  return [p1, p2];
}

const ARCHETYPE_COLORS: Record<Archetype, string> = {
  weather: "#7dc8e8",
  place: "#c8a878",
  object: "#a8c878",
  memory: "#c878a8",
  emotion: "#e8a878",
  thought: "#a8a8e8",
};

export function DebugScene({ onExit }: { onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // 订阅 debugStore 状态（独立于真实画布）
  const particles = debugStore((s) => s.particles);
  const modeId = debugStore((s) => s.modeId);
  const setModeId = debugStore((s) => s.setModeId);
  const mergeMode = debugStore((s) => s.mergeMode);
  const setMergeMode = debugStore((s) => s.setMergeMode);
  const dreamMood = debugStore((s) => s.dreamMood);
  const setDreamMood = debugStore((s) => s.setDreamMood);
  const addParticle = debugStore((s) => s.addParticle);
  const setParticles = debugStore((s) => s.setParticles);

  // Canvas DPI 适配
  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const dpr = window.devicePixelRatio || 1;
    const w = container.clientWidth;
    const h = container.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.scale(dpr, dpr);
    }
  }, []);

  // 启动独立 engine + 渲染循环
  useEffect(() => {
    setupCanvas();
    debugEngine.start();
    return () => {
      debugEngine.stop();
    };
  }, [setupCanvas]);

  // 容器尺寸变化
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => setupCanvas());
    ro.observe(container);
    return () => ro.disconnect();
  }, [setupCanvas]);

  // rAF 渲染循环（读 debugStore）
  useEffect(() => {
    let rafId: number;
    const draw = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const w = canvas.width / dpr;
          const h = canvas.height / dpr;
          const state = debugStore.getState();
          render(
            ctx,
            state.particles,
            state.viewport,
            state.effects,
            state.highlightedId,
            w,
            h,
            performance.now()
          );
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // === 效果注入 ===

  const injectBondPair = () => {
    const [p1, p2] = randomPairPos();
    // 用 place + memory（慢漂移），避免 weather rain 下落飘走导致 proximity 累积不到
    addParticle(spawnTestParticle("老屋", "place", { sn: ["余温"], pos: p1, energy: 0.8 }));
    addParticle(spawnTestParticle("余温", "memory", { sn: ["老屋"], pos: p2, energy: 0.8 }));
  };

  const injectMergePair = () => {
    const [p1, p2] = randomPairPos();
    addParticle(spawnTestParticle("门", "object", { pos: p1, energy: 0.8 }));
    addParticle(spawnTestParticle("钥匙", "object", { pos: p2, energy: 0.8 }));
  };

  const injectSplit = () => {
    addParticle(
      spawnTestParticle("门", "object", {
        latent: ["入口", "等待", "离开"],
        pressure: 0.96,
        pos: randomCenter(),
        energy: 0.8,
      })
    );
  };

  const injectReplicate = () => {
    addParticle(
      spawnTestParticle("雨", "weather", { energy: 0.9, pos: randomCenter() })
    );
  };

  const injectMutate = () => {
    addParticle(
      spawnTestParticle("雨", "weather", {
        latent: ["水", "湿", "冷"],
        pressure: 0.85,
        pos: randomCenter(),
        energy: 0.8,
      })
    );
  };

  const injectDissolve = () => {
    addParticle(
      spawnTestParticle("旧物", "object", {
        energy: 0.1,
        age: 50,
        pos: randomCenter(),
      })
    );
  };

  const handleClear = () => setParticles([]);

  const sorted = [...particles].sort((a, b) => b.energy - a.energy);

  const effectButtons = [
    { label: "+bond对", onClick: injectBondPair, hint: "互写 sn 靠近 → 2s 形成 bond" },
    { label: "+merge对", onClick: injectMergePair, hint: "无 sn 靠近 → 概率 merge" },
    { label: "+split", onClick: injectSplit, hint: "高 pressure + latent → split" },
    { label: "+replicate", onClick: injectReplicate, hint: "weather + 高能 → 概率 replicate" },
    { label: "+mutate", onClick: injectMutate, hint: "中 pressure + latent → mutate" },
    { label: "+消散", onClick: injectDissolve, hint: "低能 + 老 → 消散" },
  ];

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        display: "flex",
        background: "#0a0a0f",
        overflow: "hidden",
      }}
    >
      {/* 左侧调试面板 */}
      <div
        style={{
          width: 420,
          height: "100vh",
          background: "rgba(15, 15, 22, 0.95)",
          backdropFilter: "blur(12px)",
          borderRight: "1px solid rgba(100, 100, 130, 0.3)",
          overflowY: "auto",
          padding: 16,
          fontFamily: "monospace",
          fontSize: 11,
          color: "rgba(200, 200, 220, 0.85)",
          lineHeight: 1.6,
          boxSizing: "border-box",
          flexShrink: 0,
        }}
      >
        {/* 头部 */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginBottom: 14,
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontWeight: "bold",
              color: "rgba(220, 220, 240, 1)",
              fontSize: 13,
            }}
          >
            Debug Scene
          </span>
          <button
            onClick={onExit}
            title="返回真实画布"
            style={{
              background: "rgba(30, 30, 40, 0.8)",
              border: "1px solid rgba(100, 100, 130, 0.3)",
              borderRadius: 4,
              color: "rgba(200, 200, 220, 0.85)",
              fontSize: 10,
              padding: "4px 10px",
              cursor: "pointer",
              fontFamily: "monospace",
            }}
          >
            ← 返回
          </button>
        </div>

        {/* 场景控制 */}
        <section style={{ marginBottom: 16 }}>
          <div style={{ color: "rgba(160, 220, 200, 0.8)", marginBottom: 6 }}>
            ── 场景 ──
          </div>
          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            <button
              onClick={handleClear}
              style={{
                background: "rgba(30, 30, 40, 0.8)",
                border: "1px solid rgba(100, 100, 130, 0.3)",
                borderRadius: 4,
                color: "rgba(200, 200, 220, 0.85)",
                fontSize: 10,
                padding: "4px 8px",
                cursor: "pointer",
                fontFamily: "monospace",
              }}
            >
              清空画布
            </button>
            <button
              onClick={() => setMergeMode(mergeMode === "local" ? "llm" : "local")}
              style={{
                background: "rgba(30, 30, 40, 0.8)",
                border: "1px solid rgba(100, 100, 130, 0.3)",
                borderRadius: 4,
                color: "rgba(200, 200, 220, 0.85)",
                fontSize: 10,
                padding: "4px 8px",
                cursor: "pointer",
                fontFamily: "monospace",
              }}
            >
              merge: {mergeMode}
            </button>
          </div>
          <div style={{ marginBottom: 8 }}>
            <label style={{ color: "rgba(160, 220, 200, 0.8)" }}>模式: </label>
            <select
              value={modeId}
              onChange={(e) => setModeId(e.target.value)}
              style={{
                background: "rgba(30, 30, 40, 0.8)",
                color: "rgba(220, 220, 240, 0.95)",
                border: "1px solid rgba(100, 100, 130, 0.3)",
                borderRadius: 4,
                padding: "2px 6px",
                fontSize: 11,
                fontFamily: "monospace",
              }}
            >
              {DREAM_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          {/* mood 滑块 */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
            {(["calm", "nostalgia", "strangeness", "instability"] as const).map(
              (k) => (
                <div
                  key={k}
                  style={{ display: "flex", alignItems: "center", gap: 4 }}
                >
                  <span
                    style={{
                      color: "rgba(160, 220, 200, 0.8)",
                      fontSize: 9,
                      minWidth: 22,
                    }}
                  >
                    {k.slice(0, 3)}:
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={dreamMood[k]}
                    onChange={(e) =>
                      setDreamMood({ ...dreamMood, [k]: parseFloat(e.target.value) })
                    }
                    style={{ width: 70, accentColor: "rgba(120, 180, 255, 0.6)" }}
                  />
                  <span style={{ color: "rgba(150, 150, 170, 0.7)", fontSize: 9 }}>
                    {dreamMood[k].toFixed(2)}
                  </span>
                </div>
              )
            )}
          </div>
        </section>

        {/* 效果注入 */}
        <section style={{ marginBottom: 16 }}>
          <div style={{ color: "rgba(160, 220, 200, 0.8)", marginBottom: 6 }}>
            ── 效果注入（可叠加）──
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {effectButtons.map((b) => (
              <button
                key={b.label}
                onClick={b.onClick}
                title={b.hint}
                style={{
                  background: "rgba(40, 50, 70, 0.6)",
                  border: "1px solid rgba(120, 140, 180, 0.4)",
                  borderRadius: 4,
                  color: "rgba(180, 200, 240, 0.95)",
                  fontSize: 11,
                  padding: "6px 8px",
                  cursor: "pointer",
                  fontFamily: "monospace",
                }}
              >
                {b.label}
              </button>
            ))}
          </div>
          <div
            style={{ marginTop: 6, color: "rgba(150, 150, 170, 0.5)", fontSize: 9 }}
          >
            点击注入测试粒子，多种效果可同时存在
          </div>
        </section>

        {/* 粒子列表 */}
        <section>
          <div style={{ color: "rgba(160, 220, 200, 0.8)", marginBottom: 4 }}>
            ── 粒子列表 ({sorted.length}) ──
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
                <span
                  style={{ color: "rgba(220, 220, 240, 0.95)", minWidth: 60 }}
                >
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
        </section>
      </div>

      {/* 右侧画布（独立 store 驱动）*/}
      <div
        ref={containerRef}
        style={{ flex: 1, height: "100vh", position: "relative" }}
      >
        <canvas
          ref={canvasRef}
          style={{ display: "block", width: "100%", height: "100%" }}
        />
      </div>
    </div>
  );
}
