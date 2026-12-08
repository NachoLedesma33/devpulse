// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  dedupeKey,
  detectChange,
  diffFields,
  severityFor,
  type DetectionInput,
} from "@/lib/changes/detector";
import type { NormalizedDocument } from "@/lib/collectors/types";
import { CHANGE_TYPES } from "@/lib/db/schema";

function doc(
  fields: Record<string, unknown>,
  extra: Partial<NormalizedDocument> = {},
): NormalizedDocument {
  return {
    entityType: "model",
    externalKey: "m1",
    title: "Model 1",
    fields,
    contentHash: "h",
    ...extra,
  };
}

function detect(previous: NormalizedDocument, current: NormalizedDocument) {
  return detectChange({
    entityId: "ent-1",
    previous,
    current,
    previousHash: "prev",
    newHash: "next",
  });
}

describe("change detector (F3)", () => {
  it("F3-01: claves reordenadas y campos volátiles no producen cambio", () => {
    const previous = doc({ a: 1, b: 2, fetchedAt: 1000 });
    const current = doc({ b: 2, a: 1, fetchedAt: 9999 });
    expect(diffFields(previous, current)).toEqual({});
    expect(
      detectChange({
        entityId: "ent-1",
        previous,
        current,
        previousHash: "same",
        newHash: "same",
      }),
    ).toBeNull();
  });

  it("F3-02: diff por campo tipado detecta precio, límite, disponibilidad y versión", () => {
    expect(detect(doc({ price: "3.00" }), doc({ price: "4.00" }))?.changeType).toBe(
      "PRICE_CHANGED",
    );
    expect(detect(doc({ contextWindow: 8000 }), doc({ contextWindow: 16000 }))?.changeType).toBe(
      "LIMIT_CHANGED",
    );
    expect(
      detect(doc({ availability: "available" }), doc({ availability: "retired" }))?.changeType,
    ).toBe("AVAILABILITY_CHANGED");
    expect(detect(doc({ version: "1.0.0" }), doc({ version: "1.1.0" }))?.changeType).toBe(
      "VERSION_RELEASED",
    );
  });

  it("F3-03: cada tipo del SDD se produce (o se clasifica) en un test", () => {
    // CREATED / REMOVED / RESTORED
    expect(
      detectChange({
        entityId: "e",
        previous: null,
        current: doc({}),
        previousHash: null,
        newHash: "n",
      })?.changeType,
    ).toBe("CREATED");
    expect(
      detectChange({
        entityId: "e",
        previous: doc({}),
        current: null,
        previousHash: "p",
        newHash: null,
        lifecycle: "removed",
      })?.changeType,
    ).toBe("REMOVED");
    expect(
      detectChange({
        entityId: "e",
        previous: doc({}),
        current: doc({}),
        previousHash: "p",
        newHash: "n",
        lifecycle: "restored",
      })?.changeType,
    ).toBe("RESTORED");

    // Campo no reconocido ⇒ UPDATED con changed_fields
    const updated = detect(doc({}, { title: "A" }), doc({}, { title: "B" }));
    expect(updated?.changeType).toBe("UPDATED");
    expect(updated?.changedFields).toHaveProperty("title");

    // Promociones
    expect(detect(doc({ promotion: "upcoming" }), doc({ promotion: "active" }))?.changeType).toBe(
      "PROMOTION_STARTED",
    );
    expect(detect(doc({ promotion: "active" }), doc({ promotion: "extended" }))?.changeType).toBe(
      "PROMOTION_EXTENDED",
    );
    expect(detect(doc({ promotion: "active" }), doc({ promotion: "expired" }))?.changeType).toBe(
      "PROMOTION_ENDED",
    );

    // Features
    expect(detect(doc({ features: ["a"] }), doc({ features: ["a", "b"] }))?.changeType).toBe(
      "FEATURE_ADDED",
    );
    expect(detect(doc({ features: ["a", "b"] }), doc({ features: ["a"] }))?.changeType).toBe(
      "FEATURE_REMOVED",
    );

    // Seguridad
    expect(
      detect(doc({ securityAdvisory: false }), doc({ securityAdvisory: true }))?.changeType,
    ).toBe("SECURITY_ADVISORY");
  });

  it("F3-04: unknown → 4 produce PRICE_CHANGED con previous='__unknown__', no 0", () => {
    const change = detect(doc({ price: "__unknown__" }), doc({ price: "4" }));
    expect(change?.changeType).toBe("PRICE_CHANGED");
    expect(change?.changedFields["fields.price"]).toEqual({ from: "__unknown__", to: "4" });
  });

  it("F3-05: dedupe_key determinista por (entidad|tipo|hash previo|hash nuevo)", () => {
    const a = dedupeKey("ent-1", "PRICE_CHANGED", "p", "n");
    const b = dedupeKey("ent-1", "PRICE_CHANGED", "p", "n");
    expect(a).toBe(b);
    expect(dedupeKey("ent-1", "PRICE_CHANGED", "p", "n")).not.toBe(
      dedupeKey("ent-1", "PRICE_CHANGED", "p", "n2"),
    );
  });

  it("F3-07: tabla de severidad cubre todos los tipos; casos clave", () => {
    expect(severityFor("SECURITY_ADVISORY")).toBe("critical");
    expect(severityFor("VERSION_RELEASED")).toBe("medium");
    expect(severityFor("PRICE_CHANGED")).toBe("high");
    for (const type of CHANGE_TYPES) {
      expect(["critical", "high", "medium", "low", "info"]).toContain(severityFor(type));
    }
  });

  it("F3-08: todo cambio expone evidence_url (canonicalUrl o explícita)", () => {
    const withUrl = detect(
      doc({ price: "1" }, { canonicalUrl: "https://x/y" }),
      doc({ price: "2" }),
    );
    expect(withUrl?.evidenceUrl).toBe("https://x/y");

    const input: DetectionInput = {
      entityId: "e",
      previous: doc({ price: "1" }),
      current: doc({ price: "2" }),
      previousHash: "p",
      newHash: "n",
      evidenceUrl: "https://evidence/z",
    };
    expect(detectChange(input)?.evidenceUrl).toBe("https://evidence/z");
  });
});
