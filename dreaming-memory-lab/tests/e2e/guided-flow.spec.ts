import { existsSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

const systemChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (existsSync(systemChrome)) {
  test.use({ launchOptions: { executablePath: systemChrome } });
}

const screenshots = path.join(process.cwd(), "artifacts", "screenshots");

async function isolateBrowserState(page: Page): Promise<string[]> {
  const attemptedExternalRequests: string[] = [];

  await page.route("**/*", async (route) => {
    const requestUrl = route.request().url();
    const url = new URL(requestUrl);
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname !== "127.0.0.1"
    ) {
      attemptedExternalRequests.push(requestUrl);
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });

  await page.addInitScript(() => {
    const isolationMarker = "dreaming-e2e-storage-cleared";
    if (window.sessionStorage.getItem(isolationMarker) !== "true") {
      window.localStorage.clear();
      window.sessionStorage.setItem(isolationMarker, "true");
    }
  });

  return attemptedExternalRequests;
}

function expectNoExternalRequests(attemptedExternalRequests: string[]): void {
  expect(
    attemptedExternalRequests,
    `The UI attempted external HTTP(S) requests:\n${attemptedExternalRequests.join("\n")}`,
  ).toEqual([]);
}

async function openFreshDemo(page: Page): Promise<void> {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /摘要记住发生了什么/ }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.localStorage.length))
    .toBe(0);
}

