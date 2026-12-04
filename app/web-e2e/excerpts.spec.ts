import { expect, test } from "@playwright/test";

test("follows a report chapter to its subtitle, copies the excerpt, and returns at the same time", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await context.newPage();
  try {
    await page.goto("http://127.0.0.1:8787/#/items/three-pockets/mindmap");
    await page.getByRole("button", { name: "适应画布" }).tap();
    await page.locator(".mind-label").getByText("存量与流量", { exact: true }).tap();
    await page.getByRole("link", { name: "在精读中查看" }).tap();
    const paper = page.frameLocator("iframe");
    const chapter = paper.locator("[data-current-chapter]");
    await expect(chapter).toContainText("存量与流量");
    await paper.getByRole("button", { name: "对照字幕 00:42" }).tap();
    await expect(page).toHaveURL(/\/subtitles\?t=42$/);
    const row = page.locator('.subtitle-row[aria-current="true"]');
    await expect(row).toBeInViewport();
    await expect(row.getByText("当前段")).toBeVisible();
    await expect(row).toContainText("A balance is measured at a point in time.");
    await expect(row.getByRole("link", { name: "到原视频核对" })).toHaveCount(0);
    await row.getByRole("button", { name: "复制摘录" }).tap();
    await expect(row.getByRole("status")).toHaveText("已复制");
    const excerpt = await page.evaluate(() => navigator.clipboard.readText());
    expect(excerpt).toContain("字幕：A balance is measured at a point in time.");
    expect(excerpt).toContain("译文：余额要在一个时点量。");
    expect(excerpt).toContain("《三个口袋里的钱如何流动》 00:00:42");
    const shared = await context.newPage();
    await shared.goto(excerpt.split("\n").find((line) => line.startsWith("阅读："))!.slice(3));
    await shared.reload();
    await expect(shared.locator('.subtitle-row[aria-current="true"]')).toContainText("A balance is measured");
    await shared.close();
    await row.getByRole("link", { name: "回到精读" }).tap();
    await expect(page).toHaveURL(/\/report\?t=42$/);
    await expect(chapter).toContainText("存量与流量");
    await page.goto("http://127.0.0.1:8787/#/items/three-pockets/report");
    await paper.getByRole("button", { name: "对照字幕 00:42" }).tap();
    await expect(row).toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(/\/report\?t=42$/);
    await expect(chapter).toContainText("存量与流量");
  } finally {
    await context.close();
  }
});

test("locates distant and nearby subtitle rows and labels the version and source in copied excerpts", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const row = page.locator('.subtitle-row[aria-current="true"]');
  await page.goto("/#/items/long-subtitles/subtitles?t=399609");
  await expect(row).toBeInViewport();
  await expect(row).toHaveAttribute("data-index", "999");
  await expect(row.getByText("当前段")).toBeVisible();
  await page.goto("/#/items/long-subtitles/subtitles?t=180");
  await expect(row.getByText("邻近段")).toBeVisible();
  await expect(row).toHaveAttribute("data-index", "0");
  await page.goto("/#/items/long-subtitles/subtitles?t=399617");
  await expect(page.getByText("这个时间没有字幕")).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.goto("/#/items/long-subtitles/subtitles?t=9");
  await page.getByRole("switch", { name: "原始识别" }).click();
  await expect(page).toHaveURL(/\?t=9&raw=1$/);
  await row.getByRole("button", { name: "复制摘录" }).click();
  await expect(row.getByRole("status")).toHaveText("已复制");
  const excerpt = await page.evaluate(() => navigator.clipboard.readText());
  expect(excerpt).toContain("原始识别：Original transcript.");
  expect(excerpt).not.toContain("译文：");
  expect(excerpt).toContain("subtitles?t=9&raw=1");
  await page.reload();
  await expect(row).toContainText("Original transcript.");
  await page.goto("/#/items/legacy-html/subtitles?t=125");
  await expect(row.getByRole("link", { name: "到原视频核对" })).toHaveAttribute("href", /p=3&t=125$/);
  await page.goto("/#/items/plain-subtitles/subtitles?t=12");
  await expect(page.getByText("仅有文本的旧字幕。")).toBeVisible();
  await expect(page.getByRole("button", { name: "复制摘录" })).toHaveCount(0);
});
