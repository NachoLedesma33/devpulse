import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * F4-07: cero violaciones serias/críticas en las 4 vistas principales y sin
 * scroll horizontal en 3 anchos. Corre sin DB: las vistas caen a estado vacío
 * o de error y el detalle se escanea en su estado no encontrado.
 */
const VIEWS = [
  { name: "home", path: "/" },
  { name: "feed", path: "/feed" },
  { name: "detalle", path: "/feed/00000000-0000-0000-0000-000000000000" },
  { name: "analitica", path: "/analytics" },
  { name: "modelos", path: "/models" },
  { name: "modelo", path: "/models/00000000-0000-0000-0000-000000000000" },
  { name: "comparar", path: "/models/compare" },
  { name: "promociones", path: "/promotions" },
  { name: "releases", path: "/releases" },
  { name: "release", path: "/releases/00000000-0000-0000-0000-000000000000" },
];

async function blockingViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => `${violation.id}: ${violation.nodes.length} nodo(s)`);
}

for (const view of VIEWS) {
  test(`axe sin violaciones serias/críticas en ${view.name}`, async ({ page }) => {
    await page.goto(view.path);
    await page.waitForLoadState("networkidle");
    expect(await blockingViolations(page)).toEqual([]);
  });

  test(`sin scroll horizontal en ${view.name} a 375, 768 y 1280 px`, async ({ page }) => {
    await page.goto(view.path);
    for (const width of [375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `ancho ${width}px`).toBeLessThanOrEqual(1);
    }
  });
}

test("axe sin violaciones serias/críticas en modo oscuro", async ({ page }) => {
  await page.goto("/feed");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  expect(await blockingViolations(page)).toEqual([]);
});

test("el foco es visible en los controles principales del feed", async ({ page }) => {
  await page.goto("/feed");
  await page.waitForLoadState("networkidle");

  const select = page.getByLabel("Severidad").first();
  await select.evaluate((element) => (element as HTMLElement).focus());

  const focus = await select.evaluate((element) => {
    const focused = document.activeElement === element;
    const style = getComputedStyle(element);
    return {
      focused,
      outlineWidth: style.outlineWidth,
      outlineStyle: style.outlineStyle,
      boxShadow: style.boxShadow,
    };
  });
  expect(focus.focused).toBe(true);

  const hasOutline = focus.outlineStyle !== "none" && Number.parseFloat(focus.outlineWidth) > 0;
  const hasRing = focus.boxShadow !== "none" && focus.boxShadow !== "";
  expect(hasOutline || hasRing).toBe(true);
});
