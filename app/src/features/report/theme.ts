import { chapterAt } from "./chapters";

/** Report template variable -> app token that supplies its value. */
export const REPORT_TOKENS: Record<string, string> = {
  "--paper": "--report-paper",
  "--canvas": "--report-paper",
  "--p-chart-paper": "--report-chart-bg",
  "--ink": "--report-ink",
  "--heading": "--report-heading",
  "--muted": "--report-muted",
  "--accent": "--report-accent",
  "--orange": "--report-orange",
  "--line": "--report-line",
  "--blue": "--report-blue",
  "--blue-wash": "--report-blue-wash",
  "--wash": "--report-wash",
  "--p-around": "--window",
  "--p-canopy": "--studio-canopy-gradient",
  "--p-horizon": "--studio-horizon-gradient",
  "--p-shadow": "--report-shadow",
  "--p-bar-from": "--report-bar-from",
  "--p-bar-to": "--report-bar-to",
  "--p-serif": "--font-serif",
  "--p-ui": "--font-ui",
  "--p-mono": "--font-mono",
  "--p-thumb": "--scroll-thumb",
  "--p-thumb-idle": "--scroll-thumb-idle",
  "--p-backdrop": "--report-backdrop",
  "--p-ease": "--ease-spatial",
  "--p-dur": "--dur-spatial",
  "--p-ease-fx": "--ease-effects",
  "--p-dur-fx": "--dur-effects",
};

export function reportThemeVars(read: (token: string) => string): Record<string, string> {
  return Object.fromEntries(Object.entries(REPORT_TOKENS).map(([name, token]) => [name, read(token)]));
}

const RULES = `
html, body { background: var(--p-around); transition: background-color var(--p-dur-fx) var(--p-ease-fx); }
.paper { box-shadow: var(--p-shadow); transition: background-color var(--p-dur-fx) var(--p-ease-fx), color var(--p-dur-fx) var(--p-ease-fx); }
.paper:before, .paper:after { display: none !important; }
h1, h2, h3, .subtitle, .report-nav-title { font-family: var(--p-serif); }
.paper { width: auto; max-width: min(1120px, calc(100% - 64px)); margin-left: auto; margin-right: auto; }
.report-nav { display: none !important; }
.paper img { width: auto; max-width: 100%; height: auto; border-radius: 8px; }
.paper svg.pz-capped { display: block; margin-left: auto; margin-right: auto; }
html[data-paper-mode="night"] .paper svg:not(.pz-keep-dark):not(.katex svg),
html[data-paper-mode="night"] .paper img {
  background: var(--p-chart-paper);
  padding: 12px;
  border-radius: 10px;
}
::-webkit-scrollbar { width: 10px; height: 10px; background: transparent; }
::-webkit-scrollbar-thumb {
  border: 3px solid transparent; border-radius: 10px; background-clip: padding-box;
  background-color: var(--p-thumb-idle);
}
::-webkit-scrollbar-thumb:hover,
html[data-scrolling]::-webkit-scrollbar-thumb,
html[data-scrolling] ::-webkit-scrollbar-thumb { border-width: 2px; background-color: var(--p-thumb); }
.pz-zoomable { cursor: zoom-in; }
.pz-lightbox {
  position: fixed; inset: 0; z-index: 2147483000; background: var(--p-backdrop); opacity: 0;
  transition: opacity var(--p-dur-fx) var(--p-ease-fx); cursor: zoom-out;
}
.pz-lightbox[data-open] { opacity: 1; }
.pz-image {
  position: fixed; left: 0; top: 0; max-width: none; margin: 0; transform-origin: 0 0; border-radius: 8px;
  box-shadow: var(--p-shadow); cursor: grab; user-select: none; -webkit-user-drag: none;
  transition: transform var(--p-dur) var(--p-ease);
}
.pz-image[data-dragging] { transition: none; cursor: grabbing; }
.pz-svg { background: var(--p-chart-paper); padding: 12px; }
.pz-nav {
  position: fixed; top: 50%; width: 44px; height: 60px; margin-top: -30px; border: 0; border-radius: 12px;
  background: var(--paper); color: var(--ink); opacity: .88; font-size: 28px; line-height: 1; cursor: pointer;
}
.pz-nav:hover { opacity: 1; }
.pz-nav:disabled { opacity: .25; cursor: default; }
.pz-prev { left: 20px; }
.pz-next { right: 20px; }
.pz-close { top: 16px; right: 16px; height: 44px; margin-top: 0; font-size: 22px; }
.pz-caption {
  position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; gap: 12px;
  align-items: baseline; max-width: min(82%, 900px); padding: 8px 16px; border-radius: 12px;
  background: var(--paper); color: var(--ink); font-size: 14px; line-height: 1.5; cursor: default;
}
.pz-count { color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  .pz-image, .pz-lightbox, html, body, .paper { transition: none; }
}
`;

