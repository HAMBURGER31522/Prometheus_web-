# CLAUDE.md

Read and follow [`AGENTS.md`](AGENTS.md) and [`skills/prometheus-publish/SKILL.md`](skills/prometheus-publish/SKILL.md) for all tasks in this repository:

- **Cloud-AI Publishing (Hark / Muse / Claude Code)**:
  1. Run `npm --prefix app run check:cf` first to verify Cloudflare binding (`site.json`).
  2. Accept **Bilibili**, **YouTube**, and **Douyin (`抖音` links or full Douyin copy-paste share text)**; place every published video's public artifacts inside **`content/<slug>/`** (`entry.json`, `report.html` / `summary.md`, `mindmap.json`, `segments.json`, and pedagogical video keyframes in `assets/frame-*.jpg`). Never commit `data/` or `tmp/` crawl caches.
  3. Preserve full analytical depth on articles (**话唠有深度、绝不精简成干瘪摘要**), embed key video frames & diagrams (`assets/*.jpg` + `<figure class="report-figure">`) to explain concepts vividly (**晓以生动**), typeset all math/physics formulas in standard LaTeX (`$...$` / `$$...$$`, rendered natively via KaTeX—never `<code>` ASCII math), and include rich `summary` + `detail` + `time` on mindmap branches; do not weaken prompts in `backend/` or `vendor/video-report-agent/`.
  4. Validate with `npm --prefix app run check:content && npm --prefix app run build:web`, then push `content/<slug>/` to GitHub branch `Prometheus_web` for automatic Cloudflare deployment.
- **Frontend Design Guardrails**:
  - Colors & font stacks live **only** in `app/src/shared/tokens.css`; curves & durations live **only** in `app/src/shared/motion.css` (`npm --prefix app run lint:design`).
