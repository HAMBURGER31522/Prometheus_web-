import { expect, test } from "@playwright/test";

const route = "/#/items/long-subtitles/subtitles";
const bilingual = {
  version: 1, id: "test-bilingual", name: "双语样例", language: "en-zh",
  entries: { compare: { headword: "compare", text: "v. 比较；对照\nCompare the two examples. 比较这两个例子。" } },
};
const english = {
  version: 1, id: "test-english", name: "英语样例", language: "en-en",
  entries: { compare: { headword: "compare", text: "To look for similarities or differences.\n<b>Plain text</b>" } },
};

function packFile(pack: unknown) {
  return { name: "test-dictionary.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(pack)) };
}

test("imports local dictionary packs, switches sources and persists without uploading", async ({ page }) => {
  await page.goto(route);
  const word = page.getByRole("button", { name: "Compare", exact: true }).first();
  await word.focus();
  await page.keyboard.press("Enter");
  const popup = page.getByRole("dialog", { name: "查词" });
  const file = popup.locator("input[type=file]");
  const selector = popup.getByRole("combobox", { name: "切换词典" });
  await expect(selector).toBeFocused();
  await expect(popup.getByRole("link", { name: "韦氏" })).toHaveAttribute("href", /merriam-webster/);

  const traffic: string[] = [];
  page.on("request", (request) => traffic.push(request.url()));
  await file.setInputFiles(packFile({ version: 2 }));
  await expect(popup.getByRole("alert")).toContainText("无法识别");
  await file.setInputFiles(packFile(bilingual));
  await expect(popup.getByText("比较；对照", { exact: false })).toBeVisible();
  await file.setInputFiles(packFile(english));
  await expect(popup.getByText("<b>Plain text</b>")).toBeVisible();
  await expect(popup.locator("b")).toHaveCount(0);
  await selector.selectOption(bilingual.id);
  await expect(popup.getByText("比较；对照", { exact: false })).toBeVisible();
  expect(traffic).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(word).toBeFocused();

  await page.reload();
  await word.click();
  await expect(selector.getByRole("option")).toHaveCount(3);
  await selector.selectOption(english.id);
  await expect(popup.getByText("<b>Plain text</b>")).toBeVisible();
  await file.setInputFiles(packFile({ ...english, entries: { sentence: { headword: "sentence", text: "A group of words." } } }));
  await expect(popup.getByText("此词典未收录该词。")).toBeVisible();
  await popup.getByRole("button", { name: "移除当前词典" }).click();
  await expect(selector.getByRole("option")).toHaveCount(2);
  await expect(popup.getByText("比较；对照", { exact: false })).toBeVisible();
  await selector.selectOption(":online");
  await expect(popup.getByRole("link", { name: "韦氏" })).toBeVisible();
});

test("keeps the definition and dictionary selector usable on phone and 3:2 tablet", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.goto(`http://127.0.0.1:8787${route}`);
    const word = page.getByRole("button", { name: "Compare", exact: true }).first();
    await word.tap();
    const popup = page.getByRole("dialog", { name: "查词" });
    const text = Array.from({ length: 40 }, (_, index) => `Definition or example ${index + 1}.`).join("\n");
    const pack = { ...english, entries: { compare: { headword: "compare", text } } };
    await popup.locator("input[type=file]").setInputFiles(packFile(pack));
    const definition = popup.locator(".web-lookup-entry");
    const selector = popup.getByRole("combobox", { name: "切换词典" });
    await expect(definition).toContainText("Definition or example 40.");

    for (const [width, height] of [[390, 844], [1024, 683], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => {
        const bounds = await popup.boundingBox();
        return Boolean(bounds && bounds.x >= 7 && bounds.x + bounds.width <= width - 7 &&
          bounds.y >= 7 && bounds.y + bounds.height <= height - 7);
      }).toBe(true);
      await expect(selector).toBeInViewport({ ratio: 1 });
      await definition.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      await expect(popup).toBeVisible();
    }
    await popup.getByRole("button", { name: "关闭查词" }).tap();
    await expect(popup).toHaveCount(0);
  } finally {
    await page.close();
  }
});
