import { expect, test } from "@playwright/test";

test("el feed muestra un estado vacío explicativo sin errores", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/feed");

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feed de cambios");
  await expect(page.getByRole("status")).toContainText("Todavía no hay cambios");
  expect(errors).toEqual([]);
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
