import { NextResponse } from "next/server";

import { getDb } from "@/lib/db/client";
import { searchChanges } from "@/lib/db/repositories";

/** Lectura pública (sin auth): últimos cambios para la landing. Solo DTO mínimo. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get("limit"));
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 10) : 3;

  try {
    const rows = await searchChanges(getDb(), { limit });
    return NextResponse.json(
      {
        changes: rows.map(({ change, entity }) => ({
          id: change.id,
          externalKey: entity.externalKey,
          platformId: entity.platformId,
          changeType: change.changeType,
          summary: change.summary,
          detectedAt: new Date(change.detectedAt).toISOString(),
        })),
      },
      { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
    );
  } catch {
    // Degradación silenciosa: la landing oculta la sección sin datos (sin error en consola).
    return NextResponse.json({ changes: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
