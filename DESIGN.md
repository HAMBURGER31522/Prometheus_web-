# DESIGN.md — Prometheus Web 3.0 Award-Tier Design & Motion Specification

> **Design Synthesis**: Archival Editorial Precision (`zacharyzhang.com`) × Unified Sunset Studio Glass (`threeui.com/studio-glass`) × Apple / Emil Kowalski Interface Continuity (`cubic-bezier(0.32, 0.72, 0, 1)`).
> **Enforcement**: Verified automatically by `npm --prefix app run lint:design` (all colors/fonts strictly in `app/src/shared/tokens.css`; all easings/durations strictly in `app/src/shared/motion.css`) and real-browser Playwright visual inspection across 9 viewports.

---

## Module 1: Layout, Architectural Hierarchy & Uniform Borderless Shelf
1. **Uniform Architectural Index Rows (Zero Boxed Cards)**:
   - Every note in the Library index renders in the **exact same full-bleed architectural hairline row** (`ol.web-notes > li > article.web-note`, `border-top: 1px solid var(--rule-editorial)`), modeled directly after `zacharyzhang.com/blog`—no special boxed `FEATURED` lead wrapper around the first note.
   - Subtitle list uses clean typographic timecode + prose rows separated by subtle whitespace and hover luminosity—never wrapping rows in heavy bordered boxes.
2. **Streamlined Reader Toolbar**:
   - Eliminates pipeline-internal `要点` (`coverage.json`) menus that confuse end readers; retains only purposeful reading controls (`目录` with full outside-click / iframe-click dismissal, **纸张主题** `素白 / 暖宣 / 夜读`, **click-to-edit custom percentage zoom** `A− 100% A+`, `伴读`, `MD`, `来源 ↗`, `复制链接`).
3. **12-Column / `8px` Baseline Grid + `G` Key Inspector**:
   - Container width: `max-width: 1120px` centered with generous breathing gutters.
   - Every padding, gap, and margin aligns to `4px` / `8px` rhythm.
   - Pressing `G` (outside text inputs) toggles the live **12-column + `8px` baseline architectural debug grid** (`.grid-guides`).
4. **Concentric Corner Radii**:
   - Outer glass bar / modal: `20px` (`--radius-xl`); inner panel: `16px` (`--radius-lg`); popover: `12px` (`--radius`); button / control pill: `8px` (`--radius-sm`); micro badge: `6px` (`--radius-xs`).

---

## Module 2: Unified Sunset Warm-Amber × Mineral-Obsidian Palette (`90 : 10` Ratio)
1. **Single Cohesive Studio Palette (Zero Redundant Theme/Lighting Bloat)**:
   - Standardized exclusively on the **Sunset (`暮珀`)** Studio Glass palette—eliminating jarring beige/black splits in Mindmap and eliminating runtime theme-switching overhead:
     - **90% Mineral-Obsidian Neutral Architecture**: `--window: #0D1012` · `--desk: #080A0C` · `--surface: rgba(20, 23, 27, 0.78)` · `--raised: rgba(24, 27, 32, 0.95)`
     - **High-Contrast Editorial Inks**: `--ink: #F3EEE4` (`15.8:1` AAA) · `--ink-2: #BAB5AC` (`8.9:1` AAA) · `--muted: #7F7B74` (`4.65:1` AA)
     - **10% Sunset Warm-Amber Signature Accent**: `--accent: #EEA86C` · `--accent-bright: #F8C898` · `--accent-ink: #1B0F06`
2. **Reader Paper Comfort Modes (`素白 / 暖宣 / 夜读`)**:
   - Preserved inside the Report reader (`:root` default `素白` `#FAF7F0`, `:root[data-paper="sepia"]` `暖宣` `#F2EBDC`, `:root[data-paper="night"]` `夜读` `#13161A`) for comfortable multi-hour long-form reading.
3. **Seamless Mindmap Canvas**:
   - `.mindmap .react-flow` uses `background: transparent` over `--window`, allowing the Sunset ambient studio beams and feather-smooth cursor glow to flow seamlessly behind nodes and the docked inspector panel with zero vertical seam and crisp node contrast.

---

## Module 3: Typography (`Instrument Serif` + `Geist` Variable + `Geist Mono` + `Noto Serif SC`)
1. **Self-Hosted Zero-External-Request Font Stack**:
   - `--font-serif`: `"Instrument Serif", "Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif` — editorial display titles.
   - `--font-ui`: `"Geist Variable", "Geist", -apple-system, "PingFang SC", "Microsoft YaHei UI", sans-serif` — crisp geometric UI & reading prose.
   - `--font-mono`: `"Geist Mono Variable", "Geist Mono", ui-monospace, "SFMono-Regular", monospace` with mandatory `font-variant-numeric: tabular-nums` on every timecode, duration, zoom percentage, ratio badge, and count.

---

## Module 4: 120fps Pure-GPU Motion & Continuity Physics (`motion.css`)
1. **Master Curves & Desktop Timing (`< 300ms` Law)**:
   - `--ease-continuity`: `cubic-bezier(0.32, 0.72, 0, 1)` · `--ease-spatial`: `cubic-bezier(0.22, 1, 0.36, 1)` · `--ease-effects`: `cubic-bezier(0.25, 1, 0.5, 1)`.
   - `--dur-micro`: `120ms` · `--dur-hover`: `160ms` · `--dur-effects`: `200ms` · `--dur-spatial`: `240ms` · `--dur-pill`: `260ms`.
2. **Hybrid 120fps Studio Cursor Engine (`CursorField.tsx`)**:
   - **Edge-Diffused Asymmetric Sunset Plume**: Pre-blurred (`filter: blur(74px)` / `88px`) multi-lobe elliptical GPU textures (`.cursor-plume-main` `1320px`, `.cursor-plume-drift` `1560px`) with zero `border-radius: 50%` clipping—eliminating circular contours and Mach-band rings while dispersing organically into the expanded warm Sunset studio atmosphere.
   - **Zachary Zhang Dense Pixel-Grid Trail**: Tight `6px` grid (`CELL = 6`) with continuous path interpolation, subtle lateral stardust scatter on brisk sweeps, `1120ms` 5-stage geometric decay (`square → small square → diamond → + cross → micro-dot`), and dirty-rect partial `<canvas>` clearing (`< 0.08ms/frame`, auto-sleeping when idle).
3. **Liquid Stretching Selection Pill (`useLiquidPill.ts`)**:
   - View switcher (`文章总结 | 思维导图 | 字幕`) and dictionary tabs drive a Web Animations API GPU pill (`scaleY(0.84)` mid-flight dip) with directional pane entrance.
4. **Sequential Instant Lookup (`WordLookup.tsx`)**:
   - First word hover uses a `200ms` intent delay; moving across nearby words while open switches **instantly (`0ms` delay)** with safe-triangle corridor protection.
5. **Reduced Motion**:
   - `@media (prefers-reduced-motion: reduce)` disables all spatial translation, scaling, and cursor glow layers while preserving clean opacity state feedback.
