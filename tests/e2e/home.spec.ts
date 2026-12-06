import { expect, test } from "@playwright/test";

test("home page renders the DevPulse shell", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("DevPulse");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("DevPulse");
  await expect(page.getByText("Fase 0 · esqueleto")).toBeVisible();
});
