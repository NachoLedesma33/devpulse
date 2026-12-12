import { ImageResponse } from "next/og";

import { SITE_DESCRIPTION, SITE_NAME } from "@/seo";

export const alt = `${SITE_NAME} — Radar del ecosistema de IA para desarrollo`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FILLED = new Set([0, 5, 9]);

export default function Image() {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        height: "100%",
        width: "100%",
        backgroundColor: "white",
        padding: "80px",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ color: "gray", fontSize: 28, letterSpacing: 4, marginBottom: 24 }}>
        RADAR DEL ECOSISTEMA DE IA
      </div>
      <div style={{ color: "black", fontSize: 96, fontWeight: 700, lineHeight: 1.05 }}>
        {SITE_NAME}
      </div>
      <div
        style={{
          color: "gray",
          fontSize: 36,
          lineHeight: 1.3,
          marginTop: 24,
          maxWidth: 900,
        }}
      >
        {SITE_DESCRIPTION}
      </div>
      <div style={{ display: "flex", gap: 12, marginTop: 48 }}>
        {Array.from({ length: 12 }, (_, index) => (
          <div
            key={index}
            style={{
              width: 56,
              height: 56,
              borderRadius: 12,
              border: "2px solid gray",
              backgroundColor: FILLED.has(index) ? "black" : "transparent",
            }}
          />
        ))}
      </div>
    </div>,
    size,
  );
}
