import { expect, test } from "@playwright/test";

test("top-bar switch to subtitles never highlights 00:08 spuriously, and smart per-row copy adapts to bilingual vs monolingual", async ({ context, page }, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });

  // 1. Open long-form bilingual note Report, then click top-bar 字幕 tab
  await page.goto("/#/items/ai-efficient-learning/report");
  await expect(page.frameLocator("iframe").getByRole("heading", { name: "我如何用 AI 高效学习" })).toBeVisible();
  await page.getByRole("navigation", { name: "阅读视图" }).getByRole("link", { name: "字幕", exact: true }).click();

  await expect(page).toHaveURL(/#\/items\/ai-efficient-learning\/subtitles$/);
  await expect(page.locator('.subtitle-row[aria-current="true"]')).toHaveCount(0);

  // 2. Bilingual row offers 3-way smart copy: 中英对照 | 中文 | 英文
  const firstRow = page.locator('.subtitle-row[data-index="0"]');
  await expect(firstRow).toBeVisible();
  await firstRow.hover();
  const group = firstRow.getByRole("group", { name: "复制本段字幕选项" });
  await expect(group).toBeVisible();

  await group.getByRole("button", { name: "中英对照" }).click();
  const bothText = await page.evaluate(() => navigator.clipboard.readText());
  expect(bothText).toContain("How could we use AI to learn better?");
  expect(bothText).toContain("我们要如何用 AI 更好地学习？");

  await group.getByRole("button", { name: "中文" }).click();
  const zhOnly = await page.evaluate(() => navigator.clipboard.readText());
  expect(zhOnly).toContain("我们要如何用 AI 更好地学习？");
  expect(zhOnly).not.toContain("How could we use AI");

  await group.getByRole("button", { name: "英文" }).click();
  const enOnly = await page.evaluate(() => navigator.clipboard.readText());
  expect(enOnly).toContain("How could we use AI to learn better?");
  expect(enOnly).not.toContain("我们要如何");

  await page.screenshot({ path: info.outputPath("v3-sunset-subtitles-bilingual.png"), animations: "disabled" });

  // 3. Pure-Chinese monolingual note shows ONLY single 1-click 复制 button
  await page.goto("/#/items/fiscal-rebalancing/subtitles");
  const monoRow = page.locator('.subtitle-row[data-index="0"]');
  await expect(monoRow).toBeVisible();
  await monoRow.hover();
  await expect(monoRow.getByRole("group", { name: "复制本段字幕选项" })).toHaveCount(0);
  const singleCopy = monoRow.getByRole("button", { name: "复制本段字幕" });
  await expect(singleCopy).toBeVisible();
  await singleCopy.click();
  const monoCopied = await page.evaluate(() => navigator.clipboard.readText());
  expect(monoCopied.length).toBeGreaterThan(6);
});

