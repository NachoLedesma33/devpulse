import { describe, expect, it } from "vitest";

import type { ChangeType } from "@/lib/db/schema";
import {
  asSourceKind,
  assertEvidenceConsistent,
  buildEvidence,
  CLASSIFICATION_RULES,
  confidenceFor,
  fieldCompleteness,
  matchRule,
  RULES_VERSION,
  sourceBaseConfidence,
} from "@/lib/engines/classification";

describe("matchRule (F9-02)", () => {
  it("cada changeType tiene una regla", () => {
    const types: ChangeType[] = [
      "CREATED",
      "UPDATED",
      "REMOVED",
      "RESTORED",
      "PRICE_CHANGED",
      "LIMIT_CHANGED",
      "AVAILABILITY_CHANGED",
      "PROMOTION_STARTED",
      "PROMOTION_EXTENDED",
      "PROMOTION_ENDED",
      "VERSION_RELEASED",
      "FEATURE_ADDED",
      "FEATURE_REMOVED",
      "SECURITY_ADVISORY",
    ];
    for (const type of types) {
      const rule = matchRule(type);
      expect(rule.changeTypes).toContain(type);
      expect(rule.version).toBe(RULES_VERSION);
    }
  });

  it("las reglas tienen ids únicos", () => {
    const ids = CLASSIFICATION_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("security es crítico y price es alto", () => {
    expect(matchRule("SECURITY_ADVISORY").severity).toBe("critical");
    expect(matchRule("PRICE_CHANGED").severity).toBe("high");
    expect(matchRule("PRICE_CHANGED").id).toBe("cls-price");
  });

  it("un tipo sin regla cae a info sin lanzar", () => {
    const rule = matchRule("NOPE" as ChangeType);
    expect(rule.severity).toBe("info");
  });
});

describe("confidenceFor (F9-04)", () => {
  it("la fuente oficial confía más que la comunidad con igual completitud", () => {
    const official = confidenceFor({
      sourceKind: "github_release",
      completeness: 1,
      hasEvidenceUrl: true,
    });
    const community = confidenceFor({ sourceKind: "html", completeness: 1, hasEvidenceUrl: true });
    expect(official).toBeGreaterThan(community);
  });

  it("más completitud ⇒ más confianza", () => {
    const low = confidenceFor({ sourceKind: "rss", completeness: 0, hasEvidenceUrl: true });
    const high = confidenceFor({ sourceKind: "rss", completeness: 1, hasEvidenceUrl: true });
    expect(high).toBeGreaterThan(low);
  });

  it("sin evidencia penaliza la confianza", () => {
    const withEvidence = confidenceFor({
      sourceKind: "rss",
      completeness: 1,
      hasEvidenceUrl: true,
    });
    const withoutEvidence = confidenceFor({
      sourceKind: "rss",
      completeness: 1,
      hasEvidenceUrl: false,
    });
    expect(withoutEvidence).toBeLessThan(withEvidence);
  });

  it("siempre queda en 0..100", () => {
    const floor = confidenceFor({ sourceKind: "html", completeness: 0, hasEvidenceUrl: false });
    expect(floor).toBeGreaterThanOrEqual(0);
    const ceiling = confidenceFor({ sourceKind: "pricing", completeness: 5, hasEvidenceUrl: true });
    expect(ceiling).toBeLessThanOrEqual(100);
  });

  it("la fuente oficial base es 90 y la comunidad 60", () => {
    expect(sourceBaseConfidence("model_catalog")).toBe(90);
    expect(sourceBaseConfidence("html")).toBe(60);
  });

  it("asSourceKind normaliza valores desconocidos a html", () => {
    expect(asSourceKind("rss")).toBe("rss");
    expect(asSourceKind("weird")).toBe("html");
    expect(asSourceKind(undefined)).toBe("html");
  });

  it("fieldCompleteness ignora centinelas y vacíos", () => {
    expect(fieldCompleteness({ a: 1, b: null, c: "__unknown__", d: "" })).toBe(0.25);
    expect(fieldCompleteness({})).toBe(0);
  });
});

describe("hecho / interpretación / hipótesis (F9-03)", () => {
  const rule = matchRule("PRICE_CHANGED");

  it("con evidencia produce un hecho verificable", () => {
    const triple = buildEvidence({
      changeType: "PRICE_CHANGED",
      summary: "El precio bajó de 3 a 2 USD.",
      rule,
      evidenceUrl: "https://example.com/model",
    });
    expect(triple.hecho).toContain("PRICE_CHANGED");
    expect(triple.interpretacion).toContain(rule.id);
    expect(triple.hipotesis).toBeNull();
  });

  it("sin evidencia no fabrica un hecho", () => {
    const triple = buildEvidence({
      changeType: "PRICE_CHANGED",
      summary: "El precio cambió.",
      rule,
      evidenceUrl: null,
    });
    expect(triple.hecho).toBeNull();
    expect(triple.hipotesis).toContain("Hipótesis");
  });

  it("rechaza un hecho sin evidence_url", () => {
    expect(() =>
      assertEvidenceConsistent({ hecho: "algo", interpretacion: "x", hipotesis: null }, null),
    ).toThrow(/evidence_url/);
  });
});