const WEB_RULES = `
html {
  --p-stage-top: 68px;
  color-scheme: dark;
  background-color: var(--p-around) !important;
}
body {
  margin: 0;
  padding-top: var(--p-stage-top, 68px);
  background: transparent !important;
  position: relative;
}
body::before {
  content: "";
  position: fixed;
  inset: -12% -8%;
  top: calc(-12% - var(--p-offset-y, 0px));
  z-index: 0;
  pointer-events: none;
  background: var(--p-canopy);
}
body::after {
  content: "";
  position: fixed;
  inset: -8%;
  z-index: 0;
  pointer-events: none;
  background: var(--p-horizon);
}
.paper {
  position: relative;
  z-index: 1;
  color-scheme: light;
}
.paper section:nth-of-type(n+3) {
  content-visibility: auto;
  contain-intrinsic-size: auto 680px;
}
html[data-full-layout] .paper section {
  content-visibility: visible;
}
html[data-paper-mode="night"] .paper { color-scheme: dark; }
html[data-companion] { --p-stage-top: 6px; --p-offset-y: 60px; }
.pz-close { top: calc(var(--p-stage-top, 16px) + 8px); }
@media (max-width: 820px) {
  html:not([data-companion]) { --p-stage-top: 92px; }
}
.paper {
  box-sizing: border-box;
  max-width: min(980px, calc(100% - 40px));
  padding: clamp(28px, 5.5vw, 72px) clamp(24px, 6vw, 80px);
  border: 1px solid var(--line);
}
.paper p, .paper li, .paper blockquote { overflow-wrap: anywhere; }
.paper p, .paper ul, .paper ol { max-width: 44em; }
.paper figure { margin: 28px 0; }
.paper figcaption { color: var(--muted); }
.paper pre, .markdown-table { max-width: 100%; overflow: auto; }
.paper svg:not(.katex svg) { max-width: 100%; }
.paper .katex { font-size: 1.05em; color: var(--heading); }
.paper .katex svg { max-width: none; }
.paper .math-block {
  display: block;
  margin: 18px 0;
  padding: 14px 18px;
  background: var(--wash);
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow-x: auto;
  overflow-y: hidden;
  text-align: center;
}
.paper .math-block .katex-display { margin: 0; }
.paper .card .math-block,
.paper .comparison .math-block,
.paper .callout .math-block,
.paper .keyline .math-block {
  margin: 14px 0;
  padding: 12px 14px;
}
.paper td .katex, .paper th .katex { font-size: 1.02em; }
.paper td { line-height: 1.95; }
.markdown-paper {
  background: var(--paper);
  color: var(--ink);
  margin: 16px auto 44px;
  border-radius: 14px;
  font: 17px/1.8 var(--p-ui);
}
.markdown-paper h1, .markdown-paper h2, .markdown-paper h3 {
  color: var(--heading);
  line-height: 1.28;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.markdown-paper h1 { font-size: clamp(26px, 4.4vw, 44px); margin: 0 0 28px; }
.markdown-paper h2 { font-size: 1.36em; margin: 2em 0 0.55em; padding-top: 0.4em; }
.markdown-paper .section-time {
  color: var(--muted);
  font: 0.62em/1 var(--p-mono);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  margin-right: 4px;
}
.pz-subtitle-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 10px;
  min-height: 32px;
  margin: 0 0 0.85em;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--wash);
  color: var(--accent);
  font: 12px/1.4 var(--p-mono);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.pz-subtitle-link:hover { border-color: var(--accent); }
.paper [data-current-chapter], .paper section[id], .paper h2 { scroll-margin-top: calc(var(--p-stage-top, 0px) + 18px); }
.markdown-paper p, .markdown-paper ul, .markdown-paper ol { max-width: 44em; margin-block: 0 1.1em; }
.markdown-paper li + li { margin-top: 0.4em; }
.markdown-paper a { color: var(--accent); text-underline-offset: 3px; }
.markdown-paper blockquote {
  margin: 1.2em 0;
  padding: 0.75em 1.15em;
  border-inline-start: 2px solid var(--accent);
  border-radius: 0 8px 8px 0;
  background: var(--wash);
}
.markdown-paper blockquote p:last-child { margin-bottom: 0; }
.markdown-paper figure img { display: block; margin: auto; }
.markdown-paper figcaption { margin-top: 0.55em; text-align: center; font-size: 0.84em; }
.markdown-paper pre { background: var(--blue-wash); padding: 0.85em 1.1em; border-radius: 8px; }
.markdown-paper table { border-collapse: collapse; width: 100%; font-size: 0.93em; }
.markdown-paper th, .markdown-paper td { padding: 0.65em 0.75em; border-bottom: 1px solid var(--line); text-align: start; }
.markdown-paper th { background: var(--wash); color: var(--heading); font-weight: 600; }
@media (max-width: 700px) {
  .paper { width: auto; max-width: calc(100% - 12px); padding: 22px 16px; margin-top: 6px; border-radius: 10px; }
  .markdown-paper { font-size: 16px; line-height: 1.75; }
  .pz-subtitle-link { min-height: 40px; }
}
`;

