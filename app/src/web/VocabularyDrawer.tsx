import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { clock } from "../shared/format";
import { icons } from "../shared/icons";
import { itemHref } from "./content";
import {
  clearVocabulary, formatVocabularyAnkiTsv, formatVocabularyMarkdown, removeVocabularyWord, useVocabulary,
} from "./studyStore";

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function VocabularyDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const words = useVocabulary();
  const closeBtn = useRef<HTMLButtonElement>(null);
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => closeBtn.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="modal-scrim drawer-scrim" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="studio-drawer" role="dialog" aria-modal="true" aria-label="生词本">
        <header className="studio-drawer-head">
          <div>
            <h2>生词本</h2>
            <span className="studio-drawer-count">{words.length} 词 · 仅存本机</span>
          </div>
          <button ref={closeBtn} type="button" className="btn quiet icon-sq" aria-label="关闭生词本" onClick={onClose}>
            {icons.close}
          </button>
        </header>

        {words.length > 0 && (
          <div className="studio-drawer-toolbar">
            <button
              type="button"
              className="btn small"
              onClick={() => triggerDownload("prometheus-vocabulary.md", formatVocabularyMarkdown(words, location.origin), "text/markdown;charset=utf-8")}
            >
              导出 Markdown
            </button>
            <button
              type="button"
              className="btn small"
              onClick={() => triggerDownload("prometheus-anki.tsv", formatVocabularyAnkiTsv(words), "text/tab-separated-values;charset=utf-8")}
            >
              导出 Anki TSV
            </button>
            <button type="button" className="btn quiet small danger" onClick={clearVocabulary}>
              清空
            </button>
          </div>
        )}

        <div className="studio-drawer-body">
          {words.length === 0 ? (
            <p className="studio-drawer-empty">
              在字幕视图中点击英文单词，按星标即可连同原句和时间码收藏到这里。
            </p>
          ) : (
            <ul className="vocab-list">
              {words.map((item) => (
                <li key={item.key} className="vocab-card">
                  <div className="vocab-card-head">
                    <div className="vocab-word-group">
                      <strong lang="en">{item.headword}</strong>
                      {item.phonetic && <span className="vocab-ipa">{item.phonetic}</span>}
                      {canSpeak && (
                        <button
                          type="button"
                          className="web-lookup-icon-btn"
                          aria-label={`朗读 ${item.headword}`}
                          onClick={() => {
                            try {
                              window.speechSynthesis.cancel();
                              const u = new SpeechSynthesisUtterance(item.headword);
                              u.lang = "en-US";
                              window.speechSynthesis.speak(u);
                            } catch {
                              /* ignore */
                            }
                          }}
                        >
                          {icons.speaker}
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn quiet small"
                      aria-label={`移除 ${item.headword}`}
                      onClick={() => removeVocabularyWord(item.key)}
                    >
                      移除
                    </button>
                  </div>
                  <p className="vocab-meaning">{item.meaning.split("\n").slice(0, 2).join(" · ")}</p>
                  {item.contextText && (
                    <blockquote className="vocab-quote">
                      <p lang="en">{item.contextText}</p>
                      {item.contextZh && <p className="vocab-quote-zh">{item.contextZh}</p>}
                    </blockquote>
                  )}
                  {item.noteId && (
                    <div className="vocab-meta">
                      <a
                        href={itemHref(item.noteId, "subtitles", item.time)}
                        onClick={onClose}
                      >
                        《{item.noteTitle}》 {item.time !== undefined ? clock(item.time) : ""} ↗
                      </a>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
