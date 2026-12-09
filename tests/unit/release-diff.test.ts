// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  buildReleaseDiff,
  diffNotes,
  splitNotes,
  summaryFromHighlights,
} from "@/lib/releases/diff";

describe("diff de notas (F6-03)", () => {
  it("separa lineas no vacias y compara sin distinguir mayusculas ni espacios", () => {
    expect(splitNotes("  uno\n\nDos  \n")).toEqual(["uno", "Dos"]);
    expect(splitNotes(null)).toEqual([]);

    const { added, removed } = diffNotes(
      ["Agrega modo oscuro", "Corrige sesion"],
      ["agrega   MODO oscuro", "Nueva busqueda"],
    );
    expect(added).toEqual(["Nueva busqueda"]);
    expect(removed).toEqual(["Corrige sesion"]);
  });

  it("sin version anterior avisa en vez de afirmar que no cambio nada", () => {
    const diff = buildReleaseDiff({ version: "1.0.0", notes: "hola" }, null);
    expect(diff).toMatchObject({ previousVersion: null, added: [], removed: [] });
    expect(diff.note).toContain("No hay una versión anterior");
  });

  it("notas faltantes o equivalentes usan un fallback explicito", () => {
    expect(
      buildReleaseDiff({ version: "2", notes: null }, { version: "1", notes: "a" }).note,
    ).toContain("no publicó notas");
    expect(
      buildReleaseDiff({ version: "2", notes: "a" }, { version: "1", notes: null }).note,
    ).toContain("La versión anterior no publicó notas");
    expect(
      buildReleaseDiff({ version: "2", notes: "Igual" }, { version: "1", notes: "igual" }).note,
    ).toContain("sin cambios detectados");
  });

  it("con notas distintas devuelve agregado y quitado", () => {
    const diff = buildReleaseDiff(
      { version: "2", notes: "Mantiene\nNuevo" },
      { version: "1", notes: "Mantiene\nViejo" },
    );
    expect(diff).toMatchObject({
      previousVersion: "1",
      added: ["Nuevo"],
      removed: ["Viejo"],
      note: null,
    });
  });

  it("lee el resumen de highlights sin inventar texto", () => {
    expect(summaryFromHighlights({ summary: "  notas " })).toBe("notas");
    expect(summaryFromHighlights({ summary: "   " })).toBeNull();
    expect(summaryFromHighlights({})).toBeNull();
    expect(summaryFromHighlights(null)).toBeNull();
  });
});
