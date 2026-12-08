# SPEC.md — Prometheus Web 3.0 (Cloud-AI Knowledge Publication & Studio Glass Reader)

> **Status**: Authoritative v3.0 Architecture, Interaction Logic & Award-Tier Frontend Specification.
> **Target Workflow Actors**: Cloud AI Agents (**Muse**, **Hark**, Claude Code Web) + Human Deep Reader.

---

## 1. Product Vision & Scope Invariants

Prometheus Web is an **open, zero-auth personal video deep-reading publication & study studio** hosted on **Cloudflare Workers Static Assets** via **Git + PDC (Parallel Data Channel)**:

1. **Cloud-AI Native Creation (Zero User LLM API Keys)**:
   - Cloud AI agents crawl Bilibili/YouTube links (`prometheus ingest`), synthesize **文章总结** (`report`), **思维导图** (`mindmap`), and **字幕** (`subtitles`) using their own host models (`prometheus generate --agent-jobs`), and publish to Git/Cloudflare.
   - **Strict Workflow Preservation**: All deep-writing prompts, multi-chapter VRA schemas, and BM25-verified rich mindmap node prompts in `backend/src/prometheus/` and `vendor/video-report-agent/` remain **100% untouched** so outputs stay verbose, analytical ("话唠有深度"), and branch-rich.
2. **First-Time Cloudflare Binding (`npm --prefix app run check:cf`)**:
   - Detects unbound first runs and guides the Cloud AI to bind Cloudflare once (`site.json`).
3. **PDC 3-Layer Dual Channel**:
   - **Human Channel**: Archival Editorial + Studio Glass SPA (`/#/library`, `/#/items/<id>/{report,mindmap,subtitles}`).
   - **AI Channel**: Layer 1 `/llms.txt` → Layer 2 `/content/index.json` & `/content/categories/<slug>.md` → Layer 3 raw Markdown/JSON/TXT/SRT artifacts.

---

## 2. v3.0 Core Interaction & Logic State Machines

### 2.1 Timestamp & View-Switch State Machine (Fixing Spurious `?t=8` Highlighting)
- **Passive Reading vs. Explicit Timestamp Jump**:
  - In `Report`, `trackChapter()` does **not** emit `reading-chapter` on initial load while `scrollTop <= 24` and `at === undefined`. Only after real user scroll (`scrollTop > 24`) or an explicit `?t=` jump does `position` record the active chapter timestamp.
  - Switching between **文章总结** and **思维导图** via the top view bar preserves `moment` (`?t=<sec>`) once a chapter/node is active, maintaining cross-view chapter continuity.
  - Clicking **字幕** in the top view bar **never** appends `?t=` (`href="/#/items/<id>/subtitles"`), so opening Subtitles from the header always starts cleanly at `00:00:00` with **zero pre-highlighted rows**.
  - **Targeted Subtitle Locator Mode** (`aria-current="true"`, auto-scroll + inline `当前段/邻近段 · 复制摘录 · 回到精读 · ×`) activates **exclusively** when `at !== undefined` from an explicit jump (**对照字幕 MM:SS** in Report, **对照字幕** in Mindmap, `⌘K` Spotlight, Vocabulary Notebook context jump, or shared `/subtitles?t=<sec>` link). Clicking `×` clears `?t=` in place.

### 2.2 Per-Row Intent-Revealed Subtitle Copy Engine
- Every virtualized `.subtitle-row` renders a **constant-height, zero-reflow bottom-right copy control** revealed on `:hover`, `:focus-within`, or touch tap:
  - **Monolingual Segment** (`!segment.zh?.trim()`): Renders a single compact button **`复制`** (`aria-label="复制本段字幕"`), copying `segment.text` in one click.
  - **Bilingual Segment** (`Boolean(segment.text.trim() && segment.zh?.trim())`): Renders a compact 3-way segmented control **`中英对照` | `中文` | `英文`**:
    - `中英对照` → `${segment.text}\n${segment.zh}`
    - `中文` → `${segment.zh}`
    - `英文` → `${segment.text}`
  - Clicking any option copies immediately via `navigator.clipboard.writeText` and displays inline `✓ 已复制` confirmation for `1400ms` without shifting virtual row height.

### 2.3 Resizable Companion Split-Pane ("伴读" Free Drag Resizer)
- On desktop/tablet landscape (`≥ 960px`), opening **伴读** (`同步字幕` or `同步导图`) renders `.web-primary-pane` + `<div role="separator" className="web-split-resizer">` + `.web-companion-pane`.
- **Drag Mechanics**:
  - `pointerdown` calls `setPointerCapture(pointerId)` and sets `data-resizing="true"` on `.web-reader-body` (applying `pointer-events: none` to `iframe.report-frame` so fast pointer movement over the iframe never drops events).
  - `pointermove` updates `--split-ratio` clamped to `[0.32, 0.72]` and displays a live Studio Glass ratio badge (`58% · 42%`).
  - **Accessibility & Persistence**: `ArrowLeft` / `ArrowRight` adjust by `±3%`, `Home` / `End` jump to `36%` / `68%`, double-click resets to `58%`, and `localStorage` (`prometheus.companion.ratio`) persists the width across sessions.

