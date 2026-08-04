import { create } from "zustand";
import type { Particle, MutationEvent, DreamMood } from "shared/types";
import { DEFAULT_DREAM_MOOD } from "shared/archetypeDefaults";
import { DEFAULT_MODE_ID } from "shared/dreamModes";

export interface Viewport {
  offsetX: number;
  offsetY: number;
  scale: number;
}

// 梦境状态：用于 UI 反馈，显示用户输入后当前所处的阶段
export type DreamStatus =
  | "idle" // 空闲，等待用户输入
  | "dreaming" // 念头已发送，等待 LLM 响应
  | "manifesting" // 变化已到达，正在画面中显现
  | "silent"; // 超时未收到响应

// 念头队列项状态
export type ThoughtStatus = "queued" | "processing" | "done" | "failed";

export interface ThoughtItem {
  id: string; // requestId（后端返回）
  text: string; // 念头文本
  status: ThoughtStatus;
  createdAt: number;
}

interface DreamState {
  particles: Particle[];
  viewport: Viewport;
  // 是否正在拖拽平移
  panning: boolean;
  // 浮动输入框状态
  localInput: { active: boolean; x: number; y: number };
  // 视觉反馈效果列表
  effects: Effect[];
  // 粒子高亮 id（点击命中时）
  highlightedId: string | null;
  // 梦境阶段状态（UI 反馈用）
  dreamStatus: DreamStatus;
  // 最近一次 LLM 返回的变化指令（调试面板用）
  lastMutationEvent: MutationEvent | null;
  // 是否暂停（暂停时停止物理演化和生命周期，但保留画布渲染）
  paused: boolean;
  // 全局梦境氛围（16.9 Dream State）
  dreamMood: DreamMood;
  // 当前梦境模式
  modeId: string;
  // 念头队列（连续输入时串行处理）
  thoughtQueue: ThoughtItem[];
  // merge 模式：local=本地修饰词拼接，llm=交给 LLM merge 指令
  mergeMode: "local" | "llm";

  // actions
  addParticle: (p: Particle) => void;
  removeParticle: (id: string) => void;
  updateParticle: (id: string, patch: Partial<Particle>) => void;
  setParticles: (ps: Particle[]) => void;
  setViewport: (v: Partial<Viewport>) => void;
  setPanning: (p: boolean) => void;
  showLocalInput: (x: number, y: number) => void;
  hideLocalInput: () => void;
  addEffect: (e: Effect) => void;
  removeEffect: (id: string) => void;
  setHighlighted: (id: string | null) => void;
  setDreamStatus: (s: DreamStatus) => void;
  setLastMutationEvent: (e: MutationEvent | null) => void;
  setPaused: (p: boolean) => void;
  setDreamMood: (m: DreamMood) => void;
  updateDreamMood: (patch: Partial<DreamMood>) => void;
  setModeId: (id: string) => void;
  addThoughtToQueue: (text: string, id: string) => void;
  updateThoughtStatus: (id: string, status: ThoughtStatus) => void;
  removeThought: (id: string) => void;
  clearCompletedThoughts: () => void;
  setMergeMode: (m: "local" | "llm") => void;
}

export interface Effect {
  id: string;
  type: "ripple" | "tremor" | "sparkle";
  x: number;
  y: number;
  startTime: number;
  duration: number;
}

let particleIdCounter = 0;
export function genParticleId(): string {
  particleIdCounter += 1;
  return `p${Date.now().toString(36)}${particleIdCounter}`;
}

let effectIdCounter = 0;
export function genEffectId(): string {
  effectIdCounter += 1;
  return `e${Date.now().toString(36)}${effectIdCounter}`;
}

