// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  formatModelContext,
  formatModelFreeState,
  formatModelModality,
  formatModelPrice,
} from "@/lib/models/format";

describe("formato de modelos (F5-05)", () => {
  it("precio: null = sin dato, cero = gratis, resto en US$ con dos decimales", () => {
    expect(formatModelPrice(null)).toBe("sin dato");
    expect(formatModelPrice("0.000000")).toBe("gratis");
    expect(formatModelPrice("3.000000")).toBe("US$ 3,00");
    expect(formatModelPrice("0.000150")).toBe("US$ 0,00");
    expect(formatModelPrice("no-es-precio")).toBe("no-es-precio");
  });

  it("contexto: miles con separador es-AR y null como sin dato", () => {
    expect(formatModelContext(null)).toBe("sin dato");
    expect(formatModelContext(131_072)).toBe("131.072 tokens");
  });

  it("estado de precio y modalidad nunca inventan un valor", () => {
    expect(formatModelFreeState("free")).toBe("Gratis");
    expect(formatModelFreeState("paid")).toBe("Pago");
    expect(formatModelFreeState("unknown")).toBe("Sin dato");
    expect(formatModelFreeState(null)).toBe("Sin dato");
    expect(formatModelModality({ modality: "text->text" })).toBe("text->text");
    expect(formatModelModality({ modality: "__not_reported__" })).toBe("__not_reported__");
    expect(formatModelModality(null)).toBe("sin dato");
    expect(formatModelModality({})).toBe("sin dato");
  });
});
