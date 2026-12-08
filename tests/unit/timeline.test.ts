// @vitest-environment node
import { describe, expect, it } from "vitest";

import { buildTimeline } from "@/lib/changes/timeline";

const now = new Date("2026-12-08T15:00:00.000Z");

describe("buildTimeline (F4-08)", () => {
  it("devuelve una ventana continua con ceros cuando no hay cambios", () => {
    const points = buildTimeline([], 15, now);
    expect(points).toHaveLength(15);
    expect(points.every((point) => point.total === 0)).toBe(true);
    expect(points.at(-1)?.date).toBe("2026-12-08");
    expect(points[0]?.date).toBe("2026-11-24");
  });

  it("agrupa por día en TZ Córdoba (UTC-3)", () => {
    // 2026-12-09T02:00Z = 2026-12-08 23:00 en Córdoba.
    const points = buildTimeline([new Date("2026-12-09T02:00:00.000Z")], 3, now);
    expect(points.at(-1)).toEqual({ date: "2026-12-08", label: "8/12", total: 1 });
  });

  it("suma varios cambios del mismo día y respeta el ancho de la ventana", () => {
    const points = buildTimeline(
      [
        new Date("2026-12-07T12:00:00.000Z"),
        new Date("2026-12-07T18:00:00.000Z"),
        new Date("2026-12-06T12:00:00.000Z"),
      ],
      5,
      now,
    );
    expect(points).toHaveLength(5);
    expect(points.map((point) => point.total)).toEqual([0, 0, 1, 2, 0]);
    expect(points.map((point) => point.label)).toEqual(["4/12", "5/12", "6/12", "7/12", "8/12"]);
  });
});
