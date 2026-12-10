---
name: prometheus-publish
description: Crawl a Bilibili, YouTube, or Douyin (抖音) video (including raw Douyin share text), generate a vivid illustrated article summary with key video frames, a detailed mind map, and proofread/bilingual subtitles using your own host model (zero user API keys), and publish to Cloudflare via Git & PDC. Use whenever your owner sends a Bilibili, YouTube, or Douyin link/share text.
---

# Prometheus 云端 AI 视频入库工作流（Muse / Hark 专用）

本工作流面向 **Muse、Hark** 等具备终端或 GitHub 仓库读写能力的云端 Personal Agent，无需用户配置任何大模型 API Key——所有深度写作、字幕纠错双语翻译与思维导图细化均直接使用**宿主 Agent 自身模型**完成，公开产物固定提交至本 GitHub 仓库（`https://github.com/HAMBURGER31522/Prometheus_web-`，生产分支 **`Prometheus_web`**）根目录下的 **`content/<slug>/`**，由 **Cloudflare Workers Static Assets** 自动构建上线（完整机器契约与直接写盘 Schema 同步载于根目录 [`AGENTS.md`](../../AGENTS.md)）。

---

## Step 0 · 首次运行预检：绑定 Cloudflare 账号（必查！）

每次执行发布前，先在仓库根目录运行预检命令：

```bash
npm --prefix app run check:cf
```

- 若输出显示 **已就绪**，直接进入 Step 1。
- 若返回退出码 `2`（`cloudflareBound: false` 且当前环境未登录 Wrangler / 无 `CLOUDFLARE_API_TOKEN`），说明这是**主人第一次使用本项目**。请立即向主人说明并引导完成以下任一绑定操作（只需做一次）：
  1. **方式 A（推荐 · Git 自动部署）**：请主人在 Cloudflare Dashboard 进入 **Workers & Pages → Create → Connect to Git**，选择本 GitHub 仓库：
     - 生产分支：`Prometheus_web`
     - 根目录：`app`
     - 构建命令：`npm run build:web`
     - 发布命令：`npx wrangler deploy`
     - 路径触发：`content/**` 与 `app/**`
     拿到分配的生产域名后，运行 `npm --prefix app run check:cf -- --bind https://<生产域名>` 并提交 `site.json`，此后每次 `git push` 自动上线。
  2. **方式 B（CLI 直接部署）**：运行 `npx --prefix app wrangler login` 完成网页授权，或在云端环境注入 `CLOUDFLARE_API_TOKEN`，随后即可直接执行 `npm --prefix app run deploy:web`。

---

## Step 1 · 链接规范化与 `content/` 查重

安装基础工具（Python 3.12、`uv`、Node 22、`ffmpeg`/`ffprobe`）后执行 `uv sync --locked` 与 `npm --prefix app ci`。先按视频来源查重（原生支持 **B 站**含分 P `p=1`/`p=2`、**YouTube**，以及 **抖音** `v.douyin.com` 短链、`douyin.com/video/<id>` 或直接粘贴**整段抖音分享口令文本**，抖音解析免 Cookie 自动提取无水印直链）：

```bash
uv run --locked prometheus check-source "$VIDEO_URL" --content content
```

- 若 `existing_id` 非空，后续导出/更新时沿用该目录 ID，切勿重复新建同源条目。

---

## Step 2 · 爬取视频并驱动深度生成（`--agent-jobs` 无 API Key 模式）

使用仓库外的私有工作目录启动完整流水线（**保持原版深度提示词工作流**：默认生成详实有深度的长文精读总结、分支信息充实的思维导图与纠错双语字幕）：

```bash
uv run --locked prometheus generate "$VIDEO_URL" --data-dir "$DATA_DIR" --agent-jobs "$JOB_ROOT" --asr cloud
```

