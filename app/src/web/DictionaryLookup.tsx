import { useEffect, useRef, useState } from "react";

import { icons } from "../shared/icons";
import {
  type BuiltInDictionary, type DictionaryEntry, type DictionaryInfo, importDictionary,
  isBuiltInDictionary, listBuiltInDictionaries, listDictionaries, lookupBuiltInDictionary,
  lookupDictionary, parseDefinitionBlocks, removeDictionary,
} from "./dictionaryPacks";
import { isWordStarred, toggleVocabularyWord, useVocabulary } from "./studyStore";
import { useLiquidPill } from "./useLiquidPill";

const SHORT_LABEL: Record<DictionaryInfo["language"], string> = {
  "en-zh": "英汉",
  "en-en": "英英",
  "zh-en": "汉英",
  "zh-zh": "汉语",
};

export interface WordContext {
  noteId?: string;
  noteTitle?: string;
  segmentText?: string;
  segmentZh?: string;
  time?: number;
}

type Source = DictionaryInfo | BuiltInDictionary;
type Result = { sourceKey: string; source: Source; word: string; entry?: DictionaryEntry; failed?: boolean };

function sourceKey(source: Source) {
  return isBuiltInDictionary(source) ? `builtin:${source.id}` : source.id;
}

function pillTitle(source: Source) {
  if (isBuiltInDictionary(source)) {
    if (source.id === "oxford-10" || source.id === "longman-6" || source.id === "collins-cobuild") {
      return source.name;
    }
    return source.language === "en-zh" ? "英汉双解" : source.language === "en-en" ? "英英释义" : source.name;
  }
  return source.name;
}

