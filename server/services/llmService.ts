import OpenAI from "openai";
import type {
  MutationInstructions,
  MutationEvent,
  Archetype,
} from "shared/types";
import {
  getSemanticField,
  buildCanvasSnapshot,
  markLLMCalled,
  incrementDailyCount,
  getDailyCount,
  DAILY_LIMIT,
  decayForgotten,
  getModeId,
} from "./semanticField";
import { buildSystemPrompt } from "../prompts/systemPrompt";
import { getModeById } from "shared/dreamModes";

// === Mock 兜底：无 API key 时用模式词库生成变化 ===
const EMOTIONS = ["期待", "失落", "温暖", "陌生", "怀念", "不安", "平静", "游离"];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function mockGenerate(): MutationInstructions {
  const field = getSemanticField();
  const particles = field.particles;
  const instructions: MutationInstructions = {};
  const mode = getModeById(getModeId());
  const words = mode.wordBank;

  if (particles.length === 0) {
    // 空画布：spawn 3-5 个初始词
    const count = 3 + Math.floor(Math.random() * 3);
    instructions.spawn = Array.from({ length: count }, () => ({
      text: pickRandom(words),
      emotion: [pickRandom(EMOTIONS)],
    }));
    return instructions;
  }

  // 有粒子时：随机 1-3 个变化
  const numChanges = 1 + Math.floor(Math.random() * 3);
  const usedTexts = new Set<string>();

  for (let i = 0; i < numChanges; i++) {
    const action = pickRandom(["transform", "spawn", "remove", "move", "merge"]);

    if (action === "transform" && particles.length > 0) {
      const p = pickRandom(particles);
      if (usedTexts.has(p.text)) continue;
      usedTexts.add(p.text);
      if (!instructions.transform) instructions.transform = [];
      instructions.transform.push({
        from: p.text,
        to: pickRandom(words),
      });
    } else if (action === "spawn") {
      if (!instructions.spawn) instructions.spawn = [];
      const nearParticle = particles.length > 0 ? pickRandom(particles) : null;
      instructions.spawn.push({
        text: pickRandom(words),
        emotion: [pickRandom(EMOTIONS)],
        near: nearParticle?.text,
      });
    } else if (action === "remove" && particles.length > 2) {
      const p = pickRandom(particles);
      if (usedTexts.has(p.text)) continue;
      usedTexts.add(p.text);
      if (!instructions.remove) instructions.remove = [];
      instructions.remove.push({
        text: p.text,
        fragments: p.text.split("").slice(0, 2),
      });
    } else if (action === "move" && particles.length > 1) {
      const p = pickRandom(particles);
      const target = pickRandom(particles);
      if (p.text === target.text || usedTexts.has(p.text)) continue;
      usedTexts.add(p.text);
      if (!instructions.move) instructions.move = [];
      instructions.move.push({ word: p.text, toward: target.text });
    } else if (action === "merge" && particles.length > 1) {
      const p1 = pickRandom(particles);
      const p2 = pickRandom(particles);
      if (p1.text === p2.text || usedTexts.has(p1.text) || usedTexts.has(p2.text))
        continue;
      usedTexts.add(p1.text);
      usedTexts.add(p2.text);
      if (!instructions.merge) instructions.merge = [];
      instructions.merge.push({
        words: [p1.text, p2.text],
        result: pickRandom(words),
        emotion: [pickRandom(EMOTIONS)],
      });
    }
  }

  return instructions;
}

// MiniMax OpenAI 兼容客户端（惰性初始化，确保 dotenv 已加载）
let _client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: process.env.MINIMAX_API_KEY || "",
      baseURL: "https://api.minimaxi.com/v1",
    });
  }
  return _client;
}

const MODEL = "MiniMax-M1";

