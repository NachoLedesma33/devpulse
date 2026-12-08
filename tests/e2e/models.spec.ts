import { expect, test } from "@playwright/test";

test("el catálogo sin base de datos muestra un estado de error explicativo", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/models");

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Modelos");
  await expect(page.getByRole("search", { name: "Filtros de modelos" })).toBeVisible();
  await expect(page.locator('[data-slot="error-state"]')).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver ficha en la fuente" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("los filtros viajan en la URL", async ({ page }) => {
  await page.goto("/models");

  const provider = page.getByLabel("Proveedor");
  const realProviders = (await provider.locator("option").count()) - 1;
  if (realProviders > 0) {
    const value = await provider.locator("option").nth(1).getAttribute("value");
    await provider.selectOption(value ?? "");
    await expect(page).toHaveURL(/[?&]provider=/);
  } else {
    await expect(provider.locator("option")).toHaveCount(1);
  }

  await page.getByLabel("Precio").selectOption("free");
  await expect(page).toHaveURL(/[?&]free=free/);

  await page.getByLabel("Contexto mínimo").selectOption("131072");
  await expect(page).toHaveURL(/[?&]context=131072/);

  await expect(page.getByRole("button", { name: "Limpiar" })).toBeVisible();
  await page.getByRole("button", { name: "Limpiar" }).click();
  await expect(page).toHaveURL(/\/models$/);
});

test("un modelo inexistente no muestra historial", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/models/00000000-0000-0000-0000-000000000000");

  await expect(page.getByRole("heading", { name: "Historial" })).toHaveCount(0);
  await expect(page.locator("table")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("sin scroll horizontal a 375, 768 y 1280 px", async ({ page }) => {
  await page.goto("/models");

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `ancho ${width}px`).toBeLessThanOrEqual(1);
  }
});