### 2.4 Built-In 27-Shard Static Dictionary Architecture
- **Why Sharded Static Dictionaries**: Raw dictionaries (`ecdict.db` 50 MB, `Oxford 10` 39 MB) are too large for monolithic browser downloads or Cloudflare's 25 MiB per-file cap, yet users expect instant built-in lookup without uploading files manually.
- **Build Pipeline (`scripts/build_sharded_dictionary.py`)**:
  - Compiles **55,000+ curated headwords** (all core Oxford/Collins/CET/TOEFL/IELTS/GRE/academic vocabulary + 100% of English words appearing in `content/` + irregular inflection mappings from `ecdict.db`) into **27 alphabetical shards per dictionary** (`a.json` … `z.json` + `_misc.json`) under `app/public/dictionaries/builtin-en-zh/` and `app/public/dictionaries/builtin-en-en/`.
  - Each shard is only `~40–70 KB` compressed (`~56` static files total, `< 0.3%` of Cloudflare's 20,000 file limit).
  - Also supports `--mdx <path>` so the owner can optionally shard any `F:\mdx` dictionary (`Oxford 10`, `Longman 6`) locally into the exact same static shard format.
- **Runtime Engine (`app/src/web/dictionaryPacks.ts`)**:
  - Supports **both** v1 monolithic `url: "/dictionaries/<id>.json"` (preserving 100% compatibility with test mocks and single-file packs) **and** sharded `shardBase: "/dictionaries/<id>"` (`/<letter>.json`).
  - Zero dictionary shards are fetched on initial page load. Looking up `"optimizing"` generates candidates `["optimizing", "optimize", "optimiz"]`, fetches `/dictionaries/builtin-en-zh/o.json` once (`<15ms`), caches the shard in memory, and resolves the lemma, IPA phonetic, POS badges, and structured senses immediately.
  - Retains IndexedDB local `.json` pack import/removal in the `管理词典` drawer for custom private packs.

### 2.5 Report Toolbar: Custom Zoom Input, Paper Theme & Cross-Iframe TOC Dismissal
- **Click-to-Edit Custom Zoom (`ZoomControls` in `app/src/shared/ReaderTools.tsx`)**:
  - Alongside `A−` and `A+` (`Ctrl+-` / `Ctrl+=` / `Ctrl+0`), single-clicking the `100%` badge opens an inline auto-selected numeric percentage input (`50%–200%` via `parseCustomZoom`), committing on `Enter` or `blur`, cancelling on `Escape`, stepping `±5%` on `ArrowUp`/`ArrowDown`, and resetting to `100%` on rapid double-click.
- **Cross-Iframe `目录` Outside-Click Dismissal (`ReportReader.tsx` + `theme.ts`)**:
  - Clicking anywhere outside `.toc`—including anywhere inside `<iframe class="report-frame">` or its dark margins (`post({ type: "frame-pointerdown" })` + `window` `blur`)—immediately collapses the `目录` popover without swallowing the user's click inside the article.
- **Clean Reader Chrome**:
  - Pipeline-internal `coverage.json` (`要点`) is validated at build time (`build-content.mjs`) and omitted from the end-reader toolbar; **纸张主题** (`素白 / 暖宣 / 夜读`) is retained for long-form reading comfort.

---

## 3. Content Corpus (Long-Form Multi-Category Showcase)
`content/` ships with **6 complete public notes** spanning 6 categories and `01:28` to `1:44:22` durations:
1. `ai-efficient-learning` (`18:58`, `学习方法`, **Bilingual EN+ZH** subtitles + illustrated deep report + mindmap)
2. `fiscal-rebalancing` (`31:15`, `宏观经济`, 9-chapter *削藩与分配：中国财政再平衡的逻辑与路径* deep report + mindmap + subtitles)
3. `kabbalah-tree-of-life` (`1:44:22`, `神秘学`, 11-chapter *卡巴拉生命树如何通向仪式实践* 104-minute course + 453 Chinese segments + mindmap)
4. `llm-next-token` (`13:17`, `人工智能`, *大语言模型怎样学会接续文本* report + mindmap + technical bilingual-term segments)
5. `russell-preventive-war` (`08:18`, `战争伦理`, *罗素：当末日风险降临，是否可以用今天的战争交换明天的生存* report + mindmap + Chinese segments)
6. `three-pockets` (`01:28`, `经济学`, *三个口袋里的钱如何流动* bilingual starter note)

---

## 4. Verification & Acceptance Gates
1. `npm --prefix app run lint:design` — 0 token/curve/duration leaks.
2. `npm --prefix app run check:content` & `npm --prefix app run build:web` — all 6 entries & sharded dictionaries validated under Cloudflare limits.
3. `npm --prefix app run test` (Vitest unit tests for sharded lookup, copy modes, coverage, CF check) & `.\.venv\Scripts\pytest.exe` + `ruff`.
4. `npm --prefix app run e2e:web` — full Playwright verification across all 9 viewports + new E2E assertions for:
   - Top-bar switch to `字幕` does NOT highlight `00:00:08`
   - Per-row smart copy (`1-click` monolingual vs `3-way` bilingual)
   - Companion split-pane drag resizing
   - Studio Lighting / Light-Dark switching & built-in sharded dictionary lookup
5. `::LOOP{self_review}` screenshot inspection across Light & Studio Glass Dark until all 8 `::CHECK` dimensions reach `[Ω]`.
