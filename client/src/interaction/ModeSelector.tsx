import { useState } from "react";
import { DREAM_MODES } from "shared/dreamModes";
import { getModeById } from "shared/dreamModes";
import { useDreamStore } from "../stores/dreamStore";
import { resetDream } from "../api/sseClient";

interface Props {
  onSelected: () => void;
}

export function ModeSelector({ onSelected }: Props) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const handleSelect = (modeId: string) => {
    const mode = getModeById(modeId);
    const { setModeId, setDreamMood, setParticles, setViewport, setDreamStatus, setPaused } =
      useDreamStore.getState();
    setModeId(modeId);
    setDreamMood({ ...mode.mood });
    setParticles([]);
    setViewport({ offsetX: 0, offsetY: 0, scale: 1 });
    setDreamStatus("idle");
    setPaused(false);
    resetDream(modeId);
    onSelected();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 500,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "#0a0a0f",
        padding: 24,
      }}
    >
      <div
        style={{
          fontSize: 20,
          color: "rgba(220, 220, 240, 0.9)",
          marginBottom: 8,
          letterSpacing: "0.15em",
          fontWeight: 300,
        }}
      >
        今晚你想做什么梦
      </div>
      <div
        style={{
          fontSize: 12,
          color: "rgba(150, 150, 170, 0.5)",
          marginBottom: 36,
          letterSpacing: "0.1em",
        }}
      >
        选择一种梦境风格
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 16,
          maxWidth: 720,
          width: "100%",
        }}
      >
        {DREAM_MODES.map((mode) => {
          const isHovered = hoveredId === mode.id;
          return (
            <button
              key={mode.id}
              onClick={() => handleSelect(mode.id)}
              onMouseEnter={() => setHoveredId(mode.id)}
              onMouseLeave={() => setHoveredId(null)}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                padding: "20px 12px",
                background: isHovered
                  ? "rgba(30, 30, 42, 0.9)"
                  : "rgba(20, 20, 30, 0.7)",
                backdropFilter: "blur(8px)",
                borderRadius: 10,
                border: `1px solid ${
                  isHovered
                    ? "rgba(180, 180, 240, 0.4)"
                    : "rgba(80, 80, 100, 0.3)"
                }`,
                boxShadow: isHovered
                  ? "0 0 20px rgba(180, 180, 240, 0.12)"
                  : "none",
                transition: "border-color 0.3s, box-shadow 0.3s, background 0.3s",
                cursor: "pointer",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontSize: 15,
                  color: isHovered
                    ? "rgba(220, 220, 240, 0.95)"
                    : "rgba(180, 180, 200, 0.7)",
                  letterSpacing: "0.1em",
                }}
              >
                {mode.label}
              </span>
              <span
                style={{
                  fontSize: 11,
                  color: "rgba(150, 150, 170, 0.5)",
                  textAlign: "center",
                  lineHeight: 1.5,
                }}
              >
                {mode.description}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
