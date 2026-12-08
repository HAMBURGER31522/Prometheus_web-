import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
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
});
