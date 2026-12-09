import { expect, test } from "@playwright/test";

test("sin selección pide dos modelos y no muestra tabla", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/models/compare");

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comparar modelos");
  await expect(page.getByRole("button", { name: "Comparar" })).toBeVisible();
  await expect(page.locator('[data-slot="empty-state"], [data-slot="error-state"]')).toBeVisible();
  await expect(page.locator("table")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("con ids en la URL sin DB muestra error y nunca una tabla", async ({ page }) => {
  await page.goto("/models/compare?a=modelo-a&b=modelo-b");

  await expect(page.locator('[data-slot="error-state"]')).toBeVisible();
  await expect(page.locator("table")).toHaveCount(0);
});

test("sin scroll horizontal a 375, 768 y 1280 px", async ({ page }) => {
  await page.goto("/models/compare");

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `ancho ${width}px`).toBeLessThanOrEqual(1);
  }
});
