import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { clock } from "../shared/format";
import { icons } from "../shared/icons";
import { itemHref, type Note } from "./content";
import { useVocabulary } from "./studyStore";

interface Hit {
  id: string;
  group: "笔记" | "章节" | "导图" | "生词";
  title: string;
  subtitle: string;
  badge?: string;
  href: string;
}

export function CommandPalette({ open, notes, onClose }: {
  open: boolean;
  notes: Note[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const vocabulary = useVocabulary();

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    requestAnimationFrame(() => input.current?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const hits = useMemo<Hit[]>(() => {
    const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = (haystack: string) => terms.every((term) => haystack.toLocaleLowerCase().includes(term));

    const results: Hit[] = [];
    for (const note of notes) {
      const noteText = [note.title, note.category, note.description ?? "", ...note.tags].join(" ");
      if (!terms.length || matches(noteText)) {
        results.push({
          id: `note:${note.id}`,
          group: "笔记",
          title: note.title,
          subtitle: `${note.category} · ${note.date}`,
          href: note.href,
        });
      }
      if (terms.length && note.chapters) {
        for (const [idx, ch] of note.chapters.entries()) {
          if (matches(`${note.title} ${ch.title}`)) {
            results.push({
              id: `ch:${note.id}:${idx}`,
              group: "章节",
              title: ch.title,
              subtitle: note.title,
              badge: ch.time !== undefined ? clock(ch.time) : undefined,
              href: itemHref(note.id, "report", ch.time),
            });
          }
        }
      }
      if (terms.length && note.nodes) {
        for (const [idx, node] of note.nodes.entries()) {
          if (matches(`${node.label} ${node.summary ?? ""} ${node.path}`)) {
            results.push({
              id: `node:${note.id}:${idx}`,
              group: "导图",
              title: node.label,
              subtitle: `${note.title} · ${node.path}`,
              badge: node.time !== undefined ? clock(node.time) : undefined,
              href: itemHref(note.id, "mindmap", node.time),
            });
          }
        }
      }
    }

    for (const word of vocabulary) {
      if (!word.noteId) continue;
      if (!terms.length || matches(`${word.headword} ${word.word} ${word.meaning} ${word.contextText ?? ""}`)) {
        results.push({
          id: `vocab:${word.key}`,
          group: "生词",
          title: word.headword,
          subtitle: `${word.meaning.split("\n")[0]} · 《${word.noteTitle ?? ""}》`,
          badge: word.time !== undefined ? clock(word.time) : undefined,
          href: itemHref(word.noteId, "subtitles", word.time),
        });
      }
    }

    return results.slice(0, 24);
  }, [notes, query, vocabulary]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  if (!open) return null;

  const commit = (hit?: Hit) => {
    if (!hit) return;
    onClose();
    location.assign(hit.href);
  };

  return createPortal(
    <div className="modal-scrim" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmd-palette" role="dialog" aria-modal="true" aria-label="全局检索">
        <div className="cmd-head">
          <span className="cmd-icon">{icons.search}</span>
          <input
            ref={input}
            type="search"
            className="cmd-input"
            aria-label="检索笔记、章节、导图概念或生词"
            placeholder="检索笔记、章节时间、导图节点或生词…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => (hits.length ? (i + 1) % hits.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => (hits.length ? (i - 1 + hits.length) % hits.length : 0));
              } else if (e.key === "Enter" && hits[active]) {
                e.preventDefault();
                commit(hits[active]);
              }
            }}
          />
          <kbd className="cmd-kbd">ESC</kbd>
        </div>
        <div className="cmd-body">
          {hits.length === 0 ? (
            <p className="cmd-empty">未找到匹配内容</p>
          ) : (
            <ul className="cmd-list" role="listbox" aria-label="检索结果">
              {hits.map((hit, idx) => (
                <li key={hit.id} role="option" aria-selected={idx === active}>
                  <a
                    href={hit.href}
                    className="cmd-item"
                    data-active={idx === active || undefined}
                    onMouseEnter={() => setActive(idx)}
                    onClick={(e) => {
                      e.preventDefault();
                      commit(hit);
                    }}
                  >
                    <span className="cmd-tag">{hit.group}</span>
                    <span className="cmd-main">
                      <span className="cmd-title">{hit.title}</span>
                      <span className="cmd-sub">{hit.subtitle}</span>
                    </span>
                    {hit.badge && <span className="cmd-time">{hit.badge}</span>}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
