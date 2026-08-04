import type { Particle } from "shared/types";

// 命中检测：从后往前遍历（后渲染的在上层），检查屏幕坐标是否落在粒子 bbox 内
export function hitTest(
  particles: Particle[],
  screenX: number,
  screenY: number
): Particle | null {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    if (!p._bbox) continue;
    const { x, y, w, h } = p._bbox;
    if (
      screenX >= x &&
      screenX <= x + w &&
      screenY >= y &&
      screenY <= y + h
    ) {
      return p;
    }
  }
  return null;
}
