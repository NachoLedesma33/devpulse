 /** Selección de ítems para el resumen (F7-03).
  *
  * severity: critical | high | medium | low | info
  * deduplicación: por título normalizado + plataforma.
  */

 // Severity types.
 export const Severity = {
   CRITICAL: "critical",
   HIGH: "high",
   MEDIUM: "medium",
   LOW: "low",
   INFO: "info",
 };

 /** Item de resumen. */
 export type SummaryItem = {
   id: string;
   title: string;
   severity: string;
   platform: string;
 };

 /** Filtra por severity mínima. */
 export function filterItemsBySeverity(items, minSeverity, maxItems) {
   const order = ["critical", "high", "medium", "low", "info"];
   const minIdx = order.indexOf(minSeverity);
   return items
     .filter((item) => order.indexOf(item.severity) <= minIdx)
     .sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity))
     .slice(0, maxItems || 10);
 }

 /** Deduplica por título normalizado + plataforma. */
 export function deduplicateItems(items) {
   const seen = new Set();
   const result = [];
   for (const item of items) {
     const key = item.title.toLowerCase().replace(/\s+/g, " ") + "|" + item.platform;
     if (!seen.has(key)) {
       seen.add(key);
       result.push(item);
     }
   }
   return result;
 };

 /** Reporte de resumen agrupado. */
 export type SummaryReport = {
   platform: string;
   items: SummaryItem[];
   totalDisplayed: number;
   periodStart: Date;
   periodEnd: Date;
 };

 /** Construye el reporte. */
 export function buildSummaryReport(items, options) {
   const filtered = filterItemsBySeverity(items, options.minSeverity, options.maxItemsPerPlatform);
   const deduped = deduplicateItems(filtered);
   const byPlatform = {};
   for (const item of deduped) {
     if (!byPlatform[item.platform]) byPlatform[item.platform] = [];
     byPlatform[item.platform].push(item);
   }
   const reports = [];
   for (const [platform, items] of Object.entries(byPlatform)) {
     reports.push({
       platform,
       items,
       totalDisplayed: items.length,
       periodStart: options.periodStart,
       periodEnd: options.periodEnd,
     });
   }
   return reports;
 };
