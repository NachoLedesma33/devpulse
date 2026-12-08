// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  AdapterRegistry,
  DuplicateAdapterError,
  UnknownAdapterError,
  type SourceAdapter,
} from "@/lib/collectors/adapter-registry";

const adapter = (id: string, kind: SourceAdapter["kind"]): SourceAdapter => ({
  id,
  kind,
  validate: async () => true,
  fetch: async () => [],
  normalize: async () => {
    throw new Error("normalize no usado en este test");
  },
});

describe("AdapterRegistry (F1-06)", () => {
  it("registra y devuelve el adaptador por kind", () => {
    const registry = new AdapterRegistry();
    const github = adapter("github", "github_release");
    registry.register(github);

    expect(registry.get("github_release")).toBe(github);
    expect(registry.has("github_release")).toBe(true);
    expect(registry.kinds()).toEqual(["github_release"]);
  });

  it("registrar un kind duplicado lanza DuplicateAdapterError", () => {
    const registry = new AdapterRegistry();
    registry.register(adapter("a", "rss"));

    expect(() => registry.register(adapter("b", "rss"))).toThrow(DuplicateAdapterError);
  });

  it("get de un kind desconocido lanza UnknownAdapterError tipado", () => {
    const registry = new AdapterRegistry();

    expect(() => registry.get("pricing")).toThrow(UnknownAdapterError);
    try {
      registry.get("pricing");
    } catch (error) {
      expect(error).toBeInstanceOf(UnknownAdapterError);
      expect((error as UnknownAdapterError).kind).toBe("pricing");
    }
  });
});
