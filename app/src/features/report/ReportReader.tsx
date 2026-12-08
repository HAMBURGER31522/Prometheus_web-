import { type RefObject, useEffect, useMemo, useRef, useState } from "react";

import { ReaderTools, ZoomControls, useZoom } from "../../shared/ReaderTools";
import { icons } from "../../shared/icons";
import { type PaperMode, usePaperMode } from "../../web/studyStore";
import { reportThemeVars, themeReport } from "./theme";

type TocItem = { id: string; title: string };

const PAPER_LABELS: Record<PaperMode, string> = {
  alabaster: "素白",
  sepia: "暖宣",
  night: "夜读",
};
const PAPER_ORDER: PaperMode[] = ["alabaster", "sepia", "night"];

let cachedFontFaces: string | null = null;
function getEmbeddedFontFaces(): string {
  if (cachedFontFaces !== null) return cachedFontFaces;
  if (typeof document === "undefined") return "";
  cachedFontFaces = Array.from(document.styleSheets)
    .flatMap((sheet) => {
      try {
        return Array.from(sheet.cssRules);
      } catch {
        return [];
      }
    })
    .filter((rule) => rule.type === CSSRule.FONT_FACE_RULE && !rule.cssText.includes("Noto Serif SC"))
    .map((rule) => rule.cssText)
    .join("\n");
  return cachedFontFaces;
}

const MAX_THEMED_CACHE = 16;
const themedReportCache = new Map<string, string>();

function makeThemedKey(base: string | undefined, text: string, paper: string): string {
  return `${base ?? ""}::${paper}::${text.length}::${text.slice(0, 64)}`;
}

export function buildThemedReport(text: string, base?: string): string {
  const paper = typeof document !== "undefined" ? (document.documentElement.dataset.paper ?? "") : "";
  const key = makeThemedKey(base, text, paper);
  const hit = themedReportCache.get(key);
  if (hit !== undefined) return hit;

  const style = getComputedStyle(document.documentElement);
  const vars = reportThemeVars((token) => style.getPropertyValue(token).trim());
  const fonts = base ? getEmbeddedFontFaces() : "";
  const built = themeReport(text, vars, base, fonts);
  themedReportCache.set(key, built);
  if (themedReportCache.size > MAX_THEMED_CACHE) {
    const oldest = themedReportCache.keys().next().value;
    if (oldest !== undefined) themedReportCache.delete(oldest);
  }
  return built;
}

export function prewarmReportHtml(baseUrl: string, rawHtml: string): void {
  if (typeof document === "undefined") return;
  buildThemedReport(rawHtml, baseUrl);
}

export function ReportReader({
  text,
  at,
  companion = false,
  onSubtitle,
  onChapter,
  onProgress,
  openExternal,
  base,
  label = "精读报告",
}: {
  text: string;
  at?: number;
  companion?: boolean;
  onSubtitle?: (seconds: number) => void;
  onChapter?: (seconds: number) => void;
  onProgress?: (ratio: number) => void;
  openExternal?: (href: string) => void;
  base?: string;
  label?: string;
}) {
  const [toc, setToc] = useState<TocItem[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const { zoom } = useZoom();
  const [paperMode, setPaperMode] = usePaperMode();

  const html = useMemo(() => buildThemedReport(text, base), [text, base]);

  const send = (message: object) => frame.current?.contentWindow?.postMessage(message, "*");

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const vars = reportThemeVars((token) => style.getPropertyValue(token).trim());
    send({ type: "theme", vars, mode: paperMode === "alabaster" ? "" : paperMode });
  }, [paperMode]);

  useEffect(() => {
    send({ type: "layout", companion });
  }, [companion]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: string; href?: string; items?: TocItem[]; seconds?: number; value?: number };
      if (data?.type === "open-external" && typeof data.href === "string" && /^https?:/.test(data.href)) {
        openExternal?.(data.href);
      } else if (data?.type === "toc") {
        setToc(data.items ?? []);
        send({ type: "layout", companion });
        if (onSubtitle) send({ type: "enable-subtitle-links" });
        send({ type: "zoom", value: zoom });
        if (at !== undefined) send({ type: "goto-time", seconds: at });
        if (onChapter) send({ type: "track-chapter" });
      } else if (data?.type === "reading-chapter" && typeof data.seconds === "number" && Number.isFinite(data.seconds) && data.seconds >= 0) {
        onChapter?.(data.seconds);
      } else if (data?.type === "open-subtitle" && typeof data.seconds === "number" && Number.isFinite(data.seconds) && data.seconds >= 0) {
        onSubtitle?.(data.seconds);
      } else if (data?.type === "scroll-progress" && typeof data.value === "number" && Number.isFinite(data.value)) {
        onProgress?.(data.value);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [at, companion, onChapter, onProgress, onSubtitle, openExternal, zoom]);

  useEffect(() => {
    send({ type: "zoom", value: zoom });
  }, [zoom]);

  useEffect(() => {
    if (at !== undefined) send({ type: "goto-time", seconds: at });
  }, [at]);

  const nextPaper = PAPER_ORDER[(PAPER_ORDER.indexOf(paperMode) + 1) % PAPER_ORDER.length];

  return (
    <>
      <ReaderTools>
        <TocMenu items={toc} frame={frame} onPick={(id) => send({ type: "goto", id })} />
        <button
          type="button"
          className="btn quiet small paper-toggle"
          aria-label={`纸张主题：${PAPER_LABELS[paperMode]}`}
          title={`切换纸张主题（当前：${PAPER_LABELS[paperMode]}）`}
          onClick={() => setPaperMode(nextPaper)}
        >
          {icons.paper}
          <span>{PAPER_LABELS[paperMode]}</span>
        </button>
        <ZoomControls shortcuts={!base} />
      </ReaderTools>
      <iframe
        ref={frame}
        className="report-frame"
        title={label}
        sandbox={base ? "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" : "allow-scripts allow-popups"}
        srcDoc={html}
      />
    </>
  );
}

function useDismiss(
  open: boolean,
  box: RefObject<HTMLDivElement | null>,
  frame: RefObject<HTMLIFrameElement | null>,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        box.current?.querySelector("button")?.focus();
        close();
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && event.data?.type === "frame-pointerdown") {
        close();
      }
    };
    const onWindowBlur = () => {
      if (document.activeElement === frame.current) close();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [open, box, frame, close]);
}

function TocMenu({
  items,
  frame,
  onPick,
}: {
  items: TocItem[];
  frame: RefObject<HTMLIFrameElement | null>;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(open, box, frame, () => setOpen(false));
  return (
    <div className="toc" ref={box}>
      <button
        type="button"
        className="btn quiet small"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={items.length === 0}
        onClick={() => setOpen(!open)}
      >
        目录
      </button>
      {open && (
        <div className="popover toc-menu" role="menu" aria-label="报告目录">
          {items.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onPick(entry.id);
                setOpen(false);
                box.current?.querySelector("button")?.focus();
              }}
            >
              <span className="toc-num">{String(index + 1).padStart(2, "0")}</span>
              {entry.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