test("verifies Sunset uniform Library, TOC outside-click inside iframe, inline custom zoom input, companion resizer, and 27-shard dictionary", async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const dictRequests: string[] = [];
  page.on("request", (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname.startsWith("/dictionaries/")) dictRequests.push(pathname);
  });

  // 1. Unified Sunset Library: zero boxed featured card, zero redundant theme/lighting toggles
  await page.goto("/");
  await expect(page.getByRole("link", { name: "我如何用 AI 高效学习" })).toBeVisible();
  await expect(page.getByRole("link", { name: "削藩与分配：中国财政再平衡的逻辑与路径" })).toBeVisible();
  await expect(page.getByRole("link", { name: "卡巴拉生命树如何通向仪式实践" })).toBeVisible();
  await expect(page.locator(".web-lead-card")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "素笺" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "调节工作室光影" })).toHaveCount(0);

  // Sweep mouse across curved path to verify dense pixel-trail + edge-diffused Sunset plume
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(1220, 620);
  await page.mouse.move(1100, 490, { steps: 14 });
  await page.mouse.move(980, 380, { steps: 14 });
  await page.mouse.move(1060, 280, { steps: 12 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  const trailPixels = await page.locator(".cursor-trail-canvas").evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d")!;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonEmpty = 0;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 10) nonEmpty++;
    }
    return nonEmpty;
  });
  expect(trailPixels).toBeGreaterThan(25);

  await page.screenshot({ path: info.outputPath("v3-sunset-library.png"), animations: "disabled" });

  // Fresh sweep on the dark right margin for 1:1 close-up comparison against circular banding
  await page.mouse.move(1260, 640);
  await page.mouse.move(1140, 520, { steps: 16 });
  await page.mouse.move(1040, 430, { steps: 16 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({
    path: info.outputPath("v3-cursor-glow-closeup.png"),
    clip: { x: 560, y: 120, width: 880, height: 760 },
    animations: "disabled",
  });

  // Toggle `G` architectural 12-col / 8px baseline debug grid
  await page.keyboard.press("g");
  await expect(page.locator(".grid-guides")).toBeVisible();
  await page.keyboard.press("g");
  await expect(page.locator(".grid-guides")).toHaveCount(0);

  // 2. Instant Report Load Benchmark: hover warms report.html + themed srcDoc in memory -> click renders immediately
  const kabbalahLink = page.getByRole("link", { name: "卡巴拉生命树如何通向仪式实践" });
  const prefetchPromise = page.waitForResponse((res) => res.url().endsWith("/kabbalah-tree-of-life/report.html"));
  await kabbalahLink.scrollIntoViewIfNeeded();
  await kabbalahLink.hover();
  await prefetchPromise;

  await page.evaluate(() => {
    (window as unknown as { __reportReadyMs?: number }).__reportReadyMs = undefined;
    let t0 = performance.now();
    window.addEventListener("click", () => { t0 = performance.now(); }, { capture: true, once: true });
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === "toc") {
        (window as unknown as { __reportReadyMs?: number }).__reportReadyMs = performance.now() - t0;
        window.removeEventListener("message", onMsg);
      }
    };
    window.addEventListener("message", onMsg);
  });
  await kabbalahLink.click();
  const frame = page.frameLocator("iframe[title=精读报告]");
  await expect(frame.locator("h1")).toContainText("卡巴拉生命树如何通向仪式实践");
  const inBrowserMs = await page.evaluate(() => (window as unknown as { __reportReadyMs?: number }).__reportReadyMs ?? 9999);
  console.log(`In-browser click-to-report-ready: ${inBrowserMs.toFixed(1)}ms`);
  expect(inBrowserMs).toBeLessThan(900);
  await expect(page.getByRole("button", { name: /要点/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /纸张主题/ })).toBeVisible();

  // Sweep cursor across top-left boundary between header and report-frame to verify zero horizontal seam
  await page.mouse.move(220, 240);
  await page.mouse.move(110, 140, { steps: 14 });
  await page.mouse.move(48, 56, { steps: 12 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({ path: info.outputPath("v3-sunset-report-full.png"), animations: "disabled" });
  await page.screenshot({
    path: info.outputPath("v3-sunset-report-seam-closeup.png"),
    clip: { x: 0, y: 0, width: 960, height: 280 },
    animations: "disabled",
  });

  // Open 目录, then click outside in the bottom-right margin (inside the report iframe!) to collapse it
  await page.getByRole("button", { name: "目录" }).click();
  const tocMenu = page.getByRole("menu", { name: "报告目录" });
  await expect(tocMenu).toBeVisible();
  await page.mouse.click(1380, 820);
  await expect(tocMenu).toHaveCount(0);

  // Click 100% zoom badge to enter custom zoom percentage (e.g. 135%), then double-click to reset 100%
  const zoomBtn = page.getByTestId("zoom-level");
  await expect(zoomBtn).toHaveText("100%");
  await zoomBtn.click();
  const zoomInput = page.getByRole("textbox", { name: "输入缩放百分比" });
  await expect(zoomInput).toBeVisible();
  await zoomInput.fill("135");
  await page.screenshot({ path: info.outputPath("v3-custom-zoom-input.png"), animations: "disabled" });
  await zoomInput.press("Enter");
  await expect(zoomBtn).toHaveText("135%");
  await expect.poll(() => frame.locator("html").evaluate((el) => Number((el as HTMLElement).style.zoom))).toBeCloseTo(1.35, 2);
  await zoomBtn.dblclick();
  await expect(zoomBtn).toHaveText("100%");

  // 3. Seamless Sunset Mindmap with docked inspector (zero beige/black seam, crisp node contrast)
  await page.getByRole("navigation", { name: "阅读视图" }).getByRole("link", { name: "思维导图", exact: true }).click();
  const map = page.locator(".web-mindmap");
  await expect(map.locator(".mind-node.root")).toBeVisible();
  await map.locator(".mind-node.theme").first().click();
  await expect(page.getByRole("complementary", { name: "节点摘要" })).toBeVisible();
  await page.mouse.move(860, 420, { steps: 4 });
  await page.screenshot({ path: info.outputPath("v3-sunset-mindmap.png"), animations: "disabled" });

  // 4. Resizable Companion Split-Pane ("伴读") drag & double-click reset
  await page.goto("/#/items/fiscal-rebalancing/report");
  await expect(page.frameLocator("iframe").getByRole("heading", { name: /削藩与分配/ })).toBeVisible();
  await page.getByRole("button", { name: "伴读" }).click();
  const resizer = page.getByRole("separator", { name: "调整伴读分栏宽度" });
  await expect(resizer).toBeVisible();
  await expect(resizer).toHaveAttribute("aria-valuenow", "58");

  const box = await resizer.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x - 180, box!.y + box!.height / 2, { steps: 6 });
  await page.mouse.up();

  const resizedVal = Number(await resizer.getAttribute("aria-valuenow"));
  expect(resizedVal).toBeLessThan(50);
  await page.screenshot({ path: info.outputPath("v3-sunset-companion.png"), animations: "disabled" });

  await resizer.dblclick();
  await expect(resizer).toHaveAttribute("aria-valuenow", "58");

  // 5. Real Built-In 27-Shard Dictionary Lookup (zero mock, on-demand single letter shard)
  dictRequests.length = 0;
  await page.goto("/#/items/ai-efficient-learning/subtitles");
  const wordBtn = page.locator(".subtitle-list").getByRole("button", { name: "optimize", exact: true }).first();
  await expect(wordBtn).toBeVisible();
  await wordBtn.click();

  const lookup = page.getByRole("dialog", { name: "查词" });
  await expect(lookup).toBeVisible();
  await expect(lookup.getByText("优化", { exact: false }).first()).toBeVisible();
  expect(dictRequests).toContain("/dictionaries/ecdict-zh/o.json");
  expect(dictRequests.some((p) => p.endsWith("ecdict-zh.json"))).toBe(false);
  await page.screenshot({ path: info.outputPath("v3-sunset-lookup.png"), animations: "disabled" });
});

