import { SEVERITIES, type ChangeType, type Severity, type SourceKind } from "@/lib/db/schema";

/**
 * Motor de clasificación por reglas (F9-02, F9-03, F9-04).
 *
 * - Cada regla es versionada y determinista: `changeType` → `severity` + explicación.
 * - El `matchedRule` se persiste para que la UI explique por qué se clasificó así.
 * - `confidence` (0–100) se deriva de la fuente (oficial vs. comunidad) y de la
 *   completitud del dato; nunca "a ojo".
 * - Un hecho (`hecho`) sin `evidenceUrl` se rechaza: sin evidencia no es hecho.
 */

export interface ClassificationRule {
  id: string;
  version: string;
  changeTypes: readonly ChangeType[];
  severity: Severity;
  explanation: string;
}

export const RULES_VERSION = "1.0.0";

/** Reglas v1 de clasificación de cambios. Ids estables: son FK de `changes.matched_rule`. */
export const CLASSIFICATION_RULES: readonly ClassificationRule[] = [
  {
    id: "cls-security",
    version: RULES_VERSION,
    changeTypes: ["SECURITY_ADVISORY"],
    severity: "critical",
    explanation: "Afecta la seguridad: se marca crítico por defecto.",
  },
  {
    id: "cls-price",
    version: RULES_VERSION,
    changeTypes: ["PRICE_CHANGED"],
    severity: "high",
    explanation: "El precio es un dato contractual: un cambio impacta a los usuarios.",
  },
  {
    id: "cls-availability",
    version: RULES_VERSION,
    changeTypes: ["AVAILABILITY_CHANGED", "REMOVED"],
    severity: "high",
    explanation: "El producto deja de estar disponible o cambia su estado de acceso.",
  },
  {
    id: "cls-medium",
    version: RULES_VERSION,
    changeTypes: [
      "LIMIT_CHANGED",
      "RESTORED",
      "PROMOTION_ENDED",
      "VERSION_RELEASED",
      "FEATURE_REMOVED",
    ],
    severity: "medium",
    explanation: "Cambio relevante pero no inmediatamente contractual.",
  },
  {
    id: "cls-low",
    version: RULES_VERSION,
    changeTypes: ["PROMOTION_STARTED", "PROMOTION_EXTENDED", "FEATURE_ADDED"],
    severity: "low",
    explanation: "Mejora o promoción informativa para el seguimiento.",
  },
  {
    id: "cls-info",
    version: RULES_VERSION,
    changeTypes: ["CREATED", "UPDATED"],
    severity: "info",
    explanation: "Registro o actualización general sin impacto clasificado.",
  },
];

const FALLBACK_RULE_ID = "cls-info";

/** Regla que aplica a un `changeType`; nunca devuelve `undefined`. */
export function matchRule(changeType: ChangeType): ClassificationRule {
  const rule = CLASSIFICATION_RULES.find((candidate) => candidate.changeTypes.includes(changeType));
  if (rule) return rule;
  return (
    CLASSIFICATION_RULES.find((candidate) => candidate.id === FALLBACK_RULE_ID) ?? {
      id: FALLBACK_RULE_ID,
      version: RULES_VERSION,
      changeTypes: [],
      severity: "info",
      explanation: "Sin regla específica.",
    }
  );
}

/** Fuentes consideradas oficiales; el resto son comunidad. */
const OFFICIAL_SOURCES: readonly SourceKind[] = ["github_release", "model_catalog", "pricing"];

/** Normaliza un `kind` de la DB; valores desconocidos caen a `html` (comunidad). */
export function asSourceKind(value: string | null | undefined): SourceKind {
  const known = ["github_release", "rss", "html", "model_catalog", "pricing"] as const;
  return (known as readonly string[]).includes(value ?? "") ? (value as SourceKind) : "html";
}

/** Confianza base por tipo de fuente (0–100). */
export function sourceBaseConfidence(sourceKind: SourceKind): number {
  return OFFICIAL_SOURCES.includes(sourceKind) ? 90 : 60;
}

const INCOMPLETE_VALUES = new Set(["", "__unknown__", "__not_reported__", "__not_applicable__"]);

/** Fracción 0..1 de campos presentes y no centinela (para la confianza, F9-04). */
export function fieldCompleteness(fields: Record<string, unknown> | null | undefined): number {
  const entries = Object.values(fields ?? {});
  if (entries.length === 0) return 0;
  const filled = entries.filter((value) => {
    if (value === null || value === undefined) return false;
    if (typeof value === "string" && INCOMPLETE_VALUES.has(value.trim())) return false;
    return true;
  }).length;
  return filled / entries.length;
}

export interface ConfidenceInput {
  sourceKind: SourceKind;
  /** Fracción 0..1 de campos presentes y no centinela. */
  completeness: number;
  hasEvidenceUrl: boolean;
}

const MIN_CONFIDENCE = 0;
const MAX_CONFIDENCE = 100;

/** Confianza determinista: base de fuente × completitud − penalización sin evidencia. */
export function confidenceFor(input: ConfidenceInput): number {
  const completeness = Math.min(
    1,
    Math.max(0, Number.isFinite(input.completeness) ? input.completeness : 0),
  );
  const base = sourceBaseConfidence(input.sourceKind);
  let value = Math.round(base * (0.5 + 0.5 * completeness));
  if (!input.hasEvidenceUrl) value -= 20;
  return Math.min(MAX_CONFIDENCE, Math.max(MIN_CONFIDENCE, value));
}

/** Clave de severidad válida (guard para datos que vienen de fuera). */
export function isSeverity(value: unknown): value is Severity {
  return typeof value === "string" && (SEVERITIES as readonly string[]).includes(value);
}

export interface EvidenceTriple {
  hecho: string | null;
  interpretacion: string;
  hipotesis: string | null;
}

export interface EvidenceInput {
  changeType: ChangeType;
  summary: string;
  rule: ClassificationRule;
  evidenceUrl: string | null;
}

/**
 * Construye hecho / interpretación / hipótesis (F9-03).
 * - `hecho`: solo lo observable, y solo si hay `evidenceUrl`. Sin evidencia ⇒ `null`.
 * - `interpretacion`: explicación de la regla que disparó.
 * - `hipotesis`: conjetura a futuro, nunca se presenta como hecho.
 */
export function buildEvidence(input: EvidenceInput): EvidenceTriple {
  const hecho = input.evidenceUrl ? `[${input.changeType}] ${input.summary}` : null;
  const hipotesis = input.evidenceUrl
    ? null
    : `Hipótesis sin evidencia directa: posible ${input.changeType.toLowerCase()}.`;
  const triple: EvidenceTriple = {
    hecho,
    interpretacion: `Regla ${input.rule.id}: ${input.rule.explanation}`,
    hipotesis,
  };
  assertEvidenceConsistent(triple, input.evidenceUrl);
  return triple;
}

/** Un hecho sin `evidenceUrl` es inválido: se rechaza (F9-03). */
export function assertEvidenceConsistent(triple: EvidenceTriple, evidenceUrl: string | null): void {
  if (triple.hecho !== null && !evidenceUrl) {
    throw new Error("Un hecho sin evidence_url es inválido: no se puede persistir.");
  }
}
