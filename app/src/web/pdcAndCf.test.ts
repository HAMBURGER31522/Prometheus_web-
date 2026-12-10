import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error ESM build script imported for unit testing
import { buildContent } from "../../scripts/build-content.mjs";
// @ts-expect-error ESM build script imported for unit testing
import { bindCloudflareSite, checkCloudflareOnboarding } from "../../scripts/check-cf.mjs";
// @ts-expect-error ESM build script imported for unit testing
import { collectTreeNodes, treeToMarkdown } from "../../scripts/content-formats.mjs";

describe("Cloudflare first-run onboarding & PDC mindmap derivation", () => {
  it("reports onboarding steps until a production HTTPS site or token is bound", async () => {
    const dir = await mkdtemp(join(tmpdir(), "prometheus-cf-"));
    const sitePath = join(dir, "site.json");
    try {
      const unbound = await checkCloudflareOnboarding({ sitePath, env: {}, skipCliProbe: true });
      expect(unbound.ready).toBe(false);
      expect(unbound.onboardingSteps[0]).toContain("首次运行必做");

      const withToken = await checkCloudflareOnboarding({
        sitePath,
        env: { CLOUDFLARE_API_TOKEN: "cf-token-123" },
        skipCliProbe: true,
      });
      expect(withToken.ready).toBe(true);
      expect(withToken.authMethod).toBe("api-token");

      const bound = await bindCloudflareSite("https://prometheus-web.example.workers.dev/", sitePath);
      expect(bound.productionUrl).toBe("https://prometheus-web.example.workers.dev");
      const verified = await checkCloudflareOnboarding({ sitePath, env: {}, skipCliProbe: true });
      expect(verified.ready).toBe(true);
      expect(verified.cloudflareBound).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("derives clean PDC Markdown outline and searchable node paths from mindmap.json", () => {
    const tree = {
      title: "三个口袋里的钱如何流动",
      root: {
        type: "root",
        label: "三个口袋",
        summary: "用双边账本看清资金流动。",
        children: [
          {
            type: "theme",
            label: "时点与期间",
            summary: "区分余额与进出。",
            children: [
              {
                type: "leaf",
                label: "存量与流量",
                time: 42,
                summary: "余额在时点比较",
                detail: "期末余额等于期初余额加期间净流入。",
                children: [],
              },
            ],
          },
        ],
      },
    };
    const md = treeToMarkdown(tree);
    expect(md).toContain("# 三个口袋里的钱如何流动");
    expect(md).toContain("## 时点与期间");
    expect(md).toContain("[00:42] 存量与流量");
    expect(md).toContain("期末余额等于期初余额加期间净流入。");

    const nodes = collectTreeNodes(tree);
    expect(nodes).toHaveLength(2);
    expect(nodes[1]).toMatchObject({
      label: "存量与流量",
      path: "时点与期间 › 存量与流量",
      time: 42,
    });
  });

  it("compiles inline and display LaTeX via KaTeX while preserving currency and code spans", async () => {
    const dir = await mkdtemp(join(tmpdir(), "prometheus-katex-"));
    const root = join(dir, "content");
    const out = join(dir, "dist");
    try {
      const mdSlug = join(root, "math-md");
      await mkdir(mdSlug, { recursive: true });
      await writeFile(join(mdSlug, "entry.json"), JSON.stringify({ title: "Markdown 公式测试", date: "2026-12-09" }));
      await writeFile(
        join(mdSlug, "summary.md"),
        "# Markdown 公式测试\n\n行内矢量 $\\vec{u}_s = \\frac{3}{2} u_s e^{j\\omega t}$，价格从 $100 涨到 $200，环境变量 `$VIDEO_URL`。\n\n$$f(t) = -f\\left(t + \\frac{T}{2}\\right)$$\n",
      );

      const htmlSlug = join(root, "math-html");
      await mkdir(htmlSlug, { recursive: true });
      await writeFile(join(htmlSlug, "entry.json"), JSON.stringify({ title: "HTML 公式测试", date: "2026-12-09" }));
      await writeFile(
        join(htmlSlug, "report.html"),
        "<!doctype html><html><head><title>HTML</title></head><body><main class=\"paper\"><p>相角 $\\phi_k - \\frac{2\\pi}{3}$，脚本 <code>$HOME</code>，开销 \\$50。</p><p>$$\\Delta\\omega = 6\\omega_1$$</p></main></body></html>",
      );

      await buildContent({ root, out });

      const renderedMd = await readFile(join(out, "content/math-md/report.html"), "utf8");
      expect(renderedMd).toContain("/katex/katex.min.css");
      expect(renderedMd).toContain("katex-mathml");
      expect(renderedMd).toContain("价格从 $100 涨到 $200");
      expect(renderedMd).toContain("<code>$VIDEO_URL</code>");

      const renderedHtml = await readFile(join(out, "content/math-html/report.html"), "utf8");
      expect(renderedHtml).toContain("/katex/katex.min.css");
      expect(renderedHtml).toContain("katex-display");
      expect(renderedHtml).toContain("<code>$HOME</code>");
      expect(renderedHtml).toContain("开销 $50。");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
