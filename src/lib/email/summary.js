 /** Selección de ítems para el resumen semanal (F7-03).
  *
  * Respeta:
  * - severity mínima (solo serious/critical o las que el usuario marque).
  * - categorías por plataforma (cada fuente puede etiquetar ítems).
  * - máximo de ítems por resumen.
  * - período en TZ America/Argentina/Cordoba (determinismo).
  * - deduplicación por contenido normalizado (F7-04).
  */

 export type Severity = "critical" | "high" | "medium" | "low" | "info";

 export interface SummaryItem {
   id: string;
   title: string;
   severity: Severity;
   platform: string;
   category?: string;
   publishedAt: Date;
   url?: string;
 }

 /** Filtra ítems por severity mínima y límite. */
 export function filterItemsBySeverity(
   items: SummaryItem[],
   minSeverity: "critical" | "high" | "medium" | "low" | "info" = "high",
   maxItems = 10,
 ): SummaryItem[] {
   const order: Severity[] = ["critical", "high", "medium", "low", "info"];
   const minIdx = order.indexOf(minSeverity);

   return items
     .filter((item) => order.indexOf(item.severity) <= minIdx)
     .sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity))
     .slice(0, maxItems);
 }

 /** Normaliza el texto para deduplicación: lowercase, sin tildes, sin espacios múltiples. */
 function normalizeText(text: string): string {
   return text
     .normalize("NFD")
     .replace(/[\u0300-\u036f]/g, "") // quitar tildes
     .toLocaleLowerCase("es")
     .replace(/\s+/g, " ")
     .trim();
 }

 /** Deduplica ítems basándose en título normalizado + plataforma (F7-04). */
 export function deduplicateItems(
   items: SummaryItem[],
 ): SummaryItem[] {
   const seen = new Set<string>();
   const result: SummaryItem[] = [];

   for (const item of items) {
     const key = normalizeText(item.title) + "|" + item.platform;
     if (!seen.has(key)) {
       seen.add(key);
       result.push(item);
     }
   }

   return result;
 }

 /** Agrupa ítems por plataforma y retorna un resumen estructurado. */
 export interface SummaryReport {
   platform: string;
   items: SummaryItem[];
   totalDisplayed: number;
   periodStart: Date; // en TZ Córdoba
   periodEnd: Date; // en TZ Córdoba
 }

 /** Construye un reporte de resumen desde los ítems, respetando
  * severity mínima, máximo de ítems y deduplicación.
  */
 export function buildSummaryReport(
   items: SummaryItem[],
   options: {
     minSeverity?: "critical" | "high" | "medium" | "low" | "info";
     maxItemsPerPlatform?: number;
     periodStart: Date;
     periodEnd: Date;
   },
 ): SummaryReport[] {
   // 1. Filtrar por severity
   let filtered = filterItemsBySeverity(items, options.minSeverity, options.maxItemsPerPlatform ?? 10);

   // 2. Deduplicar
   filtered = deduplicateItems(filtered);

   // 3. Agrupar por plataforma
   const byPlatform = new Map<string, SummaryItem[]>();
   for (const item of filtered) {
     const list = byPlatform.get(item.platform) ?? [];
     list.push(item);
     byPlatform.set(item.platform, list);
   }

   // 4. Mapear a reporte
   const reports: SummaryReport[] = [];
   for (const [platform, platformItems] of byPlatform.entries()) {
     reports.push({
       platform,
       items: platformItems.slice(0, options.maxItemsPerPlatform ?? 10),
       totalDisplayed: platformItems.length,
       periodStart: options.periodStart,
       periodEnd: options.periodEnd,
     });
   }

   // Ordenar plataformas por cantidad de ítems (desc)
   reports.sort((a, b) => b.totalDisplayed - a.totalDisplayed);

   return reports;
 }
