import { copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import katex from "katex";
import MarkdownIt from "markdown-it";
import { readSiteConfig } from "./check-cf.mjs";
import {
  collectTreeNodes, formatShortClock, parseSrt, readJson, toSrt, toTxt, treeToMarkdown, validateSegments, validateTree,
} from "./content-formats.mjs";

const app = import.meta.url.startsWith("file://") ? resolve(dirname(fileURLToPath(import.meta.url)), "..") : process.cwd();
const content = resolve(app, "../content");
const dist = join(app, "dist-web");
const names = ["summary.md", "report.html", "mindmap.md", "mindmap.json",
  "segments.json", "segments.raw.json", "subtitles.srt", "subtitles.txt", "coverage.json"];
const images = /\.(avif|gif|jpe?g|png|svg|webp)$/i;
const maxBytes = 25 * 1024 * 1024;
const KATEX_CSS_HREF = "/katex/katex.min.css";
const markdown = new MarkdownIt({ html: false, linkify: true });

function renderTeX(tex, displayMode) {
  return katex.renderToString(tex.trim(), {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
  });
}

function registerMarkdownMath(md) {
  md.block.ruler.before("fence", "math_block", (state, startLine, endLine, silent) => {
    const startPos = state.bMarks[startLine] + state.tShift[startLine];
    const maxPos = state.eMarks[startLine];
    const line = state.src.slice(startPos, maxPos);
    const open = line.startsWith("$$") ? "$$" : line.startsWith("\\[") ? "\\[" : null;
    if (!open) return false;
    const close = open === "$$" ? "$$" : "\\]";
    const afterOpen = line.slice(open.length);

    // Single-line display equation: $$ ... $$ or \[ ... \]
    const closeIdx = afterOpen.indexOf(close);
    if (closeIdx !== -1 && afterOpen.slice(closeIdx + close.length).trim() === "") {
      if (silent) return true;
      const token = state.push("math_block", "div", 0);
      token.content = afterOpen.slice(0, closeIdx);
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
      return true;
    }

    // Multi-line display equation
    let nextLine = startLine + 1;
    const chunks = afterOpen.trim() ? [afterOpen] : [];
    while (nextLine < endLine) {
      const lStart = state.bMarks[nextLine] + state.tShift[nextLine];
      const lEnd = state.eMarks[nextLine];
      const text = state.src.slice(lStart, lEnd);
      const endIdx = text.indexOf(close);
      if (endIdx !== -1 && text.slice(endIdx + close.length).trim() === "") {
        if (silent) return true;
        if (endIdx > 0) chunks.push(text.slice(0, endIdx));
        const token = state.push("math_block", "div", 0);
        token.content = chunks.join("\n");
        token.map = [startLine, nextLine + 1];
        state.line = nextLine + 1;
        return true;
      }
      chunks.push(state.src.slice(state.bMarks[nextLine], lEnd));
      nextLine += 1;
    }
    return false;
  }, { alt: ["paragraph", "reference", "blockquote", "list"] });

  md.inline.ruler.before("escape", "math_inline", (state, silent) => {
    const src = state.src;
    const pos = state.pos;
    if (src.startsWith("\\(", pos)) {
      const end = src.indexOf("\\)", pos + 2);
      if (end === -1) return false;
      const content = src.slice(pos + 2, end).trim();
      if (!content) return false;
      if (!silent) {
        const token = state.push("math_inline", "span", 0);
        token.content = content;
        token.markup = "\\(";
      }
      state.pos = end + 2;
      return true;
    }
    if (src[pos] !== "$") return false;
    if (pos > 0 && src[pos - 1] === "\\") return false;

    // Inline $$...$$ inside table cell or paragraph
    if (src[pos + 1] === "$") {
      const end = src.indexOf("$$", pos + 2);
      if (end === -1 || end === pos + 2) return false;
      if (!silent) {
        const token = state.push("math_inline", "span", 0);
        token.content = src.slice(pos + 2, end);
        token.markup = "$$";
      }
      state.pos = end + 2;
      return true;
    }

    const firstChar = src[pos + 1];
    if (!firstChar || /\s/.test(firstChar)) return false;

    let scan = pos + 1;
    while (scan < state.posMax) {
      if (src[scan] === "\\") {
        scan += 2;
        continue;
      }
      if (src[scan] === "`" || src[scan] === "\n") return false;
      if (src[scan] === "$") {
        const prevChar = src[scan - 1];
        const nextChar = src[scan + 1] ?? "";
        if (!/\s/.test(prevChar) && !/[0-9$]/.test(nextChar)) {
          if (!silent) {
            const token = state.push("math_inline", "span", 0);
            token.content = src.slice(pos + 1, scan);
            token.markup = "$";
          }
          state.pos = scan + 1;
          return true;
        }
        return false;
      }
      scan += 1;
    }
    return false;
  });

  md.renderer.rules.math_block = (tokens, idx, _opts, env) => {
    if (env) env.hasMath = true;
    return `<div class="math-block">${renderTeX(tokens[idx].content, true)}</div>\n`;
  };
  md.renderer.rules.math_inline = (tokens, idx, _opts, env) => {
    if (env) env.hasMath = true;
    const isDisplay = tokens[idx].markup === "$$";
    return isDisplay
      ? `<span class="math-block">${renderTeX(tokens[idx].content, true)}</span>`
      : renderTeX(tokens[idx].content, false);
  };
}

registerMarkdownMath(markdown);

const HTML_MATH_SKIP = "script, style, pre, code, textarea, svg, math, .katex, [data-no-math]";
const HTML_MATH_RE = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\|\$)\$(?!\$|\s)((?:\\.|[^$\\\n])+?)(?<!\s|\\)\$(?!\d|\$)/g;

