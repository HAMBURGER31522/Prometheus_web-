# AGENTS.md — Instructions for Hark, Muse & Personal Cloud AI Agents

Welcome! This repository (**Prometheus Web**) is an open, zero-auth personal video deep-reading knowledge base mounted on **Cloudflare Workers Static Assets** via **GitHub (`Prometheus_web` branch) + PDC (Parallel Data Channel)**.

Whenever your owner sends you a **Bilibili**, **YouTube**, or **Douyin (`抖音` link or full copy-pasted Douyin share text with口令)**, follow this exact workflow to crawl the video, extract key visual slides/frames (`assets/*.jpg`), produce the **Illustrated Article Summary (图文并茂文章总结)**, **Mind Map (思维导图)**, and **Subtitles (字幕)** using **your own host model (ZERO external LLM API keys required)**, and push directly to GitHub so Cloudflare deploys it automatically.

Full step-by-step protocol is also available in [`skills/prometheus-publish/SKILL.md`](skills/prometheus-publish/SKILL.md).

---

## 1. First-Run Check: Bind Cloudflare Once (`check:cf`)

Before publishing for the first time, run:

```bash
npm --prefix app run check:cf
```

- If it prints `已就绪` (exit code `0`), proceed directly to Section 2.
- If it exits with code `2` (`"cloudflareBound": false` in [`site.json`](site.json) and no Wrangler auth), **stop and guide your owner to bind Cloudflare once**:
  1. **Recommended — GitHub Auto-Deploy**: In Cloudflare Dashboard → **Workers & Pages → Create → Connect to Git**, select this GitHub repository (`HAMBURGER31522/Prometheus_web-`):
     - **Production branch**: `Prometheus_web`
     - **Root directory**: `app`
     - **Build command**: `npm run build:web`
     - **Deploy command**: `npx wrangler deploy`
     - **Watch paths**: `content/**`, `app/**`
     - **Environment variable**: `NODE_VERSION=22.23.3`
  2. Once Cloudflare assigns the `https://*.workers.dev` (or custom) URL, record it once:
     ```bash
     npm --prefix app run check:cf -- --bind https://<your-production-domain>
     git add site.json && git commit -m "chore: bind Cloudflare production URL" && git push origin Prometheus_web
     ```
  3. **Alternative — Direct Wrangler CLI Deploy**: Run `npx --prefix app wrangler login` or set `CLOUDFLARE_API_TOKEN`, then deploy via `npm --prefix app run deploy:web`.

---

## 2. Exact File Placement Contract ("要把文章放在哪里")

> **Golden Rule**: All published video notes live **exclusively** inside **`content/<slug>/`** at the repository root and are pushed to branch **`Prometheus_web`** on GitHub.
> **NEVER** commit raw video/audio caches (`data/`, `tmp/`, `*.mp4`, `*.m4a`, `*cookies*.txt`, `*.db`) to Git!

### Directory Structure of Every Entry (`content/<slug>/`)

`<slug>` MUST be lowercase ASCII letters, digits, and single hyphens (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, e.g. `content/ai-efficient-learning/`):

```text
content/<slug>/
├── entry.json          # [REQUIRED] Metadata JSON (UTF-8)
├── report.html         # [RECOMMENDED] Illustrated deep-reading HTML report (or auto-rendered from summary.md)
├── summary.md          # [REQUIRED if no report.html; RECOMMENDED alongside report.html] Deep Markdown article
├── mindmap.json        # [REQUIRED for Mind Map view] Rich multi-level mindmap tree (auto-derives mindmap.md)
├── segments.json       # [REQUIRED for Subtitles view] Timed subtitle array (auto-derives .srt and .txt)
├── coverage.json       # [OPTIONAL] Pipeline keypoint coverage ledger
└── assets/             # [OPTIONAL] Chapter keyframes (.jpg/.png/.webp) or diagrams (.svg)
```