const SCRIPT = `
(function () {
  var post = function (message) { parent.postMessage(message, "*"); };
  var reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function scrollToElement(el) {
    document.documentElement.setAttribute("data-full-layout", "");
    el.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "start" });
  }

  var idle = 0, progressFrame = 0;
  function reportProgress() {
    progressFrame = 0;
    var root = document.documentElement;
    var max = Math.max(1, root.scrollHeight - innerHeight);
    var ratio = Math.max(0, Math.min(1, root.scrollTop / max));
    post({ type: "scroll-progress", value: ratio });
  }
  addEventListener("scroll", function () {
    document.documentElement.setAttribute("data-scrolling", "");
    clearTimeout(idle);
    idle = setTimeout(function () { document.documentElement.removeAttribute("data-scrolling"); }, 800);
    if (!progressFrame) progressFrame = requestAnimationFrame(reportProgress);
  }, { passive: true, capture: true });

  document.addEventListener("pointerdown", function () {
    post({ type: "frame-pointerdown" });
  }, { passive: true, capture: true });

  var moveFrame = 0, lastMoveX = 0, lastMoveY = 0;
  document.addEventListener("pointermove", function (event) {
    if (event.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    lastMoveX = event.clientX;
    lastMoveY = event.clientY;
    if (!moveFrame) {
      moveFrame = requestAnimationFrame(function () {
        moveFrame = 0;
        post({ type: "frame-pointermove", x: lastMoveX, y: lastMoveY });
      });
    }
  }, { passive: true });

  document.addEventListener("click", function (event) {
    var link = event.target.closest && event.target.closest('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    var id = decodeURIComponent(link.getAttribute("href").slice(1));
    var target = id ? document.getElementById(id) : document.documentElement;
    if (target) scrollToElement(target);
  }, true);

  function toc() {
    var items = [];
    document.querySelectorAll("h2").forEach(function (heading, index) {
      var target = (heading.closest && heading.closest("section[id]")) || heading;
      if (!target.id) target.id = "pz-s" + (index + 1);
      var copy = heading.cloneNode(true);
      copy.querySelectorAll(".num, .section-time, .katex-mathml").forEach(function (node) { node.remove(); });
      items.push({ id: target.id, title: copy.textContent.replace(/\\s+/g, " ").trim() });
    });
    return items;
  }

  var zoom = 1, frame = 0;
  function zoomTo(value) {
    cancelAnimationFrame(frame);
    if (reduced.matches) {
      zoom = value;
      document.documentElement.style.zoom = String(value);
      return;
    }
    var from = zoom, start = performance.now(), span = 200;
    function step(now) {
      var t = Math.min(1, (now - start) / span), eased = 1 - Math.pow(1 - t, 3);
      zoom = t < 1 ? from + (value - from) * eased : value;
      document.documentElement.style.zoom = String(zoom);
      if (t < 1) frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
  }

  function toSeconds(label) {
    return label.split(":").reduce(function (total, part) { return total * 60 + Number(part); }, 0);
  }
  function rangeOf(heading) {
    if (heading.hasAttribute("data-start")) return [Number(heading.dataset.start), Number(heading.dataset.end)];
    var match = heading.textContent.match(/(\\d{1,2}:\\d{2}(?::\\d{2})?)\\s*[–—-]\\s*(\\d{1,2}:\\d{2}(?::\\d{2})?)/);
    return match ? [toSeconds(match[1]), toSeconds(match[2])] : null;
  }
  var trackedHeadings = [], trackedTime, trackingFrame = 0, hasInitialTarget = false;
  function trackChapter() {
    trackingFrame = 0;
    var root = document.documentElement;
    var topScroll = root.scrollTop || (document.body && document.body.scrollTop) || 0;
    if (!hasInitialTarget && topScroll <= 24) return;
    var boundary = Math.min(140, innerHeight / 4), current;
    for (var i = 0; i < trackedHeadings.length; i++) {
      var heading = trackedHeadings[i];
      if (heading.getBoundingClientRect().top > boundary) break;
      current = rangeOf(heading)[0];
    }
    if (current !== undefined && current !== trackedTime) {
      trackedTime = current;
      post({ type: "reading-chapter", seconds: current });
    }
  }
  function scheduleChapter() {
    if (!trackingFrame) trackingFrame = requestAnimationFrame(trackChapter);
  }
  var chapterIndex = ${chapterAt.toString()};
  function chapterAt(seconds) {
    var headings = Array.prototype.slice.call(document.querySelectorAll("h2"));
    var index = chapterIndex(headings.map(rangeOf), seconds);
    if (index === null) return null;
    return (headings[index].closest && headings[index].closest("section[id]")) || headings[index];
  }
  var hasSubtitleLinks = false;
  function addSubtitleLinks() {
    if (hasSubtitleLinks) return;
    hasSubtitleLinks = true;
    document.querySelectorAll("h2").forEach(function (heading) {
      var range = rangeOf(heading);
      if (!range || !Number.isFinite(range[0]) || range[0] < 0) return;
      var time = Math.floor(range[0]);
      var seconds = String(time % 60).padStart(2, "0");
      var minutes = String(Math.floor(time / 60) % 60).padStart(2, "0");
      var hours = Math.floor(time / 3600);
      var link = document.createElement("button");
      link.type = "button";
      link.className = "pz-subtitle-link";
      link.textContent = "对照字幕 " + (hours ? hours + ":" : "") + minutes + ":" + seconds;
      link.addEventListener("click", function () { post({ type: "open-subtitle", seconds: range[0] }); });
      heading.after(link);
    });
  }

  addEventListener("message", function (event) {
    if (event.source !== parent) return;
    var data = event.data || {};
    if (data.type === "track-chapter" && !trackedHeadings.length) {
      trackedHeadings = Array.from(document.querySelectorAll("h2")).filter(function (heading) {
        var range = rangeOf(heading);
        return range && Number.isFinite(range[0]) && range[0] >= 0;
      });
      addEventListener("scroll", scheduleChapter, { passive: true });
      addEventListener("resize", scheduleChapter);
      scheduleChapter();
    } else if (data.type === "goto") {
      var target = document.getElementById(data.id);
      if (target) scrollToElement(target);
    } else if (data.type === "goto-time" && typeof data.seconds === "number") {
      hasInitialTarget = true;
      var chapter = chapterAt(data.seconds);
      if (chapter) {
        var previous = document.querySelector("[data-current-chapter]");
        if (previous) previous.removeAttribute("data-current-chapter");
        chapter.dataset.currentChapter = "";
        scrollToElement(chapter);
      }
    } else if (data.type === "enable-subtitle-links") {
      addSubtitleLinks();
    } else if (data.type === "zoom" && typeof data.value === "number") {
      zoomTo(data.value);
    } else if (data.type === "layout") {
      if (data.companion) document.documentElement.setAttribute("data-companion", "");
      else document.documentElement.removeAttribute("data-companion");
    } else if (data.type === "theme" && data.vars) {
      var rootStyle = document.documentElement.style;
      Object.keys(data.vars).forEach(function (k) { rootStyle.setProperty(k, data.vars[k]); });
      if (data.mode) document.documentElement.setAttribute("data-paper-mode", data.mode);
      else document.documentElement.removeAttribute("data-paper-mode");
    }
  });

  var open = null;
  function pictures() {
    return Array.prototype.filter.call(document.querySelectorAll(".paper img, main img, .paper svg, main svg"), function (el) {
      if (el.closest("a, button, .pz-lightbox, .katex")) return false;
      if (el.tagName.toLowerCase() !== "svg") return true;
      if (el.parentElement && el.parentElement.closest("svg")) return false;
      return el.getBoundingClientRect().width >= 160;
    });
  }
  function captionOf(el) {
    var figure = el.closest("figure");
    var caption = figure && figure.querySelector("figcaption");
    return caption ? caption.textContent.trim() : el.getAttribute("alt") || "";
  }
  function place(state) {
    state.image.style.transform = "translate(" + state.x + "px," + state.y + "px) scale(" + state.scale + ")";
  }
  function fromRect(state, rect) {
    state.scale = rect.width / state.width;
    state.x = rect.left;
    state.y = rect.top;
  }
  function navButton(label, text, className, onClick) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "pz-nav " + className;
    button.setAttribute("aria-label", label);
    button.textContent = text;
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      onClick();
    });
    return button;
  }
  function drag(state, image, event) {
    event.preventDefault();
    var startX = event.clientX, startY = event.clientY, fromX = state.x, fromY = state.y;
    image.setAttribute("data-dragging", "");
    image.setPointerCapture(event.pointerId);
    function move(e) {
      state.x = fromX + e.clientX - startX;
      state.y = fromY + e.clientY - startY;
      place(state);
    }
    function up() {
      image.removeAttribute("data-dragging");
      image.removeEventListener("pointermove", move);
      image.removeEventListener("pointerup", up);
    }
    image.addEventListener("pointermove", move);
    image.addEventListener("pointerup", up);
  }
  function mount(state, el, fly) {
    if (state.image) {
      state.image.remove();
      state.img.style.visibility = "";
    }
    var rect = el.getBoundingClientRect();
    var image = el.cloneNode(true);
    image.setAttribute("class", el.tagName.toLowerCase() === "svg" ? "pz-image pz-svg" : "pz-image");
    image.removeAttribute("width");
    image.removeAttribute("height");
    image.style.width = rect.width + "px";
    image.style.height = rect.height + "px";
    image.style.visibility = "";
    state.overlay.insertBefore(image, state.overlay.firstChild);
    state.img = el;
    state.image = image;
    state.width = rect.width;
    var natural = el.naturalWidth || rect.width * 2;
    state.fit = Math.min((innerWidth * 0.9) / rect.width, (innerHeight * 0.8) / rect.height, Math.max(1, natural / rect.width));
    el.style.visibility = "hidden";
    image.addEventListener("pointerdown", function (event) { drag(state, image, event); });
    function centre() {
      state.scale = state.fit;
      state.x = (innerWidth - rect.width * state.fit) / 2;
      state.y = (innerHeight - rect.height * state.fit) / 2;
      place(state);
    }
    image.setAttribute("data-dragging", "");
    if (fly) {
      fromRect(state, rect);
      place(state);
    } else {
      centre();
    }
    requestAnimationFrame(function () {
      image.removeAttribute("data-dragging");
      state.overlay.setAttribute("data-open", "");
      if (fly) centre();
    });
    state.index = state.list.indexOf(el);
    state.count.textContent = state.index + 1 + " / " + state.list.length;
    state.caption.textContent = captionOf(el);
    state.prev.disabled = state.index <= 0;
    state.next.disabled = state.index >= state.list.length - 1;
  }
  function step(delta) {
    if (!open) return;
    var next = open.list[open.index + delta];
    if (!next) return;
    next.scrollIntoView({ block: "center" });
    mount(open, next, false);
  }
  function openImage(el) {
    if (open) return;
    var overlay = document.createElement("div");
    overlay.className = "pz-lightbox";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "图片查看器");
    overlay.setAttribute("aria-modal", "true");
    var state = { overlay: overlay, image: null, img: el, list: pictures(), x: 0, y: 0, scale: 1 };
    state.prev = navButton("上一张", "‹", "pz-prev", function () { step(-1); });
    state.next = navButton("下一张", "›", "pz-next", function () { step(1); });
    state.close = navButton("关闭图片", "×", "pz-close", closeImage);
    var bar = document.createElement("div");
    bar.className = "pz-caption";
    state.count = document.createElement("span");
    state.count.className = "pz-count";
    state.caption = document.createElement("span");
    bar.appendChild(state.count);
    bar.appendChild(state.caption);
    overlay.appendChild(state.prev);
    overlay.appendChild(state.next);
    overlay.appendChild(state.close);
    overlay.appendChild(bar);
    document.body.appendChild(overlay);
    open = state;
    mount(state, el, true);
    state.close.focus({ preventScroll: true });
    overlay.addEventListener("wheel", function (event) {
      event.preventDefault();
      var next = Math.min(state.fit * 4, Math.max(state.fit * 0.5, state.scale * Math.exp(-event.deltaY * 0.0015)));
      state.x = event.clientX - (event.clientX - state.x) * (next / state.scale);
      state.y = event.clientY - (event.clientY - state.y) * (next / state.scale);
      state.scale = next;
      place(state);
    }, { passive: false });
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) closeImage();
    });
  }
  function closeImage() {
    if (!open) return;
    var state = open;
    open = null;
    fromRect(state, state.img.getBoundingClientRect());
    place(state);
    state.overlay.removeAttribute("data-open");
    var done = function () {
      if (!state.overlay.parentNode) return;
      state.overlay.remove();
      state.img.style.visibility = "";
      state.img.focus({ preventScroll: true });
    };
    if (reduced.matches) { done(); return; }
    state.image.addEventListener("transitionend", done, { once: true });
    setTimeout(done, 700);
  }
  addEventListener("keydown", function (event) {
    if (!open) {
      if ((event.key === "Enter" || event.key === " ") && event.target.classList?.contains("pz-zoomable")) {
        event.preventDefault();
        openImage(event.target);
      }
      return;
    }
    if (event.key === "Escape") closeImage();
    else if (event.key === "Tab") {
      var buttons = Array.from(open.overlay.querySelectorAll("button:not(:disabled)"));
      var direction = event.shiftKey ? -1 : 1;
      var index = buttons.indexOf(document.activeElement);
      buttons[(index + direction + buttons.length) % buttons.length].focus();
      event.preventDefault();
    }
    else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      step(event.key === "ArrowRight" ? 1 : -1);
    }
  });
  function wireMedia() {
    document.querySelectorAll("svg").forEach(function (svg) {
      if (svg.closest(".katex")) return;
      if (svg.parentElement && svg.parentElement.closest("svg")) return;
      var view = svg.viewBox && svg.viewBox.baseVal;
      if (view && view.width > 0 && !svg.getAttribute("width") && !svg.style.width && !svg.style.maxWidth) {
        svg.style.maxWidth = view.width + "px";
        svg.classList.add("pz-capped");
      }
    });
    pictures().forEach(function (el) {
      el.classList.add("pz-zoomable");
      el.setAttribute("tabindex", "0");
      el.setAttribute("role", "button");
      var label = captionOf(el);
      if (label) el.setAttribute("aria-label", label);
      el.addEventListener("click", function () { openImage(el); });
    });
  }
  function ready() {
    post({ type: "toc", items: toc() });
    requestAnimationFrame(function () {
      wireMedia();
      reportProgress();
    });
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", ready);
  else ready();
})();
`;