test("Douyin illustrated entry renders embedded video keyframes, lightbox, mindmap, and proofread subtitles", async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/#/items/harmonic-sequence-components/report");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByRole("heading", { name: /何为正序分量与负序分量/ })).toBeVisible();

  const figureImgs = frame.locator("figure.report-figure img");
  await expect(figureImgs).toHaveCount(7);
  for (let idx = 0; idx < 7; idx++) {
    const img = figureImgs.nth(idx);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(async () =>
      await img.evaluate((el) => {
        const image = el as HTMLImageElement;
        return image.complete && image.naturalWidth > 400;
      }),
    ).toBe(true);
  }

  // Verify KaTeX stylesheet loaded cleanly (katex-mathml is visually hidden via position:absolute, never duplicated)
  const katexDisplay = frame.locator(".katex-display").first();
  await expect(katexDisplay).toBeVisible();
  const mathmlPos = await frame.locator(".katex-mathml").first().evaluate((el) => getComputedStyle(el).position);
  expect(mathmlPos).toBe("absolute");

  // Capture exact comparison cards & harmonic phase table with publication-grade KaTeX formulas
  await frame.locator("#s2 .comparison").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("douyin-katex-cards.png"), animations: "disabled" });

  await frame.locator("#s3 table").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("douyin-katex-table.png"), animations: "disabled" });

  // Verify Night paper mode formula contrast
  const paperBtn = page.getByRole("button", { name: /纸张主题/ });
  await paperBtn.click(); // 暖宣
  await paperBtn.click(); // 夜读
  await expect(frame.locator("html")).toHaveAttribute("data-paper-mode", "night");
  await page.screenshot({ path: info.outputPath("douyin-katex-night.png"), animations: "disabled" });
  await paperBtn.click(); // back to 素白

  // Clicking an embedded video frame opens the zoomable Lightbox viewer with close button clear of top bar
  await frame.locator("#s2").scrollIntoViewIfNeeded();
  await figureImgs.nth(2).click();
  await expect(frame.locator(".pz-lightbox[data-open]")).toBeVisible();
  await page.screenshot({ path: info.outputPath("douyin-report-lightbox.png"), animations: "disabled" });
  await frame.locator(".pz-close").click();
  await expect(frame.locator(".pz-lightbox[data-open]")).toHaveCount(0);

  // Mindmap view renders inline KaTeX formulas in leaf cards and right-hand inspector
  await page.getByRole("navigation", { name: "阅读视图" }).getByRole("link", { name: "思维导图", exact: true }).click();
  const map = page.locator(".web-mindmap");
  await expect(map.locator(".mind-node.root")).toContainText("24 阶 NVH");
  await expect(map.locator(".mind-node.leaf .katex").first()).toBeVisible();
  await map.locator(".mind-node.theme").nth(1).click();
  const inspector = page.getByRole("complementary", { name: "节点摘要" });
  await expect(inspector).toBeVisible();
  await expect(inspector.locator(".katex").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("douyin-katex-mindmap.png"), animations: "disabled" });

  // Subtitles view with domain-proofread text + raw ASR toggle
  await page.getByRole("navigation", { name: "阅读视图" }).getByRole("link", { name: "字幕", exact: true }).click();
  await expect(page.locator(".subtitle-list")).toContainText("8 极 48 槽");
  await page.screenshot({ path: info.outputPath("douyin-subtitles.png"), animations: "disabled" });
});
