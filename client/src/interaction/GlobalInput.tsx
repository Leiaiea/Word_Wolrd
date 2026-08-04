import React, { useState, useRef } from "react";
import { useDreamStore } from "../stores/dreamStore";
import type { DreamStatus } from "../stores/dreamStore";

interface Props {
  onSubmit: (thought: string) => void;
}

// 根据梦境状态计算输入框的边框 + 阴影样式
function getInputVisual(dreamStatus: DreamStatus, focused: boolean) {
  // dreaming 优先级最高（无论是否 focused 都显示呼吸光晕）
  if (dreamStatus === "dreaming") {
    return {
      className: "dreaming",
      border: "1px solid rgba(180, 180, 240, 0.35)",
      boxShadow: "0 0 20px rgba(180, 180, 240, 0.12)",
    };
  }
  if (dreamStatus === "manifesting") {
    return {
      className: "manifesting",
      border: "1px solid rgba(255, 240, 200, 0.5)",
      boxShadow: "0 0 24px rgba(255, 240, 200, 0.2)",
    };
  }
  if (dreamStatus === "silent") {
    return {
      className: "",
      border: "1px solid rgba(80, 80, 90, 0.4)",
      boxShadow: "none",
    };
  }
  // idle：保持原有的 focused/unfocused 行为
  return {
    className: focused ? "focused" : "",
    border: `1px solid ${
      focused ? "rgba(180, 180, 240, 0.4)" : "rgba(80, 80, 100, 0.3)"
    }`,
    boxShadow: focused ? "0 0 20px rgba(180, 180, 240, 0.15)" : "none",
  };
}

// 各阶段在输入框内显示的半透明状态文案
const STATUS_PLACEHOLDER: Partial<Record<Exclude<DreamStatus, "idle">, string>> = {
  dreaming: "梦境正在演化…",
  manifesting: "变化正在显现",
  silent: "梦境暂时沉默",
};

export function GlobalInput({ onSubmit }: Props) {
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dreamStatus = useDreamStore((s) => s.dreamStatus);

  // 提交动画：光点向上飘散
  const [floatText, setFloatText] = useState<string | null>(null);

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setFloatText(trimmed);
    onSubmit(trimmed);
    setValue("");

    // 光点飘散动画后清除
    setTimeout(() => {
      setFloatText(null);
      setSubmitting(false);
    }, 1000);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const visual = getInputVisual(dreamStatus, focused);
  // 输入框为空且处于非 idle 状态时，用 placeholder 显示状态文案
  const statusPlaceholder =
    dreamStatus !== "idle" && !value ? STATUS_PLACEHOLDER[dreamStatus] : "";

  return (
    <div
      style={{
        position: "fixed",
        bottom: 40,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 100,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
      }}
    >
      {/* 全局动画 keyframes */}
      <style>{`
        @keyframes floatUp {
          0% { opacity: 0.8; transform: translateX(-50%) translateY(0); }
          100% { opacity: 0; transform: translateX(-50%) translateY(-40px); }
        }
        @keyframes dreamBreath {
          0%, 100% {
            border-color: rgba(180, 180, 240, 0.2);
            box-shadow: 0 0 12px rgba(180, 180, 240, 0.08);
          }
          50% {
            border-color: rgba(180, 180, 240, 0.5);
            box-shadow: 0 0 28px rgba(180, 180, 240, 0.22);
          }
        }
        @keyframes manifestFade {
          0% {
            border-color: rgba(255, 240, 200, 0.6);
            box-shadow: 0 0 28px rgba(255, 240, 200, 0.25);
          }
          100% {
            border-color: rgba(180, 180, 240, 0.4);
            box-shadow: 0 0 20px rgba(180, 180, 240, 0.15);
          }
        }
        @keyframes statusPulse {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 0.6; }
        }
      `}</style>

      {/* 光点飘散动画 */}
      {floatText && (
        <div
          style={{
            position: "absolute",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            color: "rgba(200, 200, 240, 0.6)",
            fontSize: 14,
            pointerEvents: "none",
            animation: "floatUp 1s ease-out forwards",
            whiteSpace: "nowrap",
          }}
        >
          {floatText}
        </div>
      )}

      <div
        className={visual.className}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "10px 20px",
          background: "rgba(20, 20, 30, 0.7)",
          backdropFilter: "blur(8px)",
          borderRadius: 24,
          border: visual.border,
          boxShadow: visual.boxShadow,
          transition: "border-color 0.4s ease, box-shadow 0.4s ease",
          ...(dreamStatus === "dreaming"
            ? { animation: "dreamBreath 4s ease-in-out infinite" }
            : {}),
          ...(dreamStatus === "manifesting"
            ? { animation: "manifestFade 4s ease-out forwards" }
            : {}),
        }}
      >
        <span
          style={{
            color: "rgba(150, 150, 180, 0.8)",
            fontSize: 14,
            fontFamily: '"PingFang SC", serif',
          }}
        >
          想到：
        </span>
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={statusPlaceholder}
          style={{
            background: "transparent",
            border: "none",
            outline: "none",
            color: "rgba(220, 220, 240, 0.95)",
            fontSize: 15,
            fontFamily: '"PingFang SC", serif',
            width: 300,
            caretColor: "rgba(200, 200, 240, 0.8)",
            ...(dreamStatus === "dreaming"
              ? {
                  animation: "statusPulse 4s ease-in-out infinite",
                }
              : {}),
          }}
        />
      </div>
    </div>
  );
}