function renderHtmlMath(dom) {
  const { document, NodeFilter } = dom.window;
  if (!document.body) return false;
  let mutated = Boolean(document.querySelector(".katex"));

  for (const block of document.querySelectorAll(".math-block, .math-display")) {
    if (block.querySelector(".katex")) continue;
    const raw = (block.getAttribute("data-tex") ?? block.textContent ?? "").trim()
      .replace(/^\$\$|\$\$$/g, "")
      .replace(/^\\\[|\\\]$/g, "");
    if (!raw) continue;
    block.innerHTML = renderTeX(raw, true);
    mutated = true;
  }
  for (const inline of document.querySelectorAll(".math-inline")) {
    if (inline.querySelector(".katex")) continue;
    const raw = (inline.getAttribute("data-tex") ?? inline.textContent ?? "").trim()
      .replace(/^\$|\$$/g, "")
      .replace(/^\\\(|\\\)$/g, "");
    if (!raw) continue;
    inline.innerHTML = renderTeX(raw, false);
    mutated = true;
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue;
    if (!text || (!text.includes("$") && !text.includes("\\(") && !text.includes("\\["))) continue;
    if (node.parentElement?.closest(HTML_MATH_SKIP)) continue;
    textNodes.push(node);
  }

  for (const node of textNodes) {
    const src = node.nodeValue;
    HTML_MATH_RE.lastIndex = 0;
    let last = 0;
    let match;
    let parts = null;
    while ((match = HTML_MATH_RE.exec(src)) !== null) {
      parts ??= [];
      if (match.index > last) {
        parts.push({ kind: "text", value: src.slice(last, match.index).replaceAll("\\$", "$") });
      }
      const displayTex = match[1] ?? match[2];
      const inlineTex = match[3] ?? match[4];
      if (displayTex !== undefined) {
        parts.push({ kind: "html", value: `<span class="math-block">${renderTeX(displayTex, true)}</span>` });
      } else if (inlineTex !== undefined) {
        parts.push({ kind: "html", value: renderTeX(inlineTex, false) });
      }
      last = match.index + match[0].length;
    }
    if (!parts) {
      if (src.includes("\\$")) node.nodeValue = src.replaceAll("\\$", "$");
      continue;
    }
    if (last < src.length) {
      parts.push({ kind: "text", value: src.slice(last).replaceAll("\\$", "$") });
    }
    const frag = document.createDocumentFragment();
    const tpl = document.createElement("template");
    for (const part of parts) {
      if (part.kind === "text") {
        frag.appendChild(document.createTextNode(part.value));
      } else {
        tpl.innerHTML = part.value;
        frag.appendChild(tpl.content.cloneNode(true));
      }
    }
    node.parentNode.replaceChild(frag, node);
    mutated = true;
  }

  if (mutated && document.head && !document.head.querySelector(`link[href="${KATEX_CSS_HREF}"]`)) {
    const link = document.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", KATEX_CSS_HREF);
    document.head.appendChild(link);
  }
  return mutated;
}