async function moveToWake(page: Page): Promise<void> {
  await page.getByRole("button", { name: "开始 5 分钟演示" }).click();
  await expect(page.getByRole("heading", { name: "Plan V3" })).toBeVisible();
  await page.getByRole("button", { name: "Start Dream" }).click();
  await expect(
    page.getByRole("heading", { name: "同一场梦，先看四个阶段" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "跳过回放并查看醒来报告" })
    .click();
  await expect(
    page.getByRole("heading", { name: "东京家庭行程唤醒报告" }),
  ).toBeVisible();
  await expect(
    page.getByText("行程变化：发现 3 个冲突，形成 2 个当前可审核方案。"),
  ).toBeVisible();
}

test("completes the signed guided flow, semantic rehydrate, two undos, and fail-closed recovery", async ({
  page,
}) => {
  test.setTimeout(45_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const attemptedExternalRequests = await isolateBrowserState(page);

  await openFreshDemo(page);
  await page.getByRole("button", { name: "开始 5 分钟演示" }).click();
  await expect(page.getByRole("heading", { name: "Plan V3" })).toBeVisible();
  await expect(page.getByText("AWAKE · 尚未开始 Dream")).toBeVisible();
  await page.screenshot({
    path: path.join(screenshots, "awake-desktop.png"),
    fullPage: false,
  });

  await page.getByRole("button", { name: "Start Dream" }).click();
  await expect(
    page.getByRole("heading", { name: "同一场梦，先看四个阶段" }),
  ).toBeVisible();
  await expect(page.locator('[data-phase="dreaming"]')).toBeVisible();
  await expect(page.getByText("回放中").first()).toBeVisible();
  await page.screenshot({
    path: path.join(screenshots, "running-desktop.png"),
    fullPage: false,
  });

  await page
    .getByRole("button", { name: "跳过回放并查看醒来报告" })
    .click();
  await expect(
    page.getByRole("heading", { name: "东京家庭行程唤醒报告" }),
  ).toBeVisible();
  await expect(
    page.getByText("行程变化：发现 3 个冲突，形成 2 个当前可审核方案。"),
  ).toBeVisible();

  const wakeCounts = page.locator(".wake-report__counts dd");
  await expect(wakeCounts).toHaveText(["3", "2", "0"]);
  const comfort = page.getByRole("article", { name: "舒适优先" });
  await expect(comfort.getByText("¥19,330", { exact: true })).toBeVisible();
  await expect(comfort.getByText("4.1 km", { exact: true })).toBeVisible();
  await expect(comfort.getByText("未预订", { exact: true })).toBeVisible();
  await comfort.getByRole("button", { name: "选择舒适优先" }).click();
  await expect(
    comfort.getByRole("button", { name: "已选择舒适优先" }),
  ).toHaveAttribute("aria-pressed", "true");

  const evidenceTrigger = comfort.getByRole("button", {
    name: "查看为何需要换房的基线风险证据 · 舒适优先",
  });
  await evidenceTrigger.click();
  const evidenceDialog = page.getByRole("dialog", { name: "Evidence Chain" });
  await expect(evidenceDialog).toBeVisible();
  await expect(
    evidenceDialog.getByRole("heading", {
      name: "基线风险证据，不是分支库存证明",
    }),
  ).toBeVisible();
  await expect(evidenceDialog).toContainText("原始摘录 3");
  await expect(evidenceDialog).toContainText("分支容量 4");
  await expect(evidenceDialog).toContainText("Hypothetical Simulation");
  await expect(evidenceDialog).toContainText("不代表已锁定库存");

  const closeEvidence = evidenceDialog.getByRole("button", { name: "关闭" });
  const sourceExcerpt = evidenceDialog.getByLabel("基线原始摘录");
  await expect(closeEvidence).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(sourceExcerpt).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(closeEvidence).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(evidenceDialog).toBeHidden();
  await expect(evidenceTrigger).toBeFocused();

  await page.screenshot({
    path: path.join(screenshots, "wake-desktop.png"),
    fullPage: false,
  });

  await page.getByRole("button", { name: "进入审核与版本" }).click();
  await expect(page.getByRole("heading", { name: "审核与版本" })).toBeVisible();
  await page.getByRole("button", { name: "接受为 V4 草案" }).click();
  await expect(
    page.getByRole("button", { name: "撤销 Plan V4 Draft" }),
  ).toBeVisible();
  await expect(page.getByText("V4 Draft", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("未预订", { exact: true }).first()).toBeVisible();
  await page
    .getByRole("button", { name: "单独确认 Candidate Memory" })
    .click();
  await expect(
    page.getByRole("button", { name: "撤销已确认记忆" }),
  ).toBeVisible();
  await expect(page.getByText("2 events", { exact: true })).toBeVisible();

  const signaturesBeforeReload = await Promise.all([
    page.getByTestId("plan-signature").textContent(),
    page.getByTestId("dream-signature").textContent(),
    page.getByTestId("audit-signature").textContent(),
  ]);
  expect(signaturesBeforeReload.every((signature) => Boolean(signature))).toBe(true);

  await page.reload();
  await expect(page.getByRole("heading", { name: "审核与版本" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "撤销 Plan V4 Draft" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "撤销已确认记忆" }),
  ).toBeVisible();
  await expect(page.getByText("2 events", { exact: true })).toBeVisible();
  await expect(page.getByTestId("plan-signature")).toHaveText(
    signaturesBeforeReload[0] ?? "",
  );
  await expect(page.getByTestId("dream-signature")).toHaveText(
    signaturesBeforeReload[1] ?? "",
  );
  await expect(page.getByTestId("audit-signature")).toHaveText(
    signaturesBeforeReload[2] ?? "",
  );
  await page.screenshot({
    path: path.join(screenshots, "accepted-desktop.png"),
    fullPage: false,
  });

  await page.getByRole("button", { name: "撤销 Plan V4 Draft" }).click();
  await expect(
    page.getByRole("heading", { name: "Reversal · 已恢复 V3" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "撤销已确认记忆" }).click();
  await expect(page.getByRole("button", { name: "记忆已独立撤销" })).toBeVisible();
  const completedUndo =
    "V4 草案已被安全验证；未发生预订或外部写入。Undo 恢复了 V3 的 Plan Content，Audit 仍完整保留。";
  await expect(page.getByText(completedUndo, { exact: true })).toBeVisible();
  await expect(page.getByText("0 次外部操作", { exact: true })).toBeVisible();
  await expect(page.getByText("4 events", { exact: true })).toBeVisible();
  await page.screenshot({
    path: path.join(screenshots, "undone-desktop.png"),
    fullPage: false,
  });

  await page.getByRole("button", { name: "Adapter 超时" }).click();
  const failure = page.locator('[data-failure-code="adapter_timeout"]');
  await expect(failure).toBeVisible();
  await expect(
    failure.getByRole("heading", { name: "Adapter 没有在时限内返回" }),
  ).toBeVisible();
  await expect(failure.getByText("提交已阻断", { exact: true })).toBeVisible();
  await page.screenshot({
    path: path.join(screenshots, "failed-desktop.png"),
    fullPage: false,
  });
  await failure
    .getByRole("button", { name: "清除预览并保留可信投影" })
    .click();
  await expect(failure).toBeHidden();
  await expect(page.getByText(completedUndo, { exact: true })).toBeVisible();

  expectNoExternalRequests(attemptedExternalRequests);
});

test("keeps the evidence drawer keyboard-contained and restores its trigger", async ({
  page,
}) => {
  test.setTimeout(30_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const attemptedExternalRequests = await isolateBrowserState(page);

  await openFreshDemo(page);
  await moveToWake(page);
  const comfort = page.getByRole("article", { name: "舒适优先" });
  const trigger = comfort.getByRole("button", {
    name: "查看为何需要换房的基线风险证据 · 舒适优先",
  });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Evidence Chain" });
  const close = dialog.getByRole("button", { name: "关闭" });
  const excerpt = dialog.getByLabel("基线原始摘录");
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(excerpt).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  expectNoExternalRequests(attemptedExternalRequests);
});

test("renders the guided entry at 390 by 844 without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const attemptedExternalRequests = await isolateBrowserState(page);

  await openFreshDemo(page);
  const viewport = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(viewport.scrollWidth).toBe(viewport.clientWidth);
  await page.screenshot({
    path: path.join(screenshots, "guided-mobile.png"),
    fullPage: false,
  });

  expectNoExternalRequests(attemptedExternalRequests);
});