// function calling 工具定义
const tools = [
  {
    type: "function" as const,
    function: {
      name: "emit_dream_mutation",
      description: "输出下一刻的梦境变化指令",
      parameters: {
        type: "object",
        properties: {
          keep: {
            type: "array",
            items: { type: "string" },
            description: "保持不变的粒子文本",
          },
          transform: {
            type: "array",
            items: {
              type: "object",
              properties: {
                from: { type: "string" },
                to: { type: "string" },
              },
              required: ["from", "to"],
            },
          },
          spawn: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                emotion: {
                  type: "array",
                  items: { type: "string" },
                },
                near: { type: "string", description: "邻近粒子文本" },
              },
              required: ["text", "emotion"],
            },
          },
          remove: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                fragments: {
                  type: "array",
                  items: { type: "string" },
                },
              },
              required: ["text", "fragments"],
            },
          },
          move: {
            type: "array",
            items: {
              type: "object",
              properties: {
                word: { type: "string" },
                toward: { type: "string" },
              },
              required: ["word", "toward"],
            },
          },
          merge: {
            type: "array",
            items: {
              type: "object",
              properties: {
                words: {
                  type: "array",
                  items: { type: "string" },
                  description: "要融合的两个词",
                },
                result: { type: "string" },
                emotion: {
                  type: "array",
                  items: { type: "string" },
                },
              },
              required: ["words", "result", "emotion"],
            },
          },
          archetype_assignments: {
            type: "array",
            description: "为标记为 fresh 的新粒子推断 archetype 和语义邻居（仅对 fresh 粒子）",
            items: {
              type: "object",
              properties: {
                text: { type: "string", description: "粒子文本" },
                archetype: {
                  type: "string",
                  enum: ["weather", "place", "object", "memory", "emotion", "thought"],
                },
                semantic_neighbors: {
                  type: "array",
                  items: { type: "string" },
                  description: "语义关联词（可来自画布或新词）",
                },
                latent_meaning: {
                  type: "array",
                  items: { type: "string" },
                  description: "该词的潜在意义维度（2-3个），如'门'→['等待','入口','离开']",
                },
                symbolic: {
                  type: "array",
                  items: { type: "string" },
                  description: "象征层：集体原型意义（2-4个），如'门'→['选择','离开','秘密']",
                },
              },
              required: ["text", "archetype"],
            },
          },
          dream_state_update: {
            type: "object",
            description: "微调梦境氛围（增量，-0.2 到 +0.2）",
            properties: {
              calm: { type: "number", description: "平静度增量" },
              nostalgia: { type: "number", description: "怀旧度增量" },
              strangeness: { type: "number", description: "陌生度增量" },
              instability: { type: "number", description: "不稳定度增量" },
            },
          },
        },
      },
    },
  },
];

// 构造 user message
function buildUserMessage(): string {
  const snapshot = buildCanvasSnapshot();
  const mode = getModeById(getModeId());
  return `## 当前画布状态

梦境模式：${mode.label}（${mode.description}）

粒子：
${snapshot.particles}

最近念头：[${snapshot.thoughts}]

语义气候：${snapshot.climate}

梦境氛围：calm:${snapshot.mood.calm.toFixed(2)} nostalgia:${snapshot.mood.nostalgia.toFixed(2)} strangeness:${snapshot.mood.strangeness.toFixed(2)} instability:${snapshot.mood.instability.toFixed(2)}

${snapshot.forgotten ? `已消散的痕迹（可能影响新词生成）：[${snapshot.forgotten}]` : ""}

粒子总数：${snapshot.particleCount}

---

请输出下一刻的梦境变化。记住：渐进、模糊、有情绪但不说破。所有生成的新词必须符合"${mode.label}"的风格。`;
}

// 校验指令：过滤引用不存在粒子的指令，限制 text 长度
function validateInstructions(
  instructions: MutationInstructions
): MutationInstructions {
  // 规范化：M1 偶尔把数组字段返回成对象/字符串/null，统一置 undefined 让下方 if 守卫跳过
  const arrayKeys = ["keep","transform","spawn","remove","move","merge","archetype_assignments"] as const;
  for (const k of arrayKeys) {
    if (!Array.isArray((instructions as any)[k])) {
      (instructions as any)[k] = undefined;
    }
  }

  const field = getSemanticField();
  const existingTexts = new Set(field.particles.map((p) => p.text));
  // spawn 指令里即将创建的文本——archetype_assignments 可以引用它们
  const spawnTexts = new Set(
    (instructions.spawn || []).map((s) => s.text)
  );
  const valid: MutationInstructions = {};

  if (instructions.keep) {
    valid.keep = instructions.keep.filter((t) => existingTexts.has(t));
  }

  if (instructions.transform) {
    valid.transform = instructions.transform
      .filter((t) => existingTexts.has(t.from))
      .map((t) => ({
        from: t.from,
        to: (t.to || "").slice(0, 20),
      }))
      .filter((t) => t.to.length > 0);
  }

  if (instructions.spawn) {
    valid.spawn = instructions.spawn
      .map((s) => ({
        text: (s.text || "").slice(0, 20),
        emotion: Array.isArray(s.emotion) ? s.emotion.slice(0, 2) : [],
        near: s.near,
      }))
      .filter((s) => s.text.length > 0);
  }

  if (instructions.remove) {
    valid.remove = instructions.remove
      .filter((r) => existingTexts.has(r.text))
      .map((r) => ({
        text: r.text,
        fragments: Array.isArray(r.fragments)
          ? r.fragments.slice(0, 3).map((f) => f.slice(0, 10))
          : r.text.split("").slice(0, 2),
      }));
  }

  if (instructions.move) {
    valid.move = instructions.move
      .filter((m) => existingTexts.has(m.word) && existingTexts.has(m.toward))
      .map((m) => ({ word: m.word, toward: m.toward }));
  }

  if (instructions.merge) {
    valid.merge = instructions.merge
      .filter(
        (m) =>
          Array.isArray(m.words) &&
          m.words.length === 2 &&
          existingTexts.has(m.words[0]) &&
          existingTexts.has(m.words[1]) &&
          m.words[0] !== m.words[1]
      )
      .map((m) => ({
        words: [m.words[0], m.words[1]] as [string, string],
        result: (m.result || "").slice(0, 20),
        emotion: Array.isArray(m.emotion) ? m.emotion.slice(0, 2) : [],
      }))
      .filter((m) => m.result.length > 0);
  }

  // archetype_assignments: 只对 fresh 粒子（已存在的 或 spawn 即将创建的）
  const validArchetypes = ["weather", "place", "object", "memory", "emotion", "thought"];
  if (instructions.archetype_assignments) {
    valid.archetype_assignments = instructions.archetype_assignments
      .filter(
        (a) =>
          (existingTexts.has(a.text) || spawnTexts.has(a.text)) &&
          validArchetypes.includes(a.archetype)
      )
      .map((a) => ({
        text: a.text,
        archetype: a.archetype as any,
        semantic_neighbors: Array.isArray(a.semantic_neighbors)
          ? a.semantic_neighbors.slice(0, 5)
          : [],
        latent_meaning: Array.isArray(a.latent_meaning)
          ? a.latent_meaning.slice(0, 3)
          : [],
        symbolic: Array.isArray(a.symbolic)
          ? a.symbolic.slice(0, 4)
          : [],
      }));
  }

  // dream_state_update: 微调氛围（增量，clamp -0.3 到 +0.3）
  if (instructions.dream_state_update) {
    const u = instructions.dream_state_update;
    const validDims = ["calm", "nostalgia", "strangeness", "instability"] as const;
    const cleaned: Record<string, number> = {};
    for (const dim of validDims) {
      if (typeof u[dim] === "number") {
        cleaned[dim] = Math.max(-0.3, Math.min(0.3, u[dim]));
      }
    }
    if (Object.keys(cleaned).length > 0) {
      valid.dream_state_update = cleaned;
    }
  }

  return valid;
}