async function syncKatexAssets(out, checkOnly = false) {
  const katexDist = join(app, "node_modules/katex/dist");
  const fontsDir = join(katexDist, "fonts");
  const fontEntries = await readdir(fontsDir, { withFileTypes: true });
  const woff2Files = fontEntries.filter((e) => e.isFile() && e.name.endsWith(".woff2")).map((e) => e.name).sort();
  if (!checkOnly) {
    const destKatex = join(out, "katex");
    const destFonts = join(destKatex, "fonts");
    await mkdir(destFonts, { recursive: true });
    const rawCss = await readFile(join(katexDist, "katex.min.css"), "utf8");
    const woff2OnlyCss = rawCss.replace(
      /,url\(fonts\/[^)]+\.woff\)\s*format\("woff"\),url\(fonts\/[^)]+\.ttf\)\s*format\("truetype"\)/g,
      "",
    );
    await writeFile(join(destKatex, "katex.min.css"), woff2OnlyCss);
    await Promise.all(woff2Files.map((file) => copyFile(join(fontsDir, file), join(destFonts, file))));
  }
  return 1 + woff2Files.length;
}

function fail(file, field, message) {
  throw new Error(`${file.split(sep).join("/")} [${field}] ${message}`);
}

function localRef(value, file, files, image) {
  if (value.startsWith("#")) return;
  if (/^https?:\/\//i.test(value) || (!image && value.startsWith("mailto:")) || (image && /^data:image\//i.test(value))) return;
  let path;
  try {
    path = decodeURIComponent(value.split(/[?#]/, 1)[0]).replace(/^\.\//, "");
  } catch {
    fail(file, "引用", `无效的路径编码 ${value}`);
  }
  if (!files.has(path) || (image && !path.startsWith("assets/"))) {
    fail(file, image ? "图片" : "链接", `找不到可发布的本篇文件 ${value}`);
  }
}

const defaultLink = markdown.renderer.rules.link_open;
markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const href = token.attrGet("href");
  localRef(href, env.file, env.files, false);
  return defaultLink ? defaultLink(tokens, index, options, env, renderer) : renderer.renderToken(tokens, index, options);
};
const defaultImage = markdown.renderer.rules.image;
markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  localRef(token.attrGet("src"), env.file, env.files, true);
  token.attrSet("loading", env.images++ === 0 ? "eager" : "lazy");
  token.attrSet("decoding", "async");
  return defaultImage(tokens, index, options, env, renderer);
};

function parseTimestamp(label) {
  const match = /^\[?(?:(\d+):)?(\d{1,3}):([0-5]\d)\]?\s+/.exec(label);
  if (!match) return null;
  return {
    raw: match[0],
    seconds: Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]),
  };
}

