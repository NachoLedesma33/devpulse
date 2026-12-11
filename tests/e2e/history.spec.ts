import { expect, test } from "@playwright/test";

test("sin base de datos el historial muestra un estado de error, sin placeholder", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/history");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Historial de cambios/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Historial");
  await expect(page.locator('[data-slot="error-state"]')).toBeVisible();
  await expect(page.getByText("En construcción")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("detalle sin base de datos muestra un estado de error", async ({ page }) => {
  const response = await page.goto("/history/entidad-que-no-existe");

  expect(response?.status()).toBe(200);
  await expect(page.locator('[data-slot="error-state"]')).toBeVisible();
});

test("sin scroll horizontal a 375, 768 y 1280 px", async ({ page }) => {
  await page.goto("/history");

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `ancho ${width}px`).toBeLessThanOrEqual(1);
  }
});
