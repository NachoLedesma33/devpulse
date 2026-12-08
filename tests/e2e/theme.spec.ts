import { expect, test } from "@playwright/test";

test("la paleta cambia sin recargar y persiste al recargar", async ({ page }) => {
  await page.goto("/");

  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "default");

  const before = await html.evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--primary").trim(),
  );

  const oceano = page.getByRole("button", { name: "Océano", exact: true });
  await oceano.click();

  await expect(html).toHaveAttribute("data-theme", "oceano");
  await expect(oceano).toHaveAttribute("aria-pressed", "true");

  const after = await html.evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--primary").trim(),
  );
  expect(after).not.toBe(before);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "oceano");
});

test("las 5 paletas están disponibles en el grupo accesible", async ({ page }) => {
  await page.goto("/");
  const group = page.getByRole("group", { name: "Paleta" });
  for (const label of ["Neutro", "Océano", "Bosque", "Violeta", "Ámbar"]) {
    await expect(group.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
});