function markdownPage(text, title, file, files) {
  const escape = markdown.utils.escapeHtml;
  const env = { file, files, images: 0 };
  const tokens = markdown.parse(text, env);
  const first = tokens[0];
  if (first?.tag !== "h1") {
    tokens.unshift(...markdown.parse(`# ${title.replace(/[\\`*_\[\]#<>]/g, "\\$&")}\n`, env));
  }
  let section = null;
  let lastTime;
  const chapters = [];
  for (const [index, token] of tokens.entries()) {
    if (token.type === "heading_open" && /^h[2-6]$/.test(token.tag)) {
      token.attrSet("id", `section-${index}`);
      const heading = tokens[index + 1];
      const timestamp = parseTimestamp(heading.content);
      if (token.tag === "h2") {
        const cleanTitle = timestamp ? heading.content.slice(timestamp.raw.length).trim() : heading.content.trim();
        if (cleanTitle) {
          chapters.push({
            title: cleanTitle,
            ...(timestamp ? { time: timestamp.seconds } : {}),
          });
        }
      }
      if (token.tag === "h2" && timestamp) {
        const seconds = timestamp.seconds;
        if (section && seconds >= lastTime) section.attrSet("data-end", String(seconds));
        token.attrSet("data-start", String(seconds));
        token.attrSet("data-end", String(Number.MAX_SAFE_INTEGER));
        const opening = heading.children[0];
        if (opening?.type === "text" && opening.content.startsWith(timestamp.raw)) {
          const time = new token.constructor("html_inline", "", 0);
          time.content = `<span class="section-time">${escape(timestamp.raw.trim())}</span> `;
          opening.content = opening.content.slice(timestamp.raw.length);
          heading.children.unshift(time);
        }
        section = token;
        lastTime = seconds;
      }
    }
    if (token.type === "table_open") token.attrSet("class", "markdown-table");
    if (token.type === "inline" && token.children?.length === 1 && token.children[0].type === "image" && tokens[index - 1]?.type === "paragraph_open") {
      // A standalone image gets a real caption, shared by the paper and lightbox.
      const open = tokens[index - 1];
      const close = tokens[index + 1];
      open.tag = close.tag = "figure";
      const alt = token.children[0].content;
      if (alt) {
        const caption = new token.constructor("html_inline", "", 0);
        caption.content = `<figcaption>${escape(alt)}</figcaption>`;
        token.children.push(caption);
      }
    }
  }
  const body = markdown.renderer.render(tokens, markdown.options, env)
    .replaceAll('<table class="markdown-table">', '<div class="markdown-table"><table>')
    .replaceAll("</table>", "</table></div>");
  const katexHead = env.hasMath ? `<link rel="stylesheet" href="${KATEX_CSS_HREF}">` : "";
  return {
    html: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>${katexHead}</head><body><main class="paper markdown-paper">${body}</main></body></html>\n`,
    chapters,
  };
}

function extractHtmlChapters(dom) {
  const out = [];
  for (const heading of dom.window.document.querySelectorAll("h2")) {
    const clone = heading.cloneNode(true);
    for (const num of clone.querySelectorAll(".num, .section-time")) num.remove();
    const text = clone.textContent.replace(/\s+/g, " ").trim();
    if (!text) continue;
    let time;
    if (heading.hasAttribute("data-start")) {
      const start = Number(heading.getAttribute("data-start"));
      if (Number.isFinite(start) && start >= 0) time = start;
    } else {
      const range = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*[–—-]/.exec(heading.textContent);
      if (range) {
        time = range[3] !== undefined
          ? Number(range[1]) * 3600 + Number(range[2]) * 60 + Number(range[3])
          : Number(range[1]) * 60 + Number(range[2]);
      }
    }
    out.push({ title: text, ...(time !== undefined ? { time } : {}) });
  }
  return out;
}

async function assetFiles(dir, prefix = "assets") {
  const paths = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) paths.push(...await assetFiles(join(dir, entry.name), name));
    if (entry.isFile() && images.test(entry.name)) paths.push(name);
  }
  return paths.sort();
}

function categorySlug(name, index) {
  const ascii = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return ascii || `cat-${index + 1}`;
}

function buildPdcChannelFiles(rows, site) {
  const byCategory = new Map();
  for (const row of rows) {
    const list = byCategory.get(row.category) ?? [];
    list.push(row);
    byCategory.set(row.category, list);
  }
  const categories = [...byCategory.keys()].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const categoryFiles = new Map();
  const baseUrl = site.productionUrl || "";

  const llmsLines = [
    `# ${site.name} — PDC Parallel Data Channel`,
    "",
    "> 面向人类与云端 AI（Muse / Hark / Agent）的公开视频知识库。按 PDC 渐进式披露组织：先读本页总览，再按分类或 `/content/index.json` 定位单篇，按需直读纯文本总结、思维导图大纲与时间码字幕。",
    "",
    "## 第 1 层 · 全局机器索引",
    "",
    `- [全部条目结构化索引 (JSON)](${baseUrl}/content/index.json) — 共 ${rows.length} 篇`,
  ];

  if (categories.length > 0) {
    llmsLines.push("", "## 第 2 层 · 分类目录", "");
    categories.forEach((category, idx) => {
      const slug = categorySlug(category, idx);
      const items = byCategory.get(category);
      const relPath = `/content/categories/${slug}.md`;
      llmsLines.push(`- [${category} (${items.length} 篇)](${baseUrl}${relPath})`);

      const catMd = [
        `# ${category}`,
        "",
        `共 ${items.length} 篇公开笔记。`,
        "",
        ...items.flatMap((row) => {
          const pillars = [
            row.resources.markdown ? `[文章总结 MD](${baseUrl}${row.resources.markdown})` : row.resources.report ? `[文章总结 HTML](${baseUrl}${row.resources.report})` : null,
            row.resources.outline ? `[思维导图 MD](${baseUrl}${row.resources.outline})` : null,
            row.resources.mindmap ? `[思维导图 JSON](${baseUrl}${row.resources.mindmap})` : null,
            row.resources.txt ? `[字幕 TXT](${baseUrl}${row.resources.txt})` : null,
            row.resources.srt ? `[字幕 SRT](${baseUrl}${row.resources.srt})` : null,
          ].filter(Boolean).join(" · ");
          return [
            `## ${row.date} · ${row.title}`,
            ...(row.description ? ["", row.description] : []),
            ...(row.source ? ["", `- 原始视频：${row.source}`] : []),
            `- 网页阅读：${baseUrl || ""}${row.href}`,
            `- PDC 通道：${pillars}`,
            "",
          ];
        }),
      ];
      categoryFiles.set(`content/categories/${slug}.md`, `${catMd.join("\n").trim()}\n`);
    });
  }

  if (rows.length > 0) {
    llmsLines.push("", "## 第 3 层 · 条目直达通道（文章总结 · 思维导图 · 字幕）", "");
    for (const row of rows) {
      const channels = [
        row.resources.markdown ? `[总结.md](${baseUrl}${row.resources.markdown})` : row.resources.report ? `[总结.html](${baseUrl}${row.resources.report})` : null,
        row.resources.outline ? `[导图.md](${baseUrl}${row.resources.outline})` : null,
        row.resources.txt ? `[字幕.txt](${baseUrl}${row.resources.txt})` : null,
      ].filter(Boolean).join(" | ");
      llmsLines.push(`- **${row.title}** (${row.date} · ${row.category})${row.description ? `：${row.description}` : ""} — ${channels}`);
    }
  }

  return {
    llmsTxt: `${llmsLines.join("\n").trim()}\n`,
    categoryFiles,
  };
}

async function inspect(root, id) {
  const dir = join(root, id);
  const input = `content/${id}`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) fail(input, "id", "使用 ASCII 小写字母、数字和单个连字符");
  const entries = await readdir(dir, { withFileTypes: true });
  const files = new Set(entries.filter((entry) => entry.isFile() && names.includes(entry.name)).map((entry) => entry.name));
  if (entries.some((entry) => entry.name === "assets" && entry.isDirectory())) {
    for (const file of await assetFiles(join(dir, "assets"))) files.add(file);
  }
  const metaFile = `${input}/entry.json`;
  if (!entries.some((entry) => entry.name === "entry.json" && entry.isFile())) fail(metaFile, "文件", "缺少 entry.json");
  const meta = await readJson(join(dir, "entry.json"), metaFile);
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) fail(metaFile, "JSON", "需要一个对象");
  if (typeof meta.title !== "string" || !meta.title.trim()) fail(metaFile, "title", "需要非空标题");
  const date = new Date(meta.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== meta.date) {
    fail(metaFile, "date", "需要有效的 YYYY-MM-DD 日期");
  }
  for (const field of ["category", "description", "uploader"]) {
    if (meta[field] !== undefined && typeof meta[field] !== "string") fail(metaFile, field, "需要文本");
  }
  if (meta.tags !== undefined && (!Array.isArray(meta.tags) || meta.tags.some((tag) => typeof tag !== "string"))) {
    fail(metaFile, "tags", "需要文本数组");
  }
  if (meta.source !== undefined) {
    const source = typeof meta.source === "string" ? URL.parse(meta.source) : null;
    if (source?.protocol !== "https:" || source.username || source.password) {
      fail(metaFile, "source", "需要不带账号凭据的 HTTPS 链接");
    }
  }
  if (meta.duration_s !== undefined && (!Number.isFinite(meta.duration_s) || meta.duration_s < 0)) fail(metaFile, "duration_s", "需要非负秒数");
  const { title, date: published, source, tags = [], uploader, duration_s } = meta;
  let description = meta.description?.trim();
  const url = (file) => `/content/${id}/${file.split("/").map(encodeURIComponent).join("/")}`;
  const generated = new Map();
  const resources = {};
  let chapters = [];
  let nodes = [];
  const text = (file) => readFile(join(dir, file), "utf8");
  const json = (file) => readJson(join(dir, file), `${input}/${file}`);
  const expose = (role, file) => {
    if (files.has(file) || generated.has(file)) resources[role] = url(file);
  };
  if (files.has("summary.md")) {
    const summary = await text("summary.md");
    if (!summary.trim()) fail(`${input}/summary.md`, "正文", "需要可读正文");
    const rendered = markdownPage(summary, title, `${input}/summary.md`, files);
    chapters = rendered.chapters;
    if (!description) {
      const tokens = markdown.parse(summary, {});
      const first = tokens.findIndex((token) => token.type === "paragraph_open");
      if (first !== -1) description = tokens[first + 1].children
        .filter((token) => token.type === "text" || token.type === "code_inline")
        .map((token) => token.content).join(" ").slice(0, 240).trim();
    }
    if (!files.has("report.html")) generated.set("report.html", rendered.html);
  }
  if (files.has("report.html")) {
    const html = await text("report.html");
    if (!html.trim()) fail(`${input}/report.html`, "正文", "需要可读正文");
    const dom = new JSDOM(html);
    try {
      for (const el of dom.window.document.querySelectorAll("img[src], svg image, a[href]")) {
        const image = el.localName !== "a";
        const src = el.getAttribute("src") ?? el.getAttribute("href") ?? el.getAttribute("xlink:href");
        if (src) localRef(src, `${input}/report.html`, files, image);
      }
      if (!chapters.some((ch) => ch.time !== undefined)) {
        const htmlChapters = extractHtmlChapters(dom);
        if (htmlChapters.length) chapters = htmlChapters;
      }
      if (renderHtmlMath(dom)) {
        generated.set("report.html", dom.serialize());
      }
    } finally {
      dom.window.close();
    }
  }
  expose("report", "report.html");
  expose("markdown", "summary.md");
  if (files.has("coverage.json")) {
    const coverage = await json("coverage.json");
    if (!coverage || !Number.isFinite(coverage.points_total) || !Number.isFinite(coverage.written)
        || !Array.isArray(coverage.skipped) || !Array.isArray(coverage.uncovered)) {
      fail(`${input}/coverage.json`, "coverage", "需要 points_total、written、skipped、uncovered");
    }
    expose("coverage", "coverage.json");
  }
  let parsedTree;
  if (files.has("mindmap.json")) {
    parsedTree = validateTree(await json("mindmap.json"), `${input}/mindmap.json`);
    nodes = collectTreeNodes(parsedTree);
    expose("mindmap", "mindmap.json");
  }
  if (files.has("mindmap.md")) {
    const outline = await text("mindmap.md");
    if (!outline.trim()) fail(`${input}/mindmap.md`, "大纲", "需要可读正文");
    if (!resources.mindmap) generated.set("outline.html", markdownPage(outline, title, `${input}/mindmap.md`, files).html);
    expose("outline", "mindmap.md");
    expose("outlineHtml", "outline.html");
  } else if (parsedTree) {
    // PDC completeness: auto-derive Markdown outline from mindmap.json when mindmap.md is omitted.
    generated.set("mindmap.md", treeToMarkdown(parsedTree));
    expose("outline", "mindmap.md");
  }
  const srt = files.has("subtitles.srt") ? parseSrt(await text("subtitles.srt"), `${input}/subtitles.srt`) : undefined;
  const raw = files.has("segments.raw.json")
    ? validateSegments(await json("segments.raw.json"), `${input}/segments.raw.json`) : undefined;
  let segments = srt;
  if (files.has("segments.json")) segments = validateSegments(await json("segments.json"), `${input}/segments.json`);
  else if (srt) generated.set("segments.json", `${JSON.stringify(srt)}\n`);
  if (segments) {
    if (!files.has("subtitles.srt")) generated.set("subtitles.srt", toSrt(segments));
    if (!files.has("subtitles.txt")) generated.set("subtitles.txt", toTxt(segments));
  }
  if (raw && segments) {
    generated.set("subtitles.raw.srt", toSrt(raw));
    generated.set("subtitles.raw.txt", toTxt(raw));
    expose("raw", "segments.raw.json");
    expose("rawSrt", "subtitles.raw.srt");
    expose("rawTxt", "subtitles.raw.txt");
  }
  expose("subtitles", "segments.json");
  expose("srt", "subtitles.srt");
  if (files.has("subtitles.txt") && !(await text("subtitles.txt")).trim()) {
    fail(`${input}/subtitles.txt`, "正文", "需要可读字幕");
  }
  expose("txt", "subtitles.txt");
  const view = resources.report ? "report"
    : resources.mindmap || resources.outline ? "mindmap"
    : resources.subtitles || resources.txt ? "subtitles" : null;
  if (!view) fail(input, "成果", "需要可读的总结、导图或字幕");
  const row = {
    id,
    title: title.trim(),
    date: published,
    category: meta.category?.trim() || "未分类",
    source,
    tags,
    description,
    uploader,
    duration_s,
    href: `/#/items/${id}/${view}`,
    resources,
    ...(chapters.length ? { chapters: chapters.slice(0, 24) } : {}),
    ...(nodes.length ? { nodes: nodes.slice(0, 32) } : {}),
  };
  return { dir, row, files, generated };
}