const BASE_ESCAPE: Record<string, string> = { "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" };

export function themeReport(html: string, vars: Record<string, string>, baseUrl?: string, fonts = ""): string {
  const declarations = Object.entries(vars)
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");
  const paperMode = typeof document !== "undefined" ? document.documentElement.dataset.paper : undefined;
  const base = baseUrl
    ? `<base href="${new URL(baseUrl, "https://prometheus.invalid").href.replace(/^https:\/\/prometheus\.invalid/, "")
        .replace(/[&"<>]/g, (ch) => BASE_ESCAPE[ch])}">`
    : "";
  const external = baseUrl
    ? `(function(){function mark(){document.querySelectorAll('a[href^="http://"], a[href^="https://"]').forEach(function (link) { link.target = "_blank"; link.rel = "noopener noreferrer"; });}if(document.readyState==="loading")addEventListener("DOMContentLoaded",mark);else mark();})();`
    : `document.addEventListener("click", function (event) {
    var link = event.target.closest && event.target.closest('a[href^="http://"], a[href^="https://"]');
    if (!link) return;
    event.preventDefault();
    parent.postMessage({ type: "open-external", href: link.href }, "*");
  }, true);`;
  const modeInit = paperMode ? `document.documentElement.setAttribute("data-paper-mode", "${paperMode}");` : "";
  const katexLink = html.includes('class="katex') && !html.includes("/katex/katex.min.css")
    ? '<link rel="stylesheet" href="/katex/katex.min.css">'
    : "";
  const injection = `${base}${katexLink}<style id="prometheus-theme">${fonts}\n:root{${declarations}}${RULES}${baseUrl ? WEB_RULES : ""}</style><script>${modeInit}${SCRIPT}${external}</script>`;
  // Keep the first 2 above-the-fold figures eager; defer below-the-fold chapter images so 20+ screenshots never block initial Report render.
  let imgCount = 0;
  const optimizedHtml = baseUrl
    ? html.replace(/<img\b(?![^>]*\bloading=)/gi, (tag) => {
        imgCount += 1;
        return imgCount <= 2 ? `${tag} decoding="async"` : `${tag} loading="lazy" decoding="async"`;
      })
    : html;
  return optimizedHtml.includes("</head>") ? optimizedHtml.replace("</head>", `${injection}</head>`) : `${injection}${optimizedHtml}`;
}