During `npm --prefix app run build:web` (which runs [`app/scripts/build-content.mjs`](app/scripts/build-content.mjs)):
- `mindmap.md` is **automatically derived** from `mindmap.json` if not handwritten.
- `subtitles.srt` and `subtitles.txt` are **automatically derived** from `segments.json` if not handwritten.
- `/llms.txt`, `/content/index.json`, and `/content/categories/<cat>.md` (the 3-layer **PDC** machine channel) are **automatically generated** into `app/dist-web/`—do NOT hand-edit `dist-web/`.

---

## 3. Two Supported Generation Paths (Zero LLM API Keys)

### Path A — Full Automated Repo Pipeline (`--agent-jobs`, Recommended When Python 3.12 + `uv` + `ffmpeg` Are Available)

1. **Deduplicate against existing `content/`** (supports Bilibili multi-part `?p=1`/`?p=2`, YouTube, and Douyin `v.douyin.com` short links or full Douyin share text; remember to quote `$VIDEO_URL` when passing raw Douyin share text):
   ```bash
   uv sync --locked
   npm --prefix app ci
   uv run --locked prometheus check-source "$VIDEO_URL" --content content
   ```
2. **Run crawl + ASR + keyframe extraction + host-model generation** (keep temporary work in `/tmp`, outside the repo; Douyin links automatically resolve & download watermark-free MP4 via built-in `prometheus.ingest.douyin` without needing cookies):
   ```bash
   uv run --locked prometheus generate "$VIDEO_URL" --data-dir /tmp/prom-data --agent-jobs /tmp/prom-jobs --asr cloud
   ```
   - Watch `/tmp/prom-jobs` for `*.request.json` files until the process exits:
     - `kind: "text"` → Read `prompt` (and `images` if present), generate the response using **your own model**, write to `.tmp` then atomically rename to `<same-stem>.response.json` as `{"text": "..."}`.
     - `kind: "write"` → Write the requested `output` file inside `workspace`, then write `{"written": true}` to `<same-stem>.response.json`.
3. **Export clean public PDC artifacts into `content/`**:
   ```bash
   uv run --locked prometheus export-web --data-dir /tmp/prom-data --out "$PWD/content" --id "$ITEM_ID"
   ```
   *(You may rename `content/$ITEM_ID` to a readable semantic English slug `content/<slug>` before committing.)*

### Path B — Direct Cloud-Agent Authoring into `content/<slug>/` (For Lightweight Cloud Containers)

If your cloud container already fetched the video metadata & transcript via `yt-dlp` / platform subtitle APIs, you may write the 4 core files directly into `content/<slug>/` matching these exact schemas:

1. **`content/<slug>/entry.json`**:
   ```json
   {
     "title": "视频中文精炼标题",
     "date": "2026-12-06",
     "category": "人工智能",
     "tags": ["大语言模型", "推理架构"],
     "description": "一到两句核心论点与方法论梗概。",
     "source": "https://www.bilibili.com/video/BV1xxxxxx/?p=1",
     "uploader": "原作者名称",
     "duration_s": 1138
   }
   ```