// 兜底解析：从 content 文本中提取 JSON
function fallbackParse(content: string): MutationInstructions {
  try {
    // 尝试提取 {...} 片段
    const match = content.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
  } catch {
    // 忽略
  }
  return {};
}

// 主入口：生成梦境变化
export async function generateMutation(
  source: "global" | "local" | "tick"
): Promise<MutationEvent | null> {
  decayForgotten();

  // 无 API key：走 mock 兜底，保证空画布也能体验
  if (!process.env.MINIMAX_API_KEY) {
    console.log("[LLM] 无 API key，使用 mock 生成变化");
    const instructions = mockGenerate();
    markLLMCalled();
    return {
      source,
      instructions,
      climate: getSemanticField().climate,
      mood: getSemanticField().mood,
      timestamp: Date.now(),
    };
  }

  // 每日限额
  if (getDailyCount() >= DAILY_LIMIT) {
    console.log("[LLM] 达到每日限额，跳过");
    return null;
  }

  const snapshot = buildCanvasSnapshot();
  console.log(
    "[LLM] 调用 MiniMax-M1，source:",
    source,
    "粒子数:",
    snapshot.particleCount
  );

  let instructions: MutationInstructions;

  try {
    const response = await getClient().chat.completions.create({
      model: MODEL,
      messages: [
        { role: "system", content: buildSystemPrompt(getModeId()) },
        { role: "user", content: buildUserMessage() },
      ],
      tools,
      tool_choice: { type: "function", function: { name: "emit_dream_mutation" } },
      temperature: 0.9,
      max_tokens: 3000,
    });

    const choice = response.choices[0];
    if (!choice) {
      console.warn("[LLM] 无响应");
      return null;
    }

    // Layer 1: function calling 结果
    if (choice.message.tool_calls && choice.message.tool_calls.length > 0) {
      const args = choice.message.tool_calls[0].function.arguments;
      instructions = JSON.parse(args);
      console.log("[LLM] function calling 成功");
    } else if (choice.message.content) {
      // Layer 2: 兜底解析
      instructions = fallbackParse(choice.message.content);
      console.log("[LLM] 使用兜底解析");
    } else {
      // Layer 3: 安全兜底
      instructions = {};
      console.log("[LLM] 无内容，返回空指令");
    }
  } catch (err) {
    console.error("[LLM] 调用失败:", err);
    // 安全兜底：不破坏当前画布
    return null;
  }

  // 校验指令
  const validated = validateInstructions(instructions);

  markLLMCalled();
  incrementDailyCount();

  console.log(
    "[LLM] 每日调用:",
    getDailyCount(),
    "指令:",
    JSON.stringify(validated).slice(0, 200)
  );

  return {
    source,
    instructions: validated,
    climate: getSemanticField().climate,
    mood: getSemanticField().mood,
    timestamp: Date.now(),
  };
}
