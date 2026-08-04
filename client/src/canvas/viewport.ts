import type { Viewport } from "../stores/dreamStore";

// 世界坐标 (0-1 归一化) → 屏幕坐标
export function worldToScreen(
  world: { x: number; y: number },
  viewport: Viewport,
  canvasWidth: number,
  canvasHeight: number
): { x: number; y: number } {
  return {
    x: world.x * canvasWidth * viewport.scale + viewport.offsetX,
    y: world.y * canvasHeight * viewport.scale + viewport.offsetY,
  };
}

// 屏幕坐标 → 世界坐标 (0-1 归一化)
export function screenToWorld(
  screen: { x: number; y: number },
  viewport: Viewport,
  canvasWidth: number,
  canvasHeight: number
): { x: number; y: number } {
  return {
    x: (screen.x - viewport.offsetX) / (canvasWidth * viewport.scale),
    y: (screen.y - viewport.offsetY) / (canvasHeight * viewport.scale),
  };
}

// 滚轮缩放：以鼠标位置为中心
export function zoomAt(
  mouseScreen: { x: number; y: number },
  deltaScale: number,
  viewport: Viewport,
  canvasWidth: number,
  canvasHeight: number
): Viewport {
  const newScale = Math.max(0.3, Math.min(3, viewport.scale * deltaScale));
  // 保持鼠标对应的世界坐标不变
  const worldBefore = screenToWorld(
    mouseScreen,
    viewport,
    canvasWidth,
    canvasHeight
  );
  const newOffsetX =
    mouseScreen.x - worldBefore.x * canvasWidth * newScale;
  const newOffsetY =
    mouseScreen.y - worldBefore.y * canvasHeight * newScale;
  return {
    offsetX: newOffsetX,
    offsetY: newOffsetY,
    scale: newScale,
  };
}