export function createDreamStore() {
  return create<DreamState>((set) => ({
  particles: [],
  viewport: { offsetX: 0, offsetY: 0, scale: 1 },
  panning: false,
  localInput: { active: false, x: 0, y: 0 },
  effects: [],
  highlightedId: null,
  dreamStatus: "idle",
  lastMutationEvent: null,
  paused: false,
  dreamMood: { ...DEFAULT_DREAM_MOOD },
  modeId: DEFAULT_MODE_ID,
  thoughtQueue: [],
  mergeMode: "local",

  addParticle: (p) => set((s) => ({ particles: [...s.particles, p] })),
  removeParticle: (id) =>
    set((s) => ({ particles: s.particles.filter((p) => p.id !== id) })),
  updateParticle: (id, patch) =>
    set((s) => ({
      particles: s.particles.map((p) =>
        p.id === id ? { ...p, ...patch } : p
      ),
    })),
  setParticles: (ps) => set({ particles: ps }),
  setViewport: (v) => set((s) => ({ viewport: { ...s.viewport, ...v } })),
  setPanning: (p) => set({ panning: p }),
  showLocalInput: (x, y) => set({ localInput: { active: true, x, y } }),
  hideLocalInput: () => set({ localInput: { active: false, x: 0, y: 0 } }),
  addEffect: (e) => set((s) => ({ effects: [...s.effects, e] })),
  removeEffect: (id) =>
    set((s) => ({ effects: s.effects.filter((e) => e.id !== id) })),
  setHighlighted: (id) => set({ highlightedId: id }),
  setDreamStatus: (s) => set({ dreamStatus: s }),
  setLastMutationEvent: (e) => set({ lastMutationEvent: e }),
  setPaused: (p) => set({ paused: p }),
  setDreamMood: (m) => set({ dreamMood: m }),
  updateDreamMood: (patch) =>
    set((s) => ({
      dreamMood: {
        calm: Math.max(0, Math.min(1, s.dreamMood.calm + (patch.calm ?? 0))),
        nostalgia: Math.max(0, Math.min(1, s.dreamMood.nostalgia + (patch.nostalgia ?? 0))),
        strangeness: Math.max(0, Math.min(1, s.dreamMood.strangeness + (patch.strangeness ?? 0))),
        instability: Math.max(0, Math.min(1, s.dreamMood.instability + (patch.instability ?? 0))),
      },
    })),
  setModeId: (id) => set({ modeId: id }),

  addThoughtToQueue: (text, id) =>
    set((s) => {
      // 入队时：如果当前没有 processing 项，将这个直接标记为 processing
      const hasProcessing = s.thoughtQueue.some((t) => t.status === "processing");
      const status: ThoughtStatus = hasProcessing ? "queued" : "processing";
      return {
        thoughtQueue: [...s.thoughtQueue, { id, text, status, createdAt: Date.now() }],
        dreamStatus: "dreaming",
      };
    }),
  updateThoughtStatus: (id, status) =>
    set((s) => {
      let queue = s.thoughtQueue.map((t) =>
        t.id === id ? { ...t, status } : t
      );
      // 如果一个 processing 完成，下一个 queued 应该变为 processing
      if (status === "done" || status === "failed") {
        const hasProcessing = queue.some((t) => t.status === "processing");
        if (!hasProcessing) {
          queue = queue.map((t) =>
            t.status === "queued" ? { ...t, status: "processing" } : t
          );
        }
      }
      // 派生 dreamStatus
      const anyProcessing = queue.some((t) => t.status === "processing");
      const anyQueued = queue.some((t) => t.status === "queued");
      let dreamStatus: DreamStatus = s.dreamStatus;
      if (anyProcessing) {
        dreamStatus = "dreaming";
      } else if (anyQueued) {
        dreamStatus = "dreaming";
      } else {
        dreamStatus = "idle";
      }
      return { thoughtQueue: queue, dreamStatus };
    }),
  removeThought: (id) =>
    set((s) => ({ thoughtQueue: s.thoughtQueue.filter((t) => t.id !== id) })),
  clearCompletedThoughts: () =>
    set((s) => ({
      thoughtQueue: s.thoughtQueue.filter(
        (t) => t.status !== "done" && t.status !== "failed"
      ),
    })),
  setMergeMode: (m) => set({ mergeMode: m }),
  }));
}

export const useDreamStore = createDreamStore();
