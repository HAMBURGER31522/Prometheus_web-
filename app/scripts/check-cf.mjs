import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = import.meta.url.startsWith("file://") ? resolve(dirname(fileURLToPath(import.meta.url)), "..") : process.cwd();
const repoRoot = resolve(appDir, "..");
const defaultSitePath = resolve(repoRoot, "site.json");

export async function readSiteConfig(sitePath = defaultSitePath) {
  const raw = await readFile(sitePath, "utf8").catch((error) => {
    if (error.code === "ENOENT") return "{}";
    throw error;
  });
  const parsed = JSON.parse(raw);
  return {
    name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : "Prometheus",
    workerName: typeof parsed.workerName === "string" && parsed.workerName.trim() ? parsed.workerName.trim() : "prometheus-web",
    productionBranch: typeof parsed.productionBranch === "string" && parsed.productionBranch.trim() ? parsed.productionBranch.trim() : "Prometheus_web",
    productionUrl: typeof parsed.productionUrl === "string" ? parsed.productionUrl.trim().replace(/\/+$/, "") : "",
    cloudflareBound: Boolean(parsed.cloudflareBound),
  };
}

export async function bindCloudflareSite(urlValue, sitePath = defaultSitePath) {
  const parsed = URL.parse(urlValue?.trim() ?? "");
  if (!parsed || parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("需要有效的 HTTPS 生产站点地址，例如 https://prometheus-web.your-subdomain.workers.dev");
  }
  const current = await readSiteConfig(sitePath);
  const next = {
    ...current,
    productionUrl: parsed.origin,
    cloudflareBound: true,
  };
  await writeFile(sitePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

export function probeWranglerAuth(env = process.env, probeExec = execFileSync) {
  if (typeof env.CLOUDFLARE_API_TOKEN === "string" && env.CLOUDFLARE_API_TOKEN.trim()) {
    return { authenticated: true, method: "api-token" };
  }
  try {
    const bin = process.platform === "win32" ? "npx.cmd" : "npx";
    const output = probeExec(bin, ["wrangler", "whoami"], {
      cwd: appDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 8000,
      env: { ...env, WRANGLER_SEND_METRICS: "false" },
    });
    if (/logged in|account id|associated with the email/i.test(output)) {
      return { authenticated: true, method: "wrangler-oauth" };
    }
  } catch {
    // Offline sandbox or not logged in yet.
  }
  return { authenticated: false, method: "none" };
}

export async function checkCloudflareOnboarding({ sitePath = defaultSitePath, env = process.env, skipCliProbe = false } = {}) {
  const site = await readSiteConfig(sitePath);
  const auth = skipCliProbe
    ? { authenticated: Boolean(env.CLOUDFLARE_API_TOKEN?.trim()), method: env.CLOUDFLARE_API_TOKEN?.trim() ? "api-token" : "none" }
    : probeWranglerAuth(env);
  const ready = site.cloudflareBound || auth.authenticated;
  return {
    ready,
    cloudflareBound: site.cloudflareBound,
    productionUrl: site.productionUrl || null,
    workerName: site.workerName,
    productionBranch: site.productionBranch,
    authMethod: auth.method,
    onboardingSteps: ready ? [] : [
      "【首次运行必做 · 绑定 Cloudflare 账号】当前尚未绑定 Cloudflare 部署目标，请先引导主人完成以下任一方式：",
      `方式 A（推荐 · Git 自动构建）：登录 Cloudflare Dashboard → Workers & Pages → Create → 连接本 GitHub 仓库（分支 ${site.productionBranch}，根目录 app，构建命令 npm run build:web，发布命令 npx wrangler deploy），拿到域名后执行：npm --prefix app run check:cf -- --bind https://<你的域名>`,
      "方式 B（CLI 直接发布）：在终端执行 npx --prefix app wrangler login（或在云端 AI 环境变量配置 CLOUDFLARE_API_TOKEN），随后即可直接运行 npm --prefix app run deploy:web。",
    ],
  };
}

if (process.argv[1] && import.meta.url.startsWith("file:") && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const bindIndex = args.indexOf("--bind");
  try {
    if (bindIndex !== -1) {
      const url = args[bindIndex + 1];
      const updated = await bindCloudflareSite(url);
      console.log(`已记录 Cloudflare 生产站点：${updated.productionUrl}`);
    } else {
      const status = await checkCloudflareOnboarding({ skipCliProbe: args.includes("--offline") });
      if (args.includes("--json")) {
        console.log(JSON.stringify(status, null, 2));
      } else if (status.ready) {
        console.log(`Cloudflare 状态：已就绪（${status.productionUrl || status.authMethod}）`);
      } else {
        for (const line of status.onboardingSteps) console.log(line);
        process.exitCode = 2;
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
