import { expect, type Page, test } from "@playwright/test";

const route = "/#/items/long-subtitles/subtitles";
const bilingual = {
  version: 1, id: "test-bilingual", name: "双语样例", language: "en-zh",
  entries: { compare: { headword: "compare", text: "v. 比较；对照\nCompare the two examples. 比较这两个例子。" } },
};
const english = {
  version: 1, id: "test-english", name: "英语样例", language: "en-en",
  entries: { compare: { headword: "compare", text: "To look for similarities or differences.\n<b>Plain text</b>" } },
};
const bundledBilingual = {
  version: 1, id: "built-in-bilingual", name: "内置双解", language: "en-zh",
  entries: { compare: { headword: "compare", phonetic: "/kəmˈpeər/", text: "内置英汉释义\n\nLook at how these examples compare." } },
};
const bundledEnglish = {
  version: 1, id: "built-in-english", name: "内置英英", language: "en-en",
  entries: { compare: { headword: "compare", text: "Examine two things together." } },
};

async function dictionaries(page: Page) {
  const packs = [bundledBilingual, bundledEnglish];
  await page.route("**/dictionaries/*.json", async (route) => {
    const file = new URL(route.request().url()).pathname.split("/").at(-1);
    if (file === "index.json") {
      await route.fulfill({ json: { version: 1, dictionaries: packs.map(({ id, name, language }) => ({
        id, name, language, url: `/dictionaries/${id}.json`,
      })) } });
      return;
    }
    const pack = packs.find(({ id }) => file === `${id}.json`);
    if (pack) await route.fulfill({ json: pack });
    else await route.fulfill({ status: 404 });
  });
}

function packFile(pack: unknown) {
  return { name: "test-dictionary.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(pack)) };
}

test("shows definitions on first open, switches segmented dictionary pills in place, and stars to vocabulary", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/dictionaries/") || url.hostname !== "127.0.0.1") requests.push(url.pathname);
  });
  await dictionaries(page);
  await page.goto(route);
  await expect.poll(() => requests).toEqual(["/dictionaries/index.json"]);

  const word = page.getByRole("button", { name: "Compare", exact: true }).first();
  await word.focus();
  await page.keyboard.press("Enter");

  const popup = page.getByRole("dialog", { name: "查词" });
  const tablist = popup.getByRole("tablist", { name: "切换词典" });
  const zhTab = tablist.getByRole("tab", { name: "英汉双解" });
  const enTab = tablist.getByRole("tab", { name: "英英释义" });

  await expect(zhTab).toBeFocused();
  await expect(popup.getByText("/kəmˈpeər/")).toBeVisible();
  await expect(popup.getByText("内置英汉释义")).toBeVisible();
  await expect(popup.getByRole("link")).toHaveCount(0);
  await expect.poll(() => popup.evaluate((element) => element.getAnimations().some((animation) => animation.playState === "running"))).toBe(false);

  const bounds = await popup.boundingBox();
  await enTab.click();
  await expect(popup.getByText("Examine two things together.")).toBeVisible();
  expect(await popup.boundingBox()).toEqual(bounds);

  // Star word into local Vocabulary Notebook
  await popup.getByRole("button", { name: "加入生词本" }).click();
  await expect(popup.getByRole("button", { name: "移出生词本" })).toBeVisible();

  await zhTab.click();
  await expect(popup.getByText("内置英汉释义")).toBeVisible();
  expect(requests).toEqual(["/dictionaries/index.json", "/dictionaries/built-in-bilingual.json", "/dictionaries/built-in-english.json"]);

  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(word).toBeFocused();
});

test("imports local MDX JSON dictionary packs, switches tabs and persists without uploading", async ({ page }) => {
  await dictionaries(page);
  await page.goto(route);
  const word = page.getByRole("button", { name: "Compare", exact: true }).first();
  await word.click();
  const popup = page.getByRole("dialog", { name: "查词" });
  const file = popup.locator("input[type=file]");
  const tablist = popup.getByRole("tablist", { name: "切换词典" });
  await expect(popup.getByText("内置英汉释义")).toBeVisible();

  const traffic: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") traffic.push(request.url()); });
  await file.setInputFiles(packFile({ version: 2 }));
  await expect(popup.getByRole("alert")).toContainText("无法识别");
  await file.setInputFiles(packFile(bilingual));
  await expect(popup.getByText("比较；对照", { exact: false })).toBeVisible();
  await file.setInputFiles(packFile(english));
  await expect(popup.getByText("<b>Plain text</b>")).toBeVisible();
  await expect(popup.locator("b")).toHaveCount(0);

  await tablist.getByRole("tab", { name: "双语样例" }).click();
  await expect(popup.getByText("比较；对照", { exact: false })).toBeVisible();
  expect(traffic).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await expect(word).toBeFocused();

  await page.reload();
  await word.click();
  await expect(tablist.getByRole("tab")).toHaveCount(4);
  await tablist.getByRole("tab", { name: "英语样例" }).click();
  await expect(popup.getByText("<b>Plain text</b>")).toBeVisible();
  await file.setInputFiles(packFile({ ...english, entries: { sentence: { headword: "sentence", text: "A group of words." } } }));
  await expect(popup.getByText("此词典未收录该词。")).toBeVisible();
  await popup.getByRole("button", { name: "管理词典" }).click();
  await popup.getByRole("button", { name: "移除当前词典" }).click();
  await expect(tablist.getByRole("tab")).toHaveCount(3);
  await expect(popup.getByText("内置英汉释义")).toBeVisible();
  await expect(popup.getByRole("link")).toHaveCount(0);
});

test("keeps the definition and segmented dictionary bar usable on phone and 3:2 tablet", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await dictionaries(page);
    await page.goto(`http://127.0.0.1:8787${route}`);
    const word = page.getByRole("button", { name: "Compare", exact: true }).first();
    await word.tap();
    const popup = page.getByRole("dialog", { name: "查词" });
    const text = Array.from({ length: 40 }, (_, index) => `Definition or example ${index + 1}.`).join("\n");
    const pack = { ...english, entries: { compare: { headword: "compare", text } } };
    await popup.locator("input[type=file]").setInputFiles(packFile(pack));
    const definition = popup.locator(".web-lookup-entry");
    const tablist = popup.getByRole("tablist", { name: "切换词典" });
    await expect(definition).toContainText("Definition or example 40.");

    for (const [width, height] of [[390, 844], [1024, 683], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(async () => {
        const bounds = await popup.boundingBox();
        return Boolean(bounds && bounds.x >= 7 && bounds.x + bounds.width <= width - 7 &&
          bounds.y >= 7 && bounds.y + bounds.height <= height - 7);
      }).toBe(true);
      await expect(tablist).toBeInViewport({ ratio: 1 });
      await definition.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      await expect(popup).toBeVisible();
    }
    await popup.getByRole("button", { name: "关闭查词" }).tap();
    await expect(popup).toHaveCount(0);
  } finally {
    await page.close();
  }
});
