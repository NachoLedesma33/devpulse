// @vitest-environment node
import { describe, expect, it } from "vitest";

import { buildModelHistory } from "@/lib/models/history";

const at = (iso: string) => new Date(iso);

function snapshot(iso: string, fields: Record<string, unknown>) {
  return {
    capturedAt: at(iso),
    payload: { title: "Modelo", fields },
  };
}

describe("buildModelHistory (F5-03)", () => {
  it("un solo snapshot produce un punto sin cambios ni historial", () => {
    const history = buildModelHistory([
      snapshot("2026-12-08T10:00:00.000Z", {
        inputPrice: "0.000000",
        outputPrice: "0.000000",
        contextWindow: 131_072,
        modality: "text->text",
      }),
    ]);

    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      inputPrice: "0.000000",
      outputPrice: "0.000000",
      contextWindow: 131_072,
      modality: "text->text",
      changed: [],
    });
  });

  it("ordena por fecha y marca los campos que cambiaron", () => {
    const history = buildModelHistory([
      snapshot("2026-12-08T12:00:00.000Z", {
        inputPrice: "5.000000",
        outputPrice: "15.000000",
        contextWindow: 200_000,
      }),
      snapshot("2026-12-01T12:00:00.000Z", {
        inputPrice: "3.000000",
        outputPrice: "15.000000",
        contextWindow: 100_000,
      }),
      snapshot("2026-12-05T12:00:00.000Z", {
        inputPrice: "3.000000",
        outputPrice: "15.000000",
        contextWindow: 200_000,
      }),
    ]);

    expect(history.map((point) => point.capturedAt.toISOString())).toEqual([
      "2026-12-01T12:00:00.000Z",
      "2026-12-05T12:00:00.000Z",
      "2026-12-08T12:00:00.000Z",
    ]);
    expect(history[0]?.changed).toEqual([]);
    expect(history[1]?.changed).toEqual(["contextWindow"]);
    expect(history[2]?.changed).toEqual(["inputPrice"]);
  });

  it("sentinelas quedan en null y no se confunden con precio cero", () => {
    const history = buildModelHistory([
      snapshot("2026-12-08T10:00:00.000Z", {
        inputPrice: "__not_reported__",
        outputPrice: "__not_reported__",
        contextWindow: "__not_reported__",
        modality: "__not_reported__",
      }),
    ]);

    expect(history[0]).toMatchObject({
      inputPrice: null,
      outputPrice: null,
      contextWindow: null,
      modality: null,
    });
  });

  it("empezar a publicar un dato cuenta como cambio y no como precio cero", () => {
    const history = buildModelHistory([
      snapshot("2026-12-01T10:00:00.000Z", {
        inputPrice: "__not_reported__",
        outputPrice: "1.000000",
        contextWindow: 8_192,
      }),
      snapshot("2026-12-08T10:00:00.000Z", {
        inputPrice: "0.000000",
        outputPrice: "1.000000",
        contextWindow: 8_192,
      }),
    ]);

    expect(history[0]?.inputPrice).toBeNull();
    expect(history[1]?.inputPrice).toBe("0.000000");
    expect(history[1]?.changed).toEqual(["inputPrice"]);
  });
});
