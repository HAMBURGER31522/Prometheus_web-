import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/geist-mono/index.css";
import "@fontsource/instrument-serif/400.css";
import "../shared/tokens.css";
import "../shared/motion.css";
import "../shared/base.css";
import "./web.css";
import "./readerMotion.css";

import { type CSSProperties, lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { prewarmReportHtml } from "../features/report/ReportReader";
import { icons } from "../shared/icons";
import { ToolsSlot, ZoomProvider } from "../shared/ReaderTools";
import { CommandPalette } from "./CommandPalette";
import { type Note, prefetchResource, type View, itemHref, readRoute, useResource, viewList, views } from "./content";
import { CursorField } from "./CursorField";
import { Library } from "./Library";
import { LoadFailure } from "./LoadFailure";
import { PdcModal } from "./PdcModal";
import Report from "./Report";
import {
  applyPaperMode, DEFAULT_SPLIT_RATIO, getPaperMode,
  saveReadingResume, useSplitRatio, useVocabulary,
} from "./studyStore";
import { useLiquidPill } from "./useLiquidPill";
import { VocabularyDrawer } from "./VocabularyDrawer";

const Mindmap = lazy(() => import("./Mindmap"));
const Subtitles = lazy(() => import("./Subtitles"));

// Hydrate saved paper comfort mode before first paint.
applyPaperMode(getPaperMode());

function readSession(key: string): string {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeSession(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* ignore storage restrictions */
  }
}

function App() {
  const index = useResource<Note[]>("/content/index.json", "json");
  const [route, setRoute] = useState(readRoute);
  const [activeTransitionNoteId, setActiveTransitionNoteId] = useState<string>(() => {
    const initial = readRoute();
    return initial.kind === "item" ? initial.id : "";
  });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [vocabOpen, setVocabOpen] = useState(false);
  const [pdcOpen, setPdcOpen] = useState(false);
  const vocabulary = useVocabulary();

  const [filter, setFilter] = useState(() => ({
    category: readSession("prometheus.library.category"),
    query: readSession("prometheus.library.query"),
  }));
  const scroll = useRef(Number(readSession("prometheus.library.scroll")) || 0);

  useEffect(() => {
    writeSession("prometheus.library.category", filter.category);
    writeSession("prometheus.library.query", filter.query);
  }, [filter]);

  useEffect(() => {
    const sync = () => {
      const next = readRoute();
      if (next.kind === "item") setActiveTransitionNoteId(next.id);
      setRoute(next);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    const onGlobalKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  const note = route.kind === "item" ? index.data?.find((row) => row.id === route.id) : undefined;
  useEffect(() => {
    document.title = note ? `${note.title} · Prometheus` : "知识库 · Prometheus";
  }, [note]);

  const isReader = Boolean(note && route.kind === "item");
  const overlayOpen = paletteOpen || vocabOpen || pdcOpen;

  return (
    <div
      className="web-app"
      data-mode={isReader ? "reader" : "library"}
      data-overlay-open={overlayOpen || undefined}
    >
      <CursorField />

      {!isReader && (
        <header className="web-topbar">
          <div className="web-topbar-left">
            <a className="brand web-brand" href="/#/library" aria-label="Prometheus 知识库">
              <span className="seal" aria-hidden="true">火</span>
              <b>Prometheus</b>
            </a>
          </div>

          {index.data && (
            <div className="web-topbar-center" aria-hidden="true">
              <span className="breathing-dot" />
              <span>PDC · {index.data.length} 篇深度长读</span>
            </div>
          )}

          <div className="web-topbar-actions">
            <button
              type="button"
              className="btn quiet small web-cmd-trigger"
              aria-label="打开全局检索"
              onClick={() => setPaletteOpen(true)}
            >
              {icons.search}
              <span>检索</span>
              <kbd aria-hidden="true">⌘K</kbd>
            </button>
            <button
              type="button"
              className="btn quiet small"
              aria-label="打开生词本"
              onClick={() => setVocabOpen(true)}
            >
              {icons.star}
              <span className="web-top-label">生词本</span>
              {vocabulary.length > 0 && <span className="web-count-pill">{vocabulary.length}</span>}
            </button>
            <button
              type="button"
              className="btn quiet small"
              aria-label="打开 PDC 通道"
              onClick={() => setPdcOpen(true)}
            >
              {icons.pdc}
              <span className="web-top-label">PDC</span>
            </button>
            <a className="web-llms-link" href="/llms.txt" title="PDC 第 1 层机器入口">
              llms.txt ↗
            </a>
          </div>
        </header>
      )}

      <main className="web-stage" id="main">
        {index.error ? (
          <LoadFailure label="知识库目录" retry={index.retry} />
        ) : !index.data ? (
          <p className="empty" role="status">正在加载知识库…</p>
        ) : route.kind === "library" ? (
          <Library
            notes={index.data}
            filter={filter}
            setFilter={setFilter}
            scroll={scroll}
            transitionNoteId={activeTransitionNoteId}
            onSelectNote={setActiveTransitionNoteId}
          />
        ) : note && route.kind === "item" ? (
          <Reader
            key={note.id}
            note={note}
            view={route.view}
            at={route.at}
            raw={route.raw}
          />
        ) : (
          <div className="empty">
            <h1>此笔记不存在</h1>
            <a className="btn" href="/#/library">返回知识库</a>
          </div>
        )}
      </main>

      <CommandPalette open={paletteOpen} notes={index.data ?? []} onClose={() => setPaletteOpen(false)} />
      <VocabularyDrawer open={vocabOpen} onClose={() => setVocabOpen(false)} />
      <PdcModal open={pdcOpen} note={note} onClose={() => setPdcOpen(false)} />
    </div>
  );
}

function Reader({
  note,
  view,
  at,
  raw,
}: {
  note: Note;
  view: string;
  at?: number;
  raw: boolean;
}) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState("");
  const [progress, setProgress] = useState(0);
  const [companion, setCompanion] = useState<"subtitles" | "mindmap" | null>(null);
  const [position, setPosition] = useState<{ view: string; seconds: number }>();
  const [splitRatio, setSplitRatio] = useSplitRatio();
  const [resizing, setResizing] = useState(false);
  const [tabDir, setTabDir] = useState<1 | -1>(1);

  const available = viewList(note);
  const active = available.find((option) => option === view);
  const prevActiveRef = useRef<View | undefined>(active);

  useEffect(() => {
    if (active && prevActiveRef.current && active !== prevActiveRef.current) {
      const prevIdx = available.indexOf(prevActiveRef.current);
      const nextIdx = available.indexOf(active);
      setTabDir(nextIdx >= prevIdx ? 1 : -1);
    }
    prevActiveRef.current = active;
  }, [active, available]);

  const onPosition = useCallback((seconds: number) => {
    setPosition((last) => (last?.view === view && last.seconds === seconds ? last : { view, seconds }));
  }, [view]);

  const moment = position?.view === view ? position.seconds : at;
  const viewBar = useRef<HTMLElement>(null);
  const viewMarker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setCopied("");
    if (view !== "report") setCompanion(null);
  }, [view, at]);

  useEffect(() => {
    if (!active) return;
    const chapter = moment !== undefined
      ? note.chapters?.find((ch) => ch.time !== undefined && Math.abs(ch.time - moment) < 5)
      : undefined;
    saveReadingResume({
      noteId: note.id,
      noteTitle: note.title,
      view: active,
      seconds: moment,
      chapterTitle: chapter?.title,
    });
  }, [note.id, note.title, note.chapters, active, moment]);

  useLiquidPill(viewBar, viewMarker, '[aria-current="page"]', [active]);

  const canCompanionSubtitles = Boolean(note.resources.subtitles || note.resources.txt);
  const canCompanionMindmap = Boolean(note.resources.mindmap);
  const canCompanion = active === "report" && (canCompanionSubtitles || canCompanionMindmap);

  const toggleCompanion = () => {
    if (companion) {
      setCompanion(null);
    } else if (canCompanionSubtitles) {
      setCompanion("subtitles");
    } else if (canCompanionMindmap) {
      setCompanion("mindmap");
    }
  };

  const updateRatioFromPointer = (clientX: number) => {
    const container = bodyRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return;
    setSplitRatio((clientX - rect.left) / rect.width);
  };

  const primaryPct = Math.round(splitRatio * 100);

  return (
    <div className="reader web-reader" style={{ "--read-progress": progress } as CSSProperties}>
      <header className="reader-bar web-reader-bar">
        <div className="web-reader-identity">
          <a className="web-back btn quiet small" href="/#/library" aria-label="返回知识库">
            ← <span>知识库</span>
          </a>
          <span
            className="web-reader-title"
            data-testid="reader-title"
            style={{ viewTransitionName: "active-note-title" } as CSSProperties}
          >
            {note.title}
          </span>
        </div>

        <nav className="web-views" aria-label="阅读视图" ref={viewBar}>
          <span className="web-view-marker" ref={viewMarker} aria-hidden="true" />
          {available.map((option: View) => (
            <a
              className="web-view-tab"
              key={option}
              href={itemHref(
                note.id,
                option,
                option === "subtitles" ? undefined : moment,
                option === active && raw,
              )}
              aria-current={option === active ? "page" : undefined}
              onPointerEnter={() => {
                if (option === "report" && note.resources.report) {
                  const rUrl = note.resources.report;
                  prefetchResource<string>(rUrl, "text", (rawHtml) => prewarmReportHtml(rUrl, rawHtml));
                } else if (option === "mindmap") {
                  void import("./Mindmap");
                  if (note.resources.mindmap) prefetchResource(note.resources.mindmap, "json");
                } else if (option === "subtitles") {
                  void import("./Subtitles");
                  if (note.resources.subtitles) prefetchResource(note.resources.subtitles, "json");
                }
              }}
              onClick={(event) => {
                if (
                  moment === undefined ||
                  !active ||
                  option === active ||
                  option === "subtitles" ||
                  event.button !== 0 ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return;
                }
                history.replaceState(history.state, "", itemHref(note.id, active, moment, raw));
              }}
            >
              {views[option]}
            </a>
          ))}
        </nav>

        <div className="web-reader-actions">
          <div className="reader-tools" ref={setSlot} />

          {canCompanion && (
            <button
              type="button"
              className="btn quiet small web-companion-toggle"
              aria-pressed={Boolean(companion)}
              title="双栏同步伴读（支持自由拖拽分栏宽度）"
              onClick={toggleCompanion}
            >
              {icons.split}
              <span>伴读</span>
            </button>
          )}

          {view === "report" && note.resources.markdown && (
            <a className="btn quiet small" href={note.resources.markdown} download>
              MD
            </a>
          )}
          {view === "mindmap" && !note.resources.mindmap && note.resources.outline && (
            <a className="btn quiet small" href={note.resources.outline} download>
              下载大纲
            </a>
          )}
          {note.source && (
            <a className="btn quiet small web-source-btn" href={note.source} target="_blank" rel="noreferrer">
              来源 ↗
            </a>
          )}

          <button
            className="btn quiet small web-copy"
            type="button"
            aria-label="复制链接"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.href);
                setCopied("已复制");
              } catch {
                setCopied("可从地址栏复制");
              }
            }}
          >
            {copied === "已复制" ? icons.check : icons.link}
            <span>复制链接</span>
          </button>
          <span className="web-copy-status" role="status">{copied}</span>
        </div>

        {active === "report" && <span className="web-progress-line" aria-hidden="true" />}
      </header>

      <div
        ref={bodyRef}
        className={`reader-body web-reader-body${companion ? " has-companion" : ""}`}
        data-resizing={resizing || undefined}
        style={{
          "--split-ratio": `${primaryPct}%`,
          "--tab-dir": tabDir,
        } as CSSProperties}
        key={view}
      >
        <ToolsSlot value={slot}>
          <div className="web-primary-pane">
            <Suspense fallback={<p className="empty" role="status">正在加载笔记…</p>}>
              {active === "report" ? (
                <Report
                  note={note}
                  at={at}
                  companion={Boolean(companion)}
                  onPosition={onPosition}
                  onProgress={setProgress}
                  onOpenSubtitleMoment={companion === "subtitles" ? (sec) => onPosition(sec) : undefined}
                />
              ) : active === "mindmap" && note.resources.mindmap ? (
                <Mindmap note={note} at={at} onPosition={onPosition} />
              ) : active === "mindmap" ? (
                <Report note={note} outline />
              ) : active === "subtitles" ? (
                <Subtitles note={note} at={at} requestedRaw={raw} />
              ) : (
                <div className="empty">
                  <p>这篇笔记没有该视图。</p>
                  {available.map((option) => (
                    <a key={option} className="btn" href={itemHref(note.id, option)}>
                      打开{views[option]}
                    </a>
                  ))}
                </div>
              )}
            </Suspense>
          </div>
        </ToolsSlot>

        {companion && active === "report" && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="调整伴读分栏宽度"
              aria-valuemin={32}
              aria-valuemax={72}
              aria-valuenow={primaryPct}
              tabIndex={0}
              className="web-split-resizer"
              data-dragging={resizing || undefined}
              title="拖拽调节左右分栏比例（双击恢复默认比例）"
              onDoubleClick={() => {
                setResizing(false);
                setSplitRatio(DEFAULT_SPLIT_RATIO);
              }}
              onPointerDown={(event) => {
                if (event.detail >= 2) {
                  setResizing(false);
                  setSplitRatio(DEFAULT_SPLIT_RATIO);
                  return;
                }
                event.currentTarget.setPointerCapture(event.pointerId);
                setResizing(true);
              }}
              onPointerMove={(event) => {
                if (resizing && event.currentTarget.hasPointerCapture(event.pointerId)) {
                  updateRatioFromPointer(event.clientX);
                }
              }}
              onPointerUp={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                setResizing(false);
              }}
              onPointerCancel={() => setResizing(false)}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  setSplitRatio(splitRatio - 0.03);
                } else if (event.key === "ArrowRight") {
                  event.preventDefault();
                  setSplitRatio(splitRatio + 0.03);
                } else if (event.key === "Home") {
                  event.preventDefault();
                  setSplitRatio(0.36);
                } else if (event.key === "End") {
                  event.preventDefault();
                  setSplitRatio(0.68);
                }
              }}
            >
              <span className="web-split-grip" aria-hidden="true" />
              {resizing && (
                <span className="web-split-hud" aria-hidden="true">
                  {primaryPct}% · {100 - primaryPct}%
                </span>
              )}
            </div>

            <aside className="web-companion-pane" aria-label="伴读视图">
              <div className="web-companion-head">
                <div className="web-companion-tabs">
                  {canCompanionSubtitles && (
                    <button
                      type="button"
                      className="btn quiet small"
                      aria-pressed={companion === "subtitles"}
                      onClick={() => setCompanion("subtitles")}
                    >
                      同步字幕
                    </button>
                  )}
                  {canCompanionMindmap && (
                    <button
                      type="button"
                      className="btn quiet small"
                      aria-pressed={companion === "mindmap"}
                      onClick={() => setCompanion("mindmap")}
                    >
                      同步导图
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="btn quiet small icon-sq"
                  aria-label="关闭伴读"
                  onClick={() => setCompanion(null)}
                >
                  {icons.close}
                </button>
              </div>
              <div className="web-companion-body">
                <Suspense fallback={<p className="empty">正在加载伴读…</p>}>
                  {companion === "subtitles" ? (
                    <Subtitles note={note} at={moment} companion />
                  ) : (
                    <Mindmap
                      note={note}
                      at={moment}
                      companion
                      onJumpReport={(sec) => {
                        history.replaceState(history.state, "", itemHref(note.id, "report", sec));
                        window.dispatchEvent(new HashChangeEvent("hashchange"));
                      }}
                    />
                  )}
                </Suspense>
              </div>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ZoomProvider>
    <App />
  </ZoomProvider>,
);
