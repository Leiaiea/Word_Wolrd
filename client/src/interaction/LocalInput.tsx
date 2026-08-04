import React, { useState, useRef, useEffect } from "react";

interface Props {
  x: number; // 屏幕坐标
  y: number;
  onSubmit: (text: string) => void;
  onCancel: () => void;
}

export function LocalInput({ x, y, onSubmit, onCancel }: Props) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (trimmed) {
      onSubmit(trimmed);
    } else {
      onCancel();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  const handleBlur = () => {
    // 延迟以允许 submit 先触发
    setTimeout(() => {
      if (!value.trim()) onCancel();
      else handleSubmit();
    }, 100);
  };

  return (
    <div
      style={{
        position: "fixed",
        left: x,
        top: y,
        transform: "translate(-50%, -50%)",
        zIndex: 100,
        animation: "localInputAppear 0.3s ease-out",
      }}
    >
      <style>{`
        @keyframes localInputAppear {
          0% { opacity: 0; transform: translate(-50%, -50%) scale(0.7); }
          100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        }
      `}</style>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        maxLength={20}
        style={{
          background: "rgba(20, 20, 30, 0.8)",
          backdropFilter: "blur(6px)",
          border: "1px solid rgba(180, 180, 240, 0.3)",
          borderRadius: 16,
          padding: "8px 14px",
          color: "rgba(220, 220, 240, 0.95)",
          fontSize: 15,
          fontFamily: '"PingFang SC", serif',
          outline: "none",
          caretColor: "rgba(200, 200, 240, 0.8)",
          boxShadow: "0 0 12px rgba(180, 180, 240, 0.1)",
          textAlign: "center",
          minWidth: 80,
        }}
      />
    </div>
  );
}
