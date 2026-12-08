import { expect, test } from "@playwright/test";

test("keeps the active chapter when switching to the map and back on a 3:2 tablet", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1024, height: 683 }, hasTouch: true, reducedMotion: "reduce" });
  try {
    await page.goto("http://127.0.0.1:8787/#/items/three-pockets/report");
    const paper = page.frameLocator("iframe[title=精读报告]");
    const heading = paper.getByRole("heading", { name: /存量与流量/ });
    await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
    const views = page.getByRole("navigation", { name: "阅读视图" });
    const map = views.getByRole("link", { name: "思维导图", exact: true });
    await expect(map).toHaveAttribute("href", /mindmap\?t=42$/);
    await map.tap();
    const detail = page.getByRole("complementary", { name: "节点摘要" });
    await expect(detail.getByRole("heading")).toHaveText("存量与流量");
    const selected = page.locator(".mind-node[data-selected]");
    await expect(selected).toBeInViewport();
    await expect.poll(() => selected.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThan(190);
    await expect(map).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".web-primary-pane")).toHaveCSS("animation-name", "none");
    await views.getByRole("link", { name: "文章总结", exact: true }).tap();
    await expect(page).toHaveURL(/report\?t=42$/);
    await expect(paper.locator("[data-current-chapter]")).toContainText("存量与流量");
    await page.goBack();
    await expect(detail.getByRole("heading")).toHaveText("存量与流量");
  } finally {
    await page.close();
  }
});
