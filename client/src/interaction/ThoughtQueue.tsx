import { useState, useEffect } from "react";
import { useDreamStore } from "../stores/dreamStore";
import type { ThoughtItem } from "../stores/dreamStore";

interface Props {
  onRetry: (text: string) => void;
}

// failed 念头：10 秒倒计时后自动消失，显示剩余秒数
const FAILED_AUTO_DISMISS_MS = 10000;

function FailedThought({
  item,
  onRetry,
  onTimeout,
}: {
  item: ThoughtItem;
  onRetry: (item: ThoughtItem) => void;
  onTimeout: (id: string) => void;
}) {
  // 倒计时从组件 mount（失败发生）时开始，不依赖入队时间
  const [remaining, setRemaining] = useState(
    FAILED_AUTO_DISMISS_MS / 1000
  );

  // 每秒更新倒计时
  useEffect(() => {
    const interval = setInterval(() => {
      setRemaining((r) => r - 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // 倒计时归零时自动移除
  useEffect(() => {
    if (remaining <= 0) {
      onTimeout(item.id);
    }
  }, [remaining, item.id, onTimeout]);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "6px 14px",
        borderRadius: 14,
        background: "rgba(20, 20, 30, 0.6)",
        backdropFilter: "blur(6px)",
        border: "1px solid rgba(200, 120, 120, 0.4)",
        boxShadow: "0 0 10px rgba(200, 120, 120, 0.18)",
        color: "rgba(220, 170, 170, 0.9)",
        fontSize: 13,
        fontFamily: '"PingFang SC", serif',
        pointerEvents: "auto",
      }}
    >
      <span style={{ fontSize: 12, opacity: 0.85 }}>✗</span>
      <span
        style={{
          maxWidth: 280,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {item.text}
      </span>
      <span
        style={{
          fontSize: 11,
          color: "rgba(200, 120, 120, 0.65)",
          fontVariantNumeric: "tabular-nums",
          minWidth: 24,
        }}
      >
        {Math.max(0, remaining)}s
      </span>
      <button
        onClick={() => onRetry(item)}
        style={{
          marginLeft: 4,
          background: "transparent",
          border: "1px solid rgba(200, 120, 120, 0.4)",
          borderRadius: 8,
          color: "rgba(220, 170, 170, 0.95)",
          fontSize: 11,
          padding: "2px 8px",
          cursor: "pointer",
          fontFamily: '"PingFang SC", serif',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = "rgba(220, 170, 170, 0.7)";
          e.currentTarget.style.background = "rgba(200, 120, 120, 0.08)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = "rgba(200, 120, 120, 0.4)";
          e.currentTarget.style.background = "transparent";
        }}
      >
        重试
      </button>
    </div>
  );
}

// 单条念头的视觉样式（按状态）
function getItemStyle(status: ThoughtItem["status"]) {
  switch (status) {
    case "queued":
      return {
        color: "rgba(160, 160, 180, 0.55)",
        prefix: "·",
        border: "1px solid rgba(80, 80, 100, 0.25)",
        glow: "none",
        animation: "",
      };
    case "processing":
      return {
        color: "rgba(180, 200, 240, 0.95)",
        prefix: "⟳",
        border: "1px solid rgba(180, 200, 240, 0.35)",
        glow: "0 0 12px rgba(180, 200, 240, 0.18)",
        animation: "thoughtBreath 2s ease-in-out infinite",
      };
    case "done":
      return {
        color: "rgba(170, 220, 180, 0.85)",
        prefix: "✓",
        border: "1px solid rgba(140, 200, 160, 0.3)",
        glow: "0 0 8px rgba(170, 220, 180, 0.1)",
        animation: "thoughtFade 3s ease-out forwards",
      };
    case "failed":
      return {
        color: "rgba(220, 170, 170, 0.9)",
        prefix: "✗",
        border: "1px solid rgba(200, 120, 120, 0.4)",
        glow: "0 0 10px rgba(200, 120, 120, 0.18)",
        animation: "",
      };
  }
}

export function ThoughtQueue({ onRetry }: Props) {
  const thoughtQueue = useDreamStore((s) => s.thoughtQueue);
  const removeThought = useDreamStore((s) => s.removeThought);

  if (thoughtQueue.length === 0) return null;

  const handleRetry = (item: ThoughtItem) => {
    removeThought(item.id);
    onRetry(item.text);
  };

  // 倒序显示：最新的在底部（靠近输入框）
  const items = [...thoughtQueue];

  return (
    <div
      style={{
        position: "fixed",
        bottom: 90,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 99,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        alignItems: "center",
        maxWidth: "70vw",
        pointerEvents: "none",
      }}
    >
      <style>{`
        @keyframes thoughtBreath {
          0%, 100% {
            border-color: rgba(180, 200, 240, 0.2);
            box-shadow: 0 0 8px rgba(180, 200, 240, 0.08);
          }
          50% {
            border-color: rgba(180, 200, 240, 0.5);
            box-shadow: 0 0 16px rgba(180, 200, 240, 0.22);
          }
        }
        @keyframes thoughtFade {
          0% { opacity: 1; }
          60% { opacity: 0.7; }
          100% { opacity: 0; }
        }
      `}</style>

      {items.map((item) => {
        const style = getItemStyle(item.status);
        const isFailed = item.status === "failed";

        // failed 项：独立组件，带 10 秒倒计时自动消失
        if (isFailed) {
          return (
            <FailedThought
              key={item.id}
              item={item}
              onRetry={handleRetry}
              onTimeout={removeThought}
            />
          );
        }

        return (
          <div
            key={item.id}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 14px",
              borderRadius: 14,
              background: "rgba(20, 20, 30, 0.6)",
              backdropFilter: "blur(6px)",
              border: style.border,
              boxShadow: style.glow,
              color: style.color,
              fontSize: 13,
              fontFamily: '"PingFang SC", serif',
              pointerEvents: "none",
              ...(style.animation ? { animation: style.animation } : {}),
            }}
          >
            <span style={{ fontSize: 12, opacity: 0.85 }}>{style.prefix}</span>
            <span
              style={{
                maxWidth: 280,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {item.text}
            </span>
          </div>
        );
      })}
    </div>
  );
}
