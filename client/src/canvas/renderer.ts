import type { Particle } from "shared/types";
import type { Viewport, Effect } from "../stores/dreamStore";
import { worldToScreen } from "./viewport";

const BG_COLOR = "#0a0a0f";
const TEXT_COLOR = "rgba(220, 220, 240, 1)";
const HIGHLIGHT_COLOR = "rgba(255, 240, 200, 1)";

// 能量 → 字号
function energyToFontSize(energy: number, scale: number): number {
  return (12 + energy * 36) * scale;
}

// 能量 + 年龄 + 动画 → 透明度
function computeOpacity(p: Particle): number {
  let opacity = 0.4 + p.energy * 0.6;
  // 年龄影响：老化开始消散
  if (p.age > 60) {
    opacity *= Math.max(0, 1 - (p.age - 60) / 60);
  }
  // 动画状态
  if (p.animation) {
    const { type, progress } = p.animation;
    if (type === "spawn") {
      opacity *= progress;
    } else if (type === "remove") {
      opacity *= 1 - progress;
    } else if (type === "transform") {
      // 前半段旧词渐隐，后半段新词渐显
      opacity *= progress < 0.5 ? 1 - progress * 1.6 : (progress - 0.5) * 1.6;
    }
  }
  return Math.max(0, Math.min(1, opacity));
}

// 17.2 Breathe：按 archetype 的周期振荡
// 每个粒子有独立相位（用 id hash），避免所有粒子同步呼吸
function particlePhase(p: Particle): number {
  let hash = 0;
  for (let i = 0; i < p.id.length; i++) {
    hash = (hash * 31 + p.id.charCodeAt(i)) % 9973;
  }
  return (hash / 9973) * Math.PI * 2;
}

// 返回 breathe 对渲染参数的调制：scaleMod（字号缩放）、opacityMod（透明度叠加）、blurMod（模糊叠加）
function applyBreathe(p: Particle, now: number): {
  scaleMod: number;
  opacityMod: number;
  blurMod: number;
} {
  // 动画中的粒子不呼吸（动画自己控制视觉）
  if (p.animation) return { scaleMod: 1, opacityMod: 0, blurMod: 0 };

  const phase = particlePhase(p);
  const t = now / 1000;

  switch (p.archetype) {
    case "emotion": {
      // 情绪类：透明度呼吸（缓慢，幅度大）
      const breath = Math.sin(t * 0.8 + phase) * 0.5 + 0.5; // 0-1
      return {
        scaleMod: 1,
        opacityMod: (breath - 0.5) * 0.3, // -0.15 ~ +0.15
        blurMod: 0,
      };
    }
    case "memory": {
      // 记忆类：模糊度变化（像回忆时清晰/模糊交替）
      const breath = Math.sin(t * 0.5 + phase) * 0.5 + 0.5;
      return {
        scaleMod: 1,
        opacityMod: 0,
        blurMod: breath * 1.5, // 0 ~ 1.5px
      };
    }
    case "weather": {
      // 天气类：大小膨胀收缩（像云在呼吸）
      const breath = Math.sin(t * 0.4 + phase) * 0.5 + 0.5;
      return {
        scaleMod: 0.9 + breath * 0.2, // 0.9 ~ 1.1
        opacityMod: 0,
        blurMod: 0,
      };
    }
    case "place": {
      // 地点类：极慢轻微缩放（像建筑在呼吸，几乎察觉不到）
      const breath = Math.sin(t * 0.2 + phase) * 0.5 + 0.5;
      return {
        scaleMod: 0.98 + breath * 0.04, // 0.98 ~ 1.02
        opacityMod: 0,
        blurMod: 0,
      };
    }
    case "object": {
      // 物体类：能量光晕脉动（通过 shadowBlur 间接体现，这里用 scale 微调）
      const breath = Math.sin(t * 1.2 + phase) * 0.5 + 0.5;
      return {
        scaleMod: 1 + breath * 0.03, // 1 ~ 1.03
        opacityMod: 0,
        blurMod: 0,
      };
    }
    case "thought": {
      // 思绪类：透明度 + 轻微模糊（像念头时隐时现）
      const breath = Math.sin(t * 1.0 + phase) * 0.5 + 0.5;
      return {
        scaleMod: 1,
        opacityMod: (breath - 0.5) * 0.2, // -0.1 ~ +0.1
        blurMod: (1 - breath) * 0.8, // 0 ~ 0.8px
      };
    }
    default:
      return { scaleMod: 1, opacityMod: 0, blurMod: 0 };
  }
}