- **取材与转写**：有平台人工字幕时自动优先采用；否则默认走免配置的必剪云转写（`--asr cloud`）或本地转写。若平台限流无法直取字幕，可传入同版本字幕 `--subtitle-file FILE --subtitle-language en --source-title TITLE --source-duration SECONDS`；若无需抽帧配图可加 `--no-figures`。
- **宿主模型接管（零 API Key）**：读取标准输出打印的 `AGENT_JOBS <目录>`，循环扫描新出现的 `*.request.json` 直至进程退出（可并行处理多个请求）：
  - 读取请求中的 `kind`、`workspace`、`prompt`、`images`、`output`：
    - `kind: "text"`：查看 `images`（若有），严格遵循 `prompt` 中的深度写作/导图详述/双语字幕规则，将结果写入同名 `*.response.json`（格式 `{"text": "..."}`）。
    - `kind: "write"`：在指定的 `workspace` 内生成 `output` 文件（如需画图/算坐标可用请求提供的 `python`），完成后写入 `{"written": true}`；若失败则写 `{"error": "原因"}`。
  - 写入响应时务必**先写 `.tmp` 临时文件再原子重命名为 `*.response.json`（UTF-8）**。流水线会自动完成要点覆盖核查、章节审校、BM25 导图依据校验与返工。

---

## Step 3 · PDC 导出、目标目录 `content/<slug>/` 落盘与校验

> **唯一公开落盘位置**：每篇视频成品必须且只能放在仓库根目录的 **`content/<slug>/`**（`<slug>` 仅用小写英文字母、数字与单连字符，如 `content/ai-efficient-learning/`）。严禁把 `data/`、`tmp/`、音视频缓存或 `*cookies*.txt` 提交进 Git！

1. **方式一（通过本地流水线导出）**：生成成功后记录输出的 `ID <ITEM_ID>`，导出到公开 `content/` 目录（可将导出的目录重命名为语义化英文 `<slug>`）：

   ```bash
   uv run --locked prometheus export-web --data-dir "$DATA_DIR" --out "$PWD/content" --id "$ITEM_ID"
   ```

   **方式二（轻量云端容器直接写盘入库）**：若当前云端容器未安装完整流水线，可直接按根目录 [`AGENTS.md`](../../AGENTS.md) Section 3 Path B 的精确 JSON/Markdown Schema 在 `content/<slug>/` 下写入 `entry.json`、`report.html` / `summary.md`（保持**话唠有深度**的长文逻辑拆解，章节标题带 `## MM:SS` 时间码，将关键板书/PPT/演示画面抽帧存入 `assets/frame-*.jpg` 插入正文做到**晓以生动**，且所有数学与物理公式统一用 `$...$` / `$$...$$` 标准 LaTeX 交由内置 KaTeX 渲染，严禁用 `<code>` 伪代码写公式）、`mindmap.json`（分支含详实 `summary`、`detail`、`time`）与 `segments.json`（中文视频做好领域同音词精校，外语视频带 `text` + `zh` 双语）。
2. 确认 `content/<slug>/` 同时具备三大核心公开产物（遵循 **PDC 平行数据通道协议**，无私密信息，人类与 AI 双通道清晰分离）：
   - **文章总结**：`report.html` 和/或 `summary.md`（章节含时间锚点）
   - **思维导图**：`mindmap.json`（带 `summary`、`detail`、`time` 的详实树；构建时自动派生 `mindmap.md`）
   - **字幕**：`segments.json`（纠错及外语双语译文；构建时自动派生 `subtitles.srt` / `subtitles.txt`）
3. 校验并构建静态站点（自动生成 `/llms.txt`、`/content/index.json` 与分类 PDC 索引）：

   ```bash
   npm --prefix app run check:content
   npm --prefix app run build:web
   ```

---

## Step 4 · 直接推送到 GitHub 触发 Cloudflare 上线与回执

- 将新增条目直接推送到 GitHub 仓库的 `Prometheus_web` 分支（Cloudflare Workers Git 集成会自动执行构建与部署；若使用 Wrangler 凭据也可运行 `npm --prefix app run deploy:web`）：

  ```bash
  git add "content/<slug>"
  git commit -m "content(<slug>): add <视频标题>"
  git push origin Prometheus_web
  ```
- 在线上 `/content/index.json` 核实新条目可读后，向主人汇报：
  1. 视频原标题与原始链接
  2. 线上永久阅读链接（直达**文章总结 / 思维导图 / 字幕**三视图）
  3. 本次产出的要点覆盖率、导图分支概览与 Git SHA。
