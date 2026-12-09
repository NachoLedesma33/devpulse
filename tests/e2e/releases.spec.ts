import { expect, test } from "@playwright/test";

test("sin base de datos la vista de releases explica el error y no inventa versiones", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/releases");

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Releases");
  await expect(page.locator('[data-slot="error-state"]')).toBeVisible();
  await expect(page.getByText("Ver notas de la versión")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("la búsqueda viaja en la URL y se puede limpiar", async ({ page }) => {
  await page.goto("/releases");

  const input = page.getByLabel("Versión o texto de notas");
  await expect(input).toBeVisible();
  await input.fill("2.5.0");
  await input.press("Enter");
  await expect(page).toHaveURL(/[?&]q=2\.5\.0/);
  await expect(input).toHaveValue("2.5.0");

  await page.getByRole("link", { name: "Limpiar" }).click();
  await expect(page).toHaveURL(/\/releases$/);
});

test("un release inexistente no muestra notas ni cambios", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/releases/00000000-0000-0000-0000-000000000000");

  await expect(
    page.getByRole("heading", { name: "Cambios respecto de la versión anterior" }),
  ).toHaveCount(0);
  await expect(page.getByText("Ver notas en la fuente")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("sin scroll horizontal a 375, 768 y 1280 px", async ({ page }) => {
  await page.goto("/releases");

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `ancho ${width}px`).toBeLessThanOrEqual(1);
  }
});