export { formatShortClock };

export async function buildContent({ root = content, out = dist, check = false } = {}) {
  const site = await readSiteConfig();
  const entries = await readdir(root, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const dirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  const items = await Promise.all(dirs.map((id) => inspect(root, id)));
  items.sort((a, b) => b.row.date.localeCompare(a.row.date) || a.row.id.localeCompare(b.row.id, "en"));
  const errors = [];
  for (const { dir, files, generated } of items) {
    for (const file of files) {
      if ((await stat(join(dir, file))).size > maxBytes) errors.push(relative(resolve(app, ".."), join(dir, file)));
    }
    for (const [file, value] of generated) {
      if (Buffer.byteLength(value) > maxBytes) errors.push(`content/${basename(dir)}/${file}`);
    }
  }
  if (errors.length) fail(errors.join(", "), "大小", "超过 Cloudflare 单文件 25 MiB 限制");
  const rows = items.map(({ row }) => row);
  const pdc = buildPdcChannelFiles(rows, site);
  const katexAssetCount = await syncKatexAssets(out, check);
  const assetCount = items.reduce((count, item) => count + item.files.size + item.generated.size, 2 + pdc.categoryFiles.size + katexAssetCount);
  if (assetCount > 20_000) fail("content", "资源数", "超过 Workers 免费方案的 20,000 文件限制");
  if (!check) {
    await mkdir(join(out, "content"), { recursive: true });
    for (const { dir, row, files, generated } of items) {
      const dest = join(out, "content", row.id);
      await mkdir(dest, { recursive: true });
      for (const file of files) {
        await mkdir(dirname(join(dest, file)), { recursive: true });
        await copyFile(join(dir, file), join(dest, file));
      }
      for (const [file, value] of generated) await writeFile(join(dest, file), value);
    }
    for (const [relPath, textValue] of pdc.categoryFiles) {
      const fullPath = join(out, relPath);
      await mkdir(dirname(fullPath), { recursive: true });
      await writeFile(fullPath, textValue);
    }
    await writeFile(join(out, "content/index.json"), `${JSON.stringify(rows, null, 2)}\n`);
    await writeFile(join(out, "llms.txt"), pdc.llmsTxt);
  }
  console.log(`Content ${check ? "checked" : "built"}: ${items.length} entries, ${assetCount} files`);
}

if (process.argv[1] && import.meta.url.startsWith("file://") && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildContent({ check: process.argv.includes("--check") }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
