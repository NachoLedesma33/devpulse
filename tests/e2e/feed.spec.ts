import { expect, test } from "@playwright/test";

test("el feed renderiza encabezado, filtros y un estado explícito sin errores", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/feed");

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feed de cambios");
  await expect(page.getByRole("search", { name: "Filtros del feed" })).toBeVisible();
  await expect(page.locator('[data-slot="empty-state"], [data-slot="error-state"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test("los filtros exponen una región aria-live con el conteo", async ({ page }) => {
  await page.goto("/feed");
  const live = page.locator('[aria-live="polite"]').first();
  await expect(live).toBeVisible();
  await expect(live).toContainText("cambios");
});

test("sin scroll horizontal a 375, 768 y 1280 px", async ({ page }) => {
  await page.goto("/feed");

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `ancho ${width}px`).toBeLessThanOrEqual(1);
  }
});

test("RSS copia la URL sin navegar al XML crudo", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/feed");
  await page.waitForLoadState("networkidle");

  const rss = page.getByRole("link", { name: /Copiar URL del feed RSS/i });
  await expect(rss).toBeVisible();
  await expect(rss).toHaveAttribute("href", "/feed/rss.xml");

  await rss.click();

  await expect(page.getByRole("status")).toBeVisible();
  expect(page.url()).not.toContain("rss.xml");
});

test("la navegación es accesible por teclado", async ({ page }) => {
  await page.goto("/feed");

  const brand = page.getByRole("link", { name: "DevPulse", exact: true });
  await brand.focus();
  await expect(brand).toBeFocused();

  const feedLink = page.getByRole("navigation", { name: "Secciones" }).getByRole("link", {
    name: "Feed",
    exact: true,
  });
  await expect(feedLink).toBeVisible();
});
