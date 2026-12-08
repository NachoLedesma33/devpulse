// @vitest-environment node
import { describe, expect, it } from "vitest";

import { DEFAULT_TIME_ZONE, computeRetentionCutoff, isRetentionDays } from "@/lib/retention/policy";

describe("retención — política (F1-07)", () => {
  it("solo acepta 15 o 30 días", () => {
    expect(isRetentionDays(15)).toBe(true);
    expect(isRetentionDays(30)).toBe(true);
    expect(isRetentionDays(20)).toBe(false);
    expect(isRetentionDays(0)).toBe(false);
  });

  it("corte de 30 días = medianoche local en Córdoba", () => {
    // 2026-12-07 12:00 UTC = 2026-12-07 09:00 en Córdoba (UTC-3).
    const now = new Date("2026-12-07T12:00:00.000Z");
    const cutoff = computeRetentionCutoff(now, 30);

    // 2026-11-07 00:00 en Córdoba = 2026-11-07T03:00:00Z.
    expect(cutoff.toISOString()).toBe("2026-11-07T03:00:00.000Z");
  });

  it("corte de 15 días = medianoche local en Córdoba", () => {
    const now = new Date("2026-12-07T12:00:00.000Z");
    const cutoff = computeRetentionCutoff(now, 15);
    expect(cutoff.toISOString()).toBe("2026-11-22T03:00:00.000Z");
  });

  it("usa la zona por defecto si no se pasa", () => {
    expect(DEFAULT_TIME_ZONE).toBe("America/Argentina/Cordoba");
    const now = new Date("2026-12-07T12:00:00.000Z");
    expect(computeRetentionCutoff(now, 30).toISOString()).toBe(
      computeRetentionCutoff(now, 30, DEFAULT_TIME_ZONE).toISOString(),
    );
  });

  it("rechaza días fuera del conjunto", () => {
    expect(() => computeRetentionCutoff(new Date(), 20 as never)).toThrow();
  });
});
