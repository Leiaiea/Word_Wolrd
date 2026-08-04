import React, { useRef, useEffect, useCallback } from "react";
import { useDreamStore } from "../stores/dreamStore";
import { render } from "./renderer";
import { animationEngine } from "./animationEngine";
import { zoomAt, screenToWorld } from "./viewport";
import { hitTest } from "../interaction/hitTest";
import { spawnRipple, spawnSparkle, createSeedParticle } from "../interaction/feedback";
import { LocalInput } from "../interaction/LocalInput";
import { genParticleId } from "../stores/dreamStore";

interface Props {
  onSeed: (text: string, worldX: number, worldY: number) => void;
}

export function DreamCanvas({ onSeed }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // 鼠标状态
  const mouseState = useRef({
    down: false,
    startX: 0,
    startY: 0,
    startTime: 0,
    panning: false,
    lastX: 0,
    lastY: 0,
  });

  // 惯性滑动
  const inertia = useRef({ vx: 0, vy: 0, active: false });

  const particles = useDreamStore((s) => s.particles);
  const viewport = useDreamStore((s) => s.viewport);
  const effects = useDreamStore((s) => s.effects);
  const highlightedId = useDreamStore((s) => s.highlightedId);
  const localInput = useDreamStore((s) => s.localInput);

  // Canvas 初始化 + DPI 适配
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

  // 初始化画布 + 启动动画引擎
  useEffect(() => {
    setupCanvas();
    animationEngine.start();
    return () => animationEngine.stop();
  }, [setupCanvas]);

  // 容器尺寸变化（分屏宽度变化 / 窗口 resize 都触发）
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => setupCanvas());
    ro.observe(container);
    return () => ro.disconnect();
  }, [setupCanvas]);

  // 渲染循环（由 store 变化驱动 + rAF）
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
          const state = useDreamStore.getState();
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

  // 惯性滑动
  useEffect(() => {
    let rafId: number;
    const tick = () => {
      if (inertia.current.active) {
        const { vx, vy } = inertia.current;
        if (Math.abs(vx) < 0.1 && Math.abs(vy) < 0.1) {
          inertia.current.active = false;
        } else {
          const { viewport, setViewport } = useDreamStore.getState();
          setViewport({
            offsetX: viewport.offsetX + vx,
            offsetY: viewport.offsetY + vy,
          });
          inertia.current.vx *= 0.92;
          inertia.current.vy *= 0.92;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // 鼠标事件
  const handleMouseDown = (e: React.MouseEvent) => {
    const { clientX, clientY } = e;
    mouseState.current = {
      down: true,
      startX: clientX,
      startY: clientY,
      startTime: Date.now(),
      panning: false,
      lastX: clientX,
      lastY: clientY,
    };
    inertia.current.active = false;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const ms = mouseState.current;
    if (!ms.down) return;
    const dx = e.clientX - ms.startX;
    const dy = e.clientY - ms.startY;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // 超过 5px 阈值 → 进入平移模式
    if (!ms.panning && dist > 5) {
      ms.panning = true;
      useDreamStore.getState().setPanning(true);
      useDreamStore.getState().hideLocalInput();
    }

    if (ms.panning) {
      const moveDx = e.clientX - ms.lastX;
      const moveDy = e.clientY - ms.lastY;
      const { viewport, setViewport } = useDreamStore.getState();
      setViewport({
        offsetX: viewport.offsetX + moveDx,
        offsetY: viewport.offsetY + moveDy,
      });
      // 记录速度用于惯性
      inertia.current.vx = moveDx;
      inertia.current.vy = moveDy;
    }

    ms.lastX = e.clientX;
    ms.lastY = e.clientY;
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    const ms = mouseState.current;
    ms.down = false;

    if (ms.panning) {
      useDreamStore.getState().setPanning(false);
      // 启动惯性
      if (Math.abs(inertia.current.vx) > 1 || Math.abs(inertia.current.vy) > 1) {
        inertia.current.active = true;
      }
      return;
    }

    // 判定为点击
    const dt = Date.now() - ms.startTime;
    if (dt < 300) {
      handleClick(e.clientX, e.clientY);
    }
  };

  const handleClick = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const screenX = clientX - rect.left;
    const screenY = clientY - rect.top;

    const { particles } = useDreamStore.getState();
    const hit = hitTest(particles, screenX, screenY);

    if (hit) {
      // 点击命中粒子 → 高亮 + 增加梦境压力（用户关注加速变形）
      useDreamStore.getState().setHighlighted(hit.id);
      useDreamStore.getState().updateParticle(hit.id, {
        dream_pressure: Math.min(1, (hit.dream_pressure ?? 0) + 0.15),
      });
      spawnSparkle(screenX, screenY);
      setTimeout(() => {
        if (useDreamStore.getState().highlightedId === hit.id) {
          useDreamStore.getState().setHighlighted(null);
        }
      }, 1500);
    } else {
      // 点击空白 → 显示浮动输入框
      spawnRipple(screenX, screenY);
      useDreamStore.getState().showLocalInput(screenX, screenY);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseScreen = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
    const deltaScale = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const { viewport, setViewport } = useDreamStore.getState();
    const dpr = window.devicePixelRatio || 1;
    const newVp = zoomAt(
      mouseScreen,
      deltaScale,
      viewport,
      canvas.width / dpr,
      canvas.height / dpr
    );
    setViewport(newVp);
  };

  // 浮动输入框提交
  const handleLocalSubmit = (text: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const li = useDreamStore.getState().localInput;
    const screenX = li.x - rect.left;
    const screenY = li.y - rect.top;
    const dpr = window.devicePixelRatio || 1;
    const world = screenToWorld(
      { x: screenX, y: screenY },
      useDreamStore.getState().viewport,
      canvas.width / dpr,
      canvas.height / dpr
    );

    // 前端立即创建粒子
    const particle = createSeedParticle(text, world.x, world.y);
    useDreamStore.getState().addParticle(particle);
    spawnSparkle(li.x, li.y);
    useDreamStore.getState().hideLocalInput();

    // 通知后端（Phase 2 接入）
    onSeed(text, world.x, world.y);
  };

  return (
    <div
      ref={containerRef}
      style={{ width: "100%", height: "100%", position: "relative" }}
    >
      <canvas
        ref={canvasRef}
        style={{
          display: "block",
          cursor: mouseState.current.panning ? "grabbing" : "default",
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
      />
      {localInput.active && (
        <LocalInput
          x={localInput.x}
          y={localInput.y}
          onSubmit={handleLocalSubmit}
          onCancel={() => useDreamStore.getState().hideLocalInput()}
        />
      )}
    </div>
  );
}
