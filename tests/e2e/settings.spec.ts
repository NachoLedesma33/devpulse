import { expect, test } from "@playwright/test";

test("sin sesión, Ajustes bloquea el acceso y deriva al login", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/settings");

  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ajustes");
  await expect(page.getByText("Necesitás sesión de administrador")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ingresar" })).toHaveAttribute(
    "href",
    "/settings/login",
  );
  await expect(page.getByRole("button", { name: "Guardar" })).toHaveCount(0);
  await expect(page.getByText("En construcción")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("login con contraseña incorrecta muestra un error", async ({ page }) => {
  await page.goto("/settings/login");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ingresar");
  await page.getByLabel("Contraseña de administrador").fill("password-incorrecta");
  await page.getByRole("button", { name: "Ingresar" }).click();

  await expect(page.getByRole("alert")).toBeVisible();
});

test("sin scroll horizontal a 375, 768 y 1280 px", async ({ page }) => {
  await page.goto("/settings");

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `ancho ${width}px`).toBeLessThanOrEqual(1);
  }
});