export function render(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  viewport: Viewport,
  effects: Effect[],
  highlightedId: string | null,
  canvasWidth: number,
  canvasHeight: number,
  now: number
) {
  // 清屏
  ctx.fillStyle = BG_COLOR;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // 绘制效果（涟漪等，在粒子下方）
  for (const effect of effects) {
    drawEffect(ctx, effect, now);
  }

  // 17.3 绘制 bond 连线（在粒子下方，非常淡）
  drawBonds(ctx, particles, viewport, canvasWidth, canvasHeight, now);

  // 绘制粒子
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const p of particles) {
    const screen = worldToScreen(
      p.position,
      viewport,
      canvasWidth,
      canvasHeight
    );
    // 17.2 Breathe：按 archetype 周期振荡
    const breathe = applyBreathe(p, now);
    const fontSize = energyToFontSize(p.energy, viewport.scale) * breathe.scaleMod;
    let opacity = computeOpacity(p) + breathe.opacityMod;
    opacity = Math.max(0, Math.min(1, opacity));
    const isHighlighted = p.id === highlightedId;

    // 动画中的位置偏移
    let drawX = screen.x;
    let drawY = screen.y;
    if (p.animation?.type === "remove") {
      // 消散时上飘
      drawY -= p.animation.progress * 30;
    } else if (
      (p.animation?.type === "move" || p.animation?.type === "merge") &&
      p.animation.targetPos
    ) {
      // 移动/融合时缓动到目标
      const target = worldToScreen(
        p.animation.targetPos,
        viewport,
        canvasWidth,
        canvasHeight
      );
      const t = easeInOutCubic(p.animation.progress);
      drawX = screen.x + (target.x - screen.x) * t;
      drawY = screen.y + (target.y - screen.y) * t;
    }

    // 决定渲染的文本（transform 动画前半段旧词，后半段新词）
    let text = p.text;
    if (p.animation?.type === "transform") {
      text =
        p.animation.progress < 0.5
          ? p.animation.fromText ?? p.text
          : p.animation.toText ?? p.text;
    }

    // transform / merge 动画时使用模糊滤镜
    let blurAmount = 0;
    if (p.animation?.type === "transform") {
      // 中间最模糊
      blurAmount = Math.sin(p.animation.progress * Math.PI) * 4;
    } else if (p.animation?.type === "merge") {
      blurAmount = Math.sin(p.animation.progress * Math.PI) * 3;
    } else if (p.animation?.type === "spawn" && p.animation.progress < 0.3) {
      blurAmount = (1 - p.animation.progress / 0.3) * 3;
    }
    // 17.2 Breathe：叠加呼吸模糊（memory / thought）
    blurAmount += breathe.blurMod;

    ctx.save();
    if (blurAmount > 0.1) {
      ctx.filter = `blur(${blurAmount}px)`;
    }

    // 高亮光晕
    if (isHighlighted) {
      ctx.shadowColor = HIGHLIGHT_COLOR;
      ctx.shadowBlur = 20;
    } else if (p.energy > 0.7) {
      // 高能量粒子微光
      ctx.shadowColor = "rgba(180, 180, 220, 0.4)";
      ctx.shadowBlur = 8;
    }

    ctx.font = `${fontSize}px "PingFang SC", "Noto Serif SC", "Songti SC", serif`;
    ctx.fillStyle = isHighlighted
      ? `rgba(255, 240, 200, ${opacity})`
      : `rgba(220, 220, 240, ${opacity})`;

    // thought 类：轻微旋转
    if (p.archetype === "thought") {
      const rotation = Math.sin(now / 3000 + p.position.x * 10) * 0.1;
      ctx.translate(drawX, drawY);
      ctx.rotate(rotation);
      ctx.fillText(text, 0, 0);
      ctx.rotate(-rotation);
      ctx.translate(-drawX, -drawY);
    } else {
      ctx.fillText(text, drawX, drawY);
    }

    ctx.restore();

    // 记录 bbox（屏幕坐标，用于命中检测）
    const metrics = ctx.measureText(text);
    const w = metrics.width;
    const h = fontSize;
    p._bbox = { x: drawX - w / 2, y: drawY - h / 2, w, h };

    // 消散动画后期：绘制碎片
    if (
      p.animation?.type === "remove" &&
      p.animation.progress > 0.7 &&
      p.animation.fragments
    ) {
      drawFragments(ctx, p, drawX, drawY, fontSize, opacity, now);
    }
  }
}