2. **`content/<slug>/summary.md`** (and/or `report.html`) + **`content/<slug>/assets/frame-*.jpg`**:
   - **Writing Style Law (CRITICAL)**: Write an exhaustive, deeply analytical, conversational-yet-rigorous long-form essay (**有深度、把逻辑链条与案例细节掰开揉碎讲透的话唠式深度长文，严禁写成空洞简短的流水账摘要**). Preserve concrete numbers, formulas, mechanisms, counter-arguments, and examples.
   - **Vivid Visuals Law ("晓以生动", CRITICAL)**: Whenever the video shows slides, handwritten derivations, textbook pages, charts, block diagrams, or key visual demonstrations, extract crisp keyframes (`ffmpeg` / pipeline scene frames) into `content/<slug>/assets/frame-01.jpg`..`frame-NN.jpg` and embed them right where the concept is explained (`<figure class="report-figure" data-frame-t="151"><img src="assets/frame-02.jpg" alt="..."><figcaption>图注说明 · 02:31</figcaption></figure>` in `report.html`, and `![图注说明 · 02:31](assets/frame-02.jpg)` in `summary.md`, optionally paired with inline `<svg>` schematic diagrams—see `content/kabbalah-tree-of-life/report.html` and `content/harmonic-sequence-components/report.html`). All embedded figures automatically gain zoomable Lightbox & dark-paper adaptation.
   - **LaTeX Math Law (CRITICAL)**: `build:web` and Mindmap natively render LaTeX via **KaTeX** in `report.html`, `summary.md`, and `mindmap.json` (`summary` / `detail`). Always write mathematical/physical equations, fractions, vectors, Greek symbols, and subscripts/superscripts in standard LaTeX (`$...$` inline, `$$...$$` display block, e.g. `$\vec{u}_s = \frac{3}{2} u_s e^{j\omega t}$`)—**NEVER** put formulas inside `<code>` / `<pre><code>` or plain-text `U_{m(k)}` ASCII notation (escape literal currency dollars as `\$100`).
   - Prefix chapter headings with `MM:SS` or `HH:MM:SS` so reader/subtitle/mindmap time-sync works automatically:
     ```markdown
     # 视频主标题

     ## 00:00 为什么传统多对多教学存在双层损耗
     ...详实正文、表格、推导与例子...

     ## 03:46 理想一对一 AI 导师系统的架构设计
     ...
     ```
3. **`content/<slug>/mindmap.json`**:
   - **Depth Law (CRITICAL)**: Branches must carry rich `summary` (1-sentence takeaway) and `detail` (2–4 sentences of concrete explanation + evidence), plus `time` in seconds—never bare 2-word labels!
   ```json
   {
     "title": "视频主标题",
     "root": {
       "label": "核心命题标题",
       "type": "root",
       "children": [
         {
           "label": "第一大主题分支",
           "type": "theme",
           "summary": "一句话概括该分支的核心结论。",
           "time": 0,
           "children": [
             {
               "label": "具体子论点或机制",
               "type": "topic",
               "summary": "子论点核心判断。",
               "time": 115,
               "children": [
                 {
                   "label": "关键证据 / 推导细节",
                   "type": "leaf",
                   "summary": "具体论据摘要。",
                   "detail": "详细展开讲者的推理链条、实验数字、对比案例或边界条件，让读者仅看导图侧栏也能读懂完整逻辑。",
                   "time": 142,
                   "children": []
                 }
               ]
             }
           ]
         }
       ]
     }
   }
   ```
4. **`content/<slug>/segments.json`**:
   - Clean, punctuated subtitle segments sorted by `start` seconds. For English/foreign videos, include `text` (English) AND `zh` (fluent Chinese translation) so the Web UI automatically enables bilingual toggle, instant 27-shard word lookup, and 3-way smart copy (`中英对照 | 中文 | 英文`). For Chinese videos, put Chinese in `text` and omit `zh`.
   ```json
   [
     { "start": 0.0, "end": 5.4, "text": "How could we use AI to learn better?", "zh": "我们要如何用 AI 更好地学习？" }
   ]
   ```

---

## 4. Mandatory Validation & GitHub Push

Always run content validation and static build before pushing:

```bash
npm --prefix app run check:content
npm --prefix app run build:web
```

Then commit **only** `content/<slug>/` (and `site.json` if newly bound) and push to GitHub:

```bash
git add "content/<slug>"
git commit -m "content(<slug>): add <视频标题>"
git push origin Prometheus_web
```

Once pushed to GitHub (`Prometheus_web` branch), Cloudflare Workers Static Assets builds and deploys the updated knowledge base automatically. Report back to your owner with:
1. Video title & original URL
2. Live reading URLs (`/#/items/<slug>/report`, `/#/items/<slug>/mindmap`, `/#/items/<slug>/subtitles`)
3. Chapter/mindmap overview & Git commit SHA.
