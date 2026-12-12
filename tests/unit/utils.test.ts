// @vitest-environment node
import { describe, expect, it } from "vitest";

import { formatRelativeTime } from "@/lib/utils";

describe("formatRelativeTime", () => {
  const now = Date.parse("2026-12-11T12:00:00.000Z");
  const at = (iso: string) => Date.parse(iso);

  it("instantes y minutos", () => {
    expect(formatRelativeTime(at("2026-12-11T11:59:40Z"), now)).toBe("hace instantes");
    expect(formatRelativeTime(at("2026-12-11T11:55:00Z"), now)).toBe("hace 5 min");
  });

  it("horas y días", () => {
    expect(formatRelativeTime(at("2026-12-11T09:00:00Z"), now)).toBe("hace 3 h");
    expect(formatRelativeTime(at("2026-12-08T12:00:00Z"), now)).toBe("hace 3 días");
  });

  it("acepta Date además de epoch ms", () => {
    expect(formatRelativeTime(new Date("2026-12-11T09:00:00Z"), now)).toBe("hace 3 h");
  });
});