function drawFragments(
  ctx: CanvasRenderingContext2D,
  p: Particle,
  centerX: number,
  centerY: number,
  fontSize: number,
  baseOpacity: number,
  now: number
) {
  if (!p.animation?.fragments) return;
  const progress = p.animation.progress;
  const fragmentOpacity = (1 - progress) * 0.5;

  ctx.save();
  ctx.font = `${fontSize * 0.6}px "PingFang SC", serif`;
  ctx.fillStyle = `rgba(180, 180, 210, ${fragmentOpacity})`;

  p.animation.fragments.forEach((frag: string, i: number) => {
    const angle = (i / p.animation!.fragments!.length) * Math.PI * 2;
    const dist = (progress - 0.7) * 80;
    const fx = centerX + Math.cos(angle) * dist;
    const fy = centerY + Math.sin(angle) * dist - (progress - 0.7) * 20;
    ctx.fillText(frag, fx, fy);
  });
  ctx.restore();
}

// 17.3 绘制 bond 连线：已建立关系的粒子之间的淡线
function drawBonds(
  ctx: CanvasRenderingContext2D,
  particles: Particle[],
  viewport: Viewport,
  canvasWidth: number,
  canvasHeight: number,
  now: number
) {
  const drawn = new Set<string>(); // 避免重复绘制同一对
  const t = now / 1000;

  for (const p of particles) {
    if (!p.bonds || p.bonds.length === 0) continue;
    if (p.animation) continue; // 动画中的粒子不画 bond

    for (const otherId of p.bonds) {
      const key = p.id < otherId ? `${p.id}|${otherId}` : `${otherId}|${p.id}`;
      if (drawn.has(key)) continue;

      const other = particles.find((q) => q.id === otherId);
      if (!other || other.animation) continue;

      drawn.add(key);

      const s1 = worldToScreen(p.position, viewport, canvasWidth, canvasHeight);
      const s2 = worldToScreen(other.position, viewport, canvasWidth, canvasHeight);

      // 透明度：基于双方能量 + 呼吸（bond 罕见，形成后应明显可见）
      const energyMin = Math.min(p.energy, other.energy);
      const breath = Math.sin(t * 0.8 + p.position.x * 5) * 0.5 + 0.5; // 0-1 呼吸
      const baseOpacity = Math.min(0.8, energyMin * 0.4 + 0.3);
      const opacity = baseOpacity * (0.4 + breath * 0.6); // 呼吸调制 40%-100%

      if (opacity < 0.05) continue;

      ctx.save();
      ctx.lineCap = "round";
      // 渐变：中间实，两端透明
      const grad = ctx.createLinearGradient(s1.x, s1.y, s2.x, s2.y);
      grad.addColorStop(0, "rgba(200, 215, 255, 0)");
      grad.addColorStop(0.3, `rgba(200, 215, 255, ${opacity * 0.7})`);
      grad.addColorStop(0.5, `rgba(230, 240, 255, ${opacity})`);
      grad.addColorStop(0.7, `rgba(200, 215, 255, ${opacity * 0.7})`);
      grad.addColorStop(1, "rgba(200, 215, 255, 0)");
      // 朦胧外层：模糊+粗+淡，弥散发光
      ctx.filter = "blur(4px)";
      ctx.strokeStyle = `rgba(180, 200, 255, ${opacity * 0.35})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
      ctx.filter = "none";
      // 内层光芯：渐变，中间实两端透明
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawEffect(
  ctx: CanvasRenderingContext2D,
  effect: Effect,
  now: number
) {
  const elapsed = now - effect.startTime;
  if (elapsed > effect.duration) return;
  const progress = elapsed / effect.duration;

  if (effect.type === "ripple") {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const ringProgress = Math.max(0, progress - i * 0.15);
      if (ringProgress > 1) continue;
      const radius = ringProgress * 60;
      const opacity = (1 - ringProgress) * 0.3;
      ctx.strokeStyle = `rgba(200, 200, 240, ${opacity})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (effect.type === "sparkle") {
    ctx.save();
    const opacity = (1 - progress) * 0.6;
    ctx.fillStyle = `rgba(255, 240, 200, ${opacity})`;
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, 3 * (1 - progress), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
