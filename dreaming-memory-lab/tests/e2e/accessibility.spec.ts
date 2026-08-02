import { existsSync } from "node:fs";
import { expect, test } from "@playwright/test";

const systemChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (existsSync(systemChrome)) {
  test.use({ launchOptions: { executablePath: systemChrome } });
}

test("offers a keyboard skip path and non-color safety language", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /摘要记住发生了什么/ })).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "跳到主要内容" });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();

  await expect(page.getByText("Synthetic Data", { exact: true })).toBeVisible();
  await expect(page.getByText(/全程未预订/)).toBeVisible();
  await expect(page.getByText(/本地确定性模拟器/)).toBeVisible();
});

test("keeps an accessible list alternative for the itinerary context", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "开始 5 分钟演示" }).click();

  await expect(page.getByRole("heading", { name: "Plan V3" })).toBeVisible();
  const itinerary = page.getByRole("list", { name: "Plan V3 六日行程" });
  await expect(itinerary).toBeVisible();
  await expect(itinerary.locator(":scope > li")).toHaveCount(6);
  await expect(page.getByText("AWAKE · 尚未开始 Dream")).toBeVisible();
  await expect(page.getByText("待 Dream 校对").first()).toBeVisible();
});

test("supports keyboard navigation in the engineering Lab tabs", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Lab", exact: true }).click();

  const runTab = page.getByRole("tab", { name: "Run" });
  await runTab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Evidence" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("tabpanel")).toBeVisible();
});

test("honors reduced motion and avoids mobile horizontal overflow", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const durations = await page.locator(".guided-progress__track > span").evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      animation: Number.parseFloat(style.animationDuration),
      transition: Number.parseFloat(style.transitionDuration),
    };
  });
  expect(durations.animation).toBeLessThanOrEqual(0.001);
  expect(durations.transition).toBeLessThanOrEqual(0.001);

  const viewport = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(viewport.scrollWidth).toBe(viewport.clientWidth);
  await expect(page.locator(".guided-start__visual img")).toHaveCSS(
    "object-fit",
    "contain",
  );
});