function StructuredDefinition({ text }: { text: string }) {
  const { headerPos, senses } = parseDefinitionBlocks(text);
  return (
    <>
      {headerPos && <span className="web-lookup-pos-header">{headerPos}</span>}
      {senses.map((sense, idx) => (
        <section className="web-lookup-sense" key={idx}>
          {(sense.index || sense.pos) && (
            <span className="web-lookup-badge">{sense.pos || sense.index}</span>
          )}
          <div className="web-lookup-sense-body">
            <p className="web-lookup-meaning">{sense.primary}</p>
            {sense.secondary && <p className="web-lookup-gloss">{sense.secondary}</p>}
            {sense.examples.map((ex, exIdx) => (
              <div className="web-lookup-example" key={exIdx}>
                <p className="web-lookup-example-en">{ex.en}</p>
                {ex.zh && <p className="web-lookup-example-zh">{ex.zh}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

export function DictionaryLookup({ word, context, preference, select, close }: {
  word: string;
  context?: WordContext;
  preference: string;
  select: (dictionary: string) => void;
  close: () => void;
}) {
  const [builtIn, setBuiltIn] = useState<BuiltInDictionary[]>([]);
  const [packs, setPacks] = useState<DictionaryInfo[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [displayed, setDisplayed] = useState<Result | null>(null);
  const [switching, setSwitching] = useState(false);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [manage, setManage] = useState(false);
  const [retry, setRetry] = useState(0);
  const [reload, setReload] = useState(0);
  const [packRevision, setPackRevision] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const tabBar = useRef<HTMLDivElement>(null);
  const tabThumb = useRef<HTMLSpanElement>(null);

  useVocabulary();

  const sources = [...builtIn, ...packs];
  const currentIndex = Math.max(0, sources.findIndex((source) => sourceKey(source) === preference));
  const current = sources[currentIndex];
  const currentKey = current ? sourceKey(current) : "";

  const sameWord = displayed?.word === word ? displayed : null;
  const entry = sameWord?.entry;
  const lemma = entry?.headword || word;
  const differentForm = lemma.toLowerCase() !== word.toLowerCase();
  const starred = isWordStarred(lemma);
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    let mounted = true;
    listBuiltInDictionaries().then((items) => {
      if (mounted) setBuiltIn(items);
    }).catch(() => {
      if (mounted) setError("内置词典暂时无法读取。");
    }).finally(() => {
      if (mounted) setLoadingList(false);
    });
    listDictionaries().then((items) => {
      if (mounted) setPacks(items);
    }).catch(() => {
      /* IndexedDB unavailable in restricted environments; sharded built-in packs remain active. */
    });
    return () => { mounted = false; };
  }, [reload]);

  useEffect(() => {
    if (!current) return;
    let mounted = true;
    setSwitching(true);
    const key = sourceKey(current);
    const query = isBuiltInDictionary(current)
      ? lookupBuiltInDictionary(current, word)
      : lookupDictionary(current.id, word);
    query.then((resolved) => {
      if (!mounted) return;
      setDisplayed({ sourceKey: key, source: current, word, entry: resolved });
      setSwitching(false);
    }).catch(() => {
      if (!mounted) return;
      setDisplayed({ sourceKey: key, source: current, word, failed: true });
      setSwitching(false);
    });
    return () => { mounted = false; };
  }, [currentKey, word, retry, packRevision]);

  useLiquidPill(tabBar, tabThumb, '[aria-selected="true"]', [currentKey, sources.length]);

  function switchSource(nextSource: Source) {
    const nextKey = sourceKey(nextSource);
    if (nextKey === currentKey) return;
    const nextIdx = sources.findIndex((s) => sourceKey(s) === nextKey);
    setDirection(nextIdx >= currentIndex ? 1 : -1);
    setError("");
    select(nextKey);
  }

  async function addPack(value: File) {
    setBusy(true);
    setError("");
    try {
      const info = await importDictionary(value);
      const updated = await listDictionaries();
      setPacks(updated);
      setPackRevision((rev) => rev + 1);
      setDirection(1);
      select(info.id);
      setManage(false);
    } catch (failure) {
      setError(
        failure instanceof DOMException
          ? "无法保存词典，请检查浏览器存储空间。"
          : failure instanceof Error ? failure.message : "词典导入失败。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function removePack(id: string) {
    setBusy(true);
    setError("");
    try {
      await removeDictionary(id);
      setPacks(await listDictionaries());
      setDirection(-1);
      select("");
      setManage(false);
    } catch {
      setError("无法移除词典，请重试。");
    } finally {
      setBusy(false);
    }
  }

  function speakWord() {
    if (!canSpeak) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(lemma);
      utterance.lang = "en-US";
      utterance.rate = 0.95;
      window.speechSynthesis.speak(utterance);
    } catch {
      /* Ignore speech synthesis failures on headless browsers */
    }
  }

  return (
    <>
      <div className="lookup-head web-lookup-head">
        <div className="web-lookup-headword">
          <div className="web-lookup-title-row">
            <strong lang="en">{lemma}</strong>
            {canSpeak && (
              <button
                type="button"
                className="web-lookup-icon-btn"
                aria-label="朗读单词"
                title="朗读发音"
                onClick={speakWord}
              >
                {icons.speaker}
              </button>
            )}
            {entry && (
              <button
                type="button"
                className="web-lookup-icon-btn web-lookup-star"
                data-starred={starred || undefined}
                aria-label={starred ? "移出生词本" : "加入生词本"}
                aria-pressed={starred}
                title={starred ? "已收藏至生词本" : "收藏至生词本"}
                onClick={() => {
                  toggleVocabularyWord({
                    word,
                    headword: lemma,
                    phonetic: entry.phonetic,
                    meaning: entry.text,
                    dictionaryName: current ? pillTitle(current) : "内置词典",
                    contextText: context?.segmentText,
                    contextZh: context?.segmentZh,
                    noteId: context?.noteId,
                    noteTitle: context?.noteTitle,
                    time: context?.time,
                  });
                }}
              >
                {starred ? icons.starFilled : icons.star}
              </button>
            )}
          </div>
          {(entry?.phonetic || differentForm) && (
            <div className="web-lookup-pronunciation">
              {entry?.phonetic && <span lang="en-fonipa">{entry.phonetic}</span>}
              {differentForm && <span className="web-lookup-form" lang="en">{word}</span>}
            </div>
          )}
        </div>
        <button className="btn quiet web-lookup-close" type="button" aria-label="关闭查词" onClick={close}>
          {icons.close}
        </button>
      </div>

      <div
        className="web-lookup-entry"
        data-switching={switching || undefined}
        style={{ "--switch-dir": direction } as React.CSSProperties}
        aria-label="释义"
        aria-live="polite"
        tabIndex={entry ? 0 : undefined}
      >
        {entry ? (
          <div
            className="web-lookup-definition"
            key={`${word}:${sameWord?.sourceKey ?? ""}`}
            lang={sameWord?.source.language === "en-en" ? "en" : undefined}
          >
            <StructuredDefinition text={entry.text} />
          </div>
        ) : sameWord?.failed ? (
          <div className="web-lookup-message">
            <p>词典暂时无法读取。</p>
            <button type="button" className="btn quiet small" onClick={() => { setDisplayed(null); setRetry(retry + 1); }}>
              重试
            </button>
          </div>
        ) : sameWord && !switching ? (
          <div className="web-lookup-message">
            <p>此词典未收录该词。</p>
          </div>
        ) : current || loadingList ? (
          <div className="web-lookup-skeleton" role="status" aria-label="正在查词" aria-busy="true">
            <span /><span /><span />
          </div>
        ) : (
          <div className="web-lookup-message">
            <p>暂无可用词典。</p>
            <button type="button" className="btn quiet small" onClick={() => { setLoadingList(true); setError(""); setReload(reload + 1); }}>
              重新加载
            </button>
          </div>
        )}
      </div>

      <div className="web-lookup-footer">
        {error && <p className="web-lookup-error" role="alert">{error}</p>}
        {manage && (
          <div className="web-lookup-management" aria-label="词典管理">
            <button
              className="btn quiet small"
              type="button"
              disabled={busy}
              aria-label="导入本地词典"
              onClick={() => file.current?.click()}
            >
              {busy ? "导入中…" : "+ 导入本地词典 (.json)"}
            </button>
            {current && !isBuiltInDictionary(current) && (
              <button
                className="btn quiet small danger"
                type="button"
                disabled={busy}
                aria-label="移除当前词典"
                onClick={() => void removePack(current.id)}
              >
                移除当前词典
              </button>
            )}
          </div>
        )}
        <div className="web-lookup-controls">
          <div
            className="web-lookup-tabs"
            role="tablist"
            aria-label="切换词典"
            ref={tabBar}
            onKeyDown={(event) => {
              if (!sources.length) return;
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                const delta = event.key === "ArrowRight" ? 1 : -1;
                const next = sources[(currentIndex + delta + sources.length) % sources.length];
                switchSource(next);
                requestAnimationFrame(() => {
                  tabBar.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
                });
              }
            }}
          >
            <span className="web-lookup-tab-thumb" ref={tabThumb} aria-hidden="true" />
            {sources.map((source) => {
              const key = sourceKey(source);
              const selected = key === currentKey;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  className="web-lookup-tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  disabled={busy}
                  title={`${source.name} (${SHORT_LABEL[source.language]})`}
                  onClick={() => switchSource(source)}
                >
                  {pillTitle(source)}
                </button>
              );
            })}
          </div>
          <button
            className="btn quiet web-lookup-manage"
            type="button"
            aria-label="管理词典"
            aria-expanded={manage}
            title="导入或移除本地扩展词典包"
            onClick={() => setManage(!manage)}
          >
            {icons.lighting}
          </button>
        </div>
        <input
          type="file"
          accept=".json,application/json"
          ref={file}
          hidden
          aria-label="选择词典 JSON 文件"
          onChange={(event) => {
            const value = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (value && !busy) void addPack(value);
          }}
        />
      </div>
    </>
  );
}
