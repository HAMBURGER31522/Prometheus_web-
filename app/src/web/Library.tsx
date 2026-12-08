import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";

import { prewarmReportHtml } from "../features/report/ReportReader";
import { clock, duration } from "../shared/format";
import { icons } from "../shared/icons";
import { ScrollArea } from "../shared/ScrollArea";
import { itemHref, type Note, prefetchResource, type View, viewList, views } from "./content";
import { clearReadingResume, useReadingResume } from "./studyStore";

export function Library({
  notes,
  filter,
  setFilter,
  scroll,
  transitionNoteId,
  onSelectNote,
}: {
  notes: Note[];
  filter: { category: string; query: string };
  setFilter: (filter: { category: string; query: string }) => void;
  scroll: { current: number };
  transitionNoteId?: string;
  onSelectNote?: (noteId: string) => void;
}) {
  const { category, query } = filter;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const resume = useReadingResume();

  useLayoutEffect(() => {
    if (area.current) area.current.scrollTop = scroll.current;
  }, [scroll]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && filtersOpen) {
        setFiltersOpen(false);
        filtersButton.current?.focus();
        return;
      }
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        searchInput.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtersOpen]);

  const categories = [...new Set(notes.map((note) => note.category))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = notes.filter((note) => {
    const chapterText = note.chapters?.map((ch) => ch.title).join(" ") ?? "";
    const nodeText = note.nodes?.map((n) => `${n.label} ${n.summary ?? ""}`).join(" ") ?? "";
    const text = [note.title, note.description, ...note.tags, chapterText, nodeText].join(" ").toLocaleLowerCase();
    return (!category || note.category === category) && terms.every((term) => text.includes(term));
  });

  const update = (next: typeof filter) => {
    if (area.current) area.current.scrollTop = 0;
    scroll.current = 0;
    try {
      sessionStorage.removeItem("prometheus.library.scroll");
    } catch {
      /* ignore */
    }
    setFilter(next);
  };

  const rememberAndOpen = (noteId: string) => {
    scroll.current = area.current?.scrollTop ?? 0;
    onSelectNote?.(noteId);
    try {
      sessionStorage.setItem("prometheus.library.scroll", String(scroll.current));
    } catch {
      /* ignore */
    }
  };

  const warmView = (note: Note, target: View = "report") => {
    if (target === "report" && note.resources.report) {
      const reportUrl = note.resources.report;
      prefetchResource<string>(reportUrl, "text", (rawHtml) => prewarmReportHtml(reportUrl, rawHtml));
    } else if (target === "mindmap") {
      void import("./Mindmap");
      if (note.resources.mindmap) prefetchResource(note.resources.mindmap, "json");
      else if (note.resources.outlineHtml) prefetchResource(note.resources.outlineHtml, "text");
    } else if (target === "subtitles") {
      void import("./Subtitles");
      if (note.resources.subtitles) prefetchResource(note.resources.subtitles, "json");
      else if (note.resources.txt) prefetchResource(note.resources.txt, "text");
    }
  };

  const validResume = resume && notes.some((n) => n.id === resume.noteId) ? resume : null;

  return (
    <ScrollArea className="web-library" ref={area}>
      <div className="web-shelf">
        {validResume && (
          <div className="web-resume-bar" role="region" aria-label="继续阅读">
            <button
              type="button"
              className="web-resume-link"
              onClick={() => {
                rememberAndOpen(validResume.noteId);
                location.assign(itemHref(validResume.noteId, validResume.view, validResume.seconds));
              }}
            >
              <span className="web-resume-tag">继续阅读</span>
              <strong>{validResume.noteTitle}</strong>
              {validResume.chapterTitle && <span className="web-resume-chapter">· {validResume.chapterTitle}</span>}
              {validResume.seconds !== undefined && (
                <span className="web-resume-time">{clock(validResume.seconds)}</span>
              )}
              <span aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              className="btn quiet small icon-sq"
              aria-label="清除阅读记录"
              onClick={clearReadingResume}
            >
              {icons.close}
            </button>
          </div>
        )}

        <header className="web-shelf-head">
          <div className="web-shelf-masthead">
            <h1>知识库</h1>
          </div>
          <div className="web-filter-search">
            <label className="web-search-box">
              {icons.search}
              <input
                ref={searchInput}
                type="search"
                aria-label="搜索笔记"
                placeholder="搜索标题、章节或标签"
                value={query}
                onChange={(event) => update({ category, query: event.target.value })}
              />
              {!query && <kbd aria-hidden="true">/</kbd>}
            </label>
            {categories.length > 0 && (
              <button
                type="button"
                className="btn web-filter-toggle"
                ref={filtersButton}
                aria-expanded={filtersOpen}
                aria-controls="web-categories"
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                {category || "分类"}
              </button>
            )}
          </div>
        </header>

        {categories.length > 0 && (
          <nav id="web-categories" className="web-categories" data-open={filtersOpen} aria-label="笔记分类">
            {["", ...categories].map((name) => (
              <button
                key={name}
                type="button"
                className="web-cat-pill"
                aria-pressed={category === name}
                onClick={() => {
                  update({ category: name, query });
                  setFiltersOpen(false);
                  if (filtersButton.current?.offsetParent) filtersButton.current.focus();
                }}
              >
                {name || "全部笔记"}
              </button>
            ))}
          </nav>
        )}

        {notes.length === 0 && <p className="empty">还没有发布笔记。</p>}

        {notes.length > 0 && matches.length === 0 && (
          <div className="empty">
            <p>没有符合条件的笔记。</p>
            <button type="button" className="btn" onClick={() => update({ category: "", query: "" })}>
              清除筛选
            </button>
          </div>
        )}

        {matches.length > 0 && (
          <ol className="web-notes">
            {matches.map((note) => (
              <li key={note.id}>
                <article
                  className="web-note"
                  onPointerEnter={() => warmView(note, "report")}
                >
                  <div className="web-note-rail">
                    <time dateTime={note.date}>{note.date}</time>
                    {note.duration_s !== undefined && (
                      <span className="web-note-dur">{duration(note.duration_s)}</span>
                    )}
                  </div>
                  <div className="web-note-content">
                    <div className="web-note-meta">
                      <span className="web-meta-cat">{note.category}</span>
                      {note.uploader && <span>{note.uploader}</span>}
                      {note.chapters && note.chapters.length > 0 && (
                        <span className="web-meta-mono">{note.chapters.length} 章</span>
                      )}
                    </div>
                    <h2>
                      <a
                        href={note.href}
                        style={
                          transitionNoteId === note.id
                            ? ({ viewTransitionName: "active-note-title" } as CSSProperties)
                            : undefined
                        }
                        onFocus={() => warmView(note, "report")}
                        onPointerDown={() => warmView(note, "report")}
                        onClick={() => rememberAndOpen(note.id)}
                      >
                        {note.title}
                      </a>
                    </h2>
                    {note.description && <p>{note.description}</p>}

                    {note.chapters && note.chapters.length > 1 && (
                      <div className="web-row-chapters">
                        {note.chapters.slice(0, 4).map((ch, cIdx) => (
                          <a
                            key={cIdx}
                            className="web-row-chapter-link"
                            href={itemHref(note.id, "report", ch.time)}
                            onClick={() => rememberAndOpen(note.id)}
                          >
                            {ch.time !== undefined && <span>{clock(ch.time)}</span>}
                            {ch.title}
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="web-note-footer">
                      <div className="web-note-pillars" aria-label="公开成果通道">
                        {viewList(note).map((view) => (
                          <a
                            key={view}
                            href={itemHref(note.id, view)}
                            className="web-pillar-btn"
                            onPointerEnter={() => warmView(note, view)}
                            onFocus={() => warmView(note, view)}
                            onPointerDown={() => warmView(note, view)}
                            onClick={() => rememberAndOpen(note.id)}
                          >
                            {icons[view === "report" ? "report" : view === "subtitles" ? "subtitle" : "mindmap"]}
                            <span>{views[view]}</span>
                          </a>
                        ))}
                      </div>
                      {note.source && (
                        <a className="web-source" href={note.source} target="_blank" rel="noreferrer">
                          原始来源 ↗
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              </li>
            ))}
          </ol>
        )}
      </div>
    </ScrollArea>
  );
}
