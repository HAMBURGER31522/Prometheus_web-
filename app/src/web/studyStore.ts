import { useSyncExternalStore } from "react";

export type PaperMode = "alabaster" | "sepia" | "night";

export interface SavedWord {
  key: string;
  word: string;
  headword: string;
  phonetic?: string;
  meaning: string;
  dictionaryName: string;
  contextText?: string;
  contextZh?: string;
  noteId?: string;
  noteTitle?: string;
  time?: number;
  savedAt: string;
}

export interface ReadingResume {
  noteId: string;
  noteTitle: string;
  view: "report" | "mindmap" | "subtitles";
  seconds?: number;
  chapterTitle?: string;
  updatedAt: string;
}

const VOCAB_KEY = "prometheus.vocabulary.v1";
const RESUME_KEY = "prometheus.resume.v1";
const PAPER_KEY = "prometheus.paper.v1";
const SPLIT_KEY = "prometheus.companion.ratio.v3";

export const DEFAULT_SPLIT_RATIO = 0.58;
const MIN_SPLIT_RATIO = 0.32;
const MAX_SPLIT_RATIO = 0.72;

const listeners = new Set<() => void>();
let vocabCache: SavedWord[] | undefined;
let resumeCache: ReadingResume | null | undefined;
let paperCache: PaperMode | undefined;
let splitCache: number | undefined;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Number(ratio.toFixed(3))));
}

export function normalizeVocabKey(word: string) {
  return word.trim().toLowerCase().replaceAll("’", "'");
}

export function getVocabulary(): SavedWord[] {
  if (vocabCache) return vocabCache;
  const raw = safeGet(VOCAB_KEY);
  if (!raw) {
    vocabCache = [];
    return vocabCache;
  }
  try {
    const parsed = JSON.parse(raw);
    vocabCache = Array.isArray(parsed)
      ? parsed.filter((row) => row && typeof row.key === "string" && typeof row.headword === "string")
      : [];
  } catch {
    vocabCache = [];
  }
  return vocabCache;
}

export function isWordStarred(word: string): boolean {
  const key = normalizeVocabKey(word);
  return getVocabulary().some((item) => item.key === key);
}

export function toggleVocabularyWord(entry: Omit<SavedWord, "key" | "savedAt">): boolean {
  const key = normalizeVocabKey(entry.headword || entry.word);
  const current = getVocabulary();
  const exists = current.some((item) => item.key === key);
  const next = exists
    ? current.filter((item) => item.key !== key)
    : [{ ...entry, key, savedAt: new Date().toISOString() }, ...current].slice(0, 500);
  vocabCache = next;
  safeSet(VOCAB_KEY, JSON.stringify(next));
  emit();
  return !exists;
}

export function removeVocabularyWord(key: string) {
  const next = getVocabulary().filter((item) => item.key !== key);
  vocabCache = next;
  safeSet(VOCAB_KEY, JSON.stringify(next));
  emit();
}

export function clearVocabulary() {
  vocabCache = [];
  safeSet(VOCAB_KEY, null);
  emit();
}

export function formatVocabularyMarkdown(items: SavedWord[], origin = ""): string {
  const lines = ["# Prometheus 生词本", ""];
  for (const item of items) {
    const ipa = item.phonetic ? ` \`${item.phonetic}\`` : "";
    lines.push(`## ${item.headword}${ipa}`);
    lines.push("", item.meaning.split("\n").slice(0, 3).join(" / "));
    if (item.contextText) {
      lines.push("", `> ${item.contextText}`);
      if (item.contextZh) lines.push(`> ${item.contextZh}`);
    }
    if (item.noteTitle && item.noteId) {
      const timeQuery = item.time !== undefined ? `?t=${Math.floor(item.time)}` : "";
      const link = `${origin}/#/items/${item.noteId}/subtitles${timeQuery}`;
      lines.push("", `- 出处：[《${item.noteTitle}》](${link})`);
    }
    lines.push("");
  }
  return `${lines.join("\n").trim()}\n`;
}

export function formatVocabularyAnkiTsv(items: SavedWord[]): string {
  const clean = (value = "") => value.replace(/[\t\r\n]+/g, " ").trim();
  return items.map((item) => [
    clean(item.headword),
    clean(item.phonetic),
    clean(item.meaning),
    clean(item.contextText),
    clean(item.contextZh),
    clean(item.noteTitle),
  ].join("\t")).join("\n") + (items.length ? "\n" : "");
}

export function useVocabulary() {
  return useSyncExternalStore(subscribe, getVocabulary, () => []);
}

export function getReadingResume(): ReadingResume | null {
  if (resumeCache !== undefined) return resumeCache ?? null;
  const raw = safeGet(RESUME_KEY);
  if (!raw) {
    resumeCache = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    resumeCache = parsed && typeof parsed.noteId === "string" && typeof parsed.noteTitle === "string" ? parsed : null;
  } catch {
    resumeCache = null;
  }
  return resumeCache ?? null;
}

export function saveReadingResume(next: Omit<ReadingResume, "updatedAt">) {
  const value: ReadingResume = { ...next, updatedAt: new Date().toISOString() };
  resumeCache = value;
  safeSet(RESUME_KEY, JSON.stringify(value));
  emit();
}

export function clearReadingResume() {
  resumeCache = null;
  safeSet(RESUME_KEY, null);
  emit();
}

export function useReadingResume() {
  return useSyncExternalStore(subscribe, getReadingResume, () => null);
}

export function getPaperMode(): PaperMode {
  if (paperCache) return paperCache;
  const raw = safeGet(PAPER_KEY);
  paperCache = raw === "sepia" || raw === "night" ? raw : "alabaster";
  return paperCache;
}

export function applyPaperMode(mode: PaperMode) {
  paperCache = mode;
  safeSet(PAPER_KEY, mode);
  if (typeof document !== "undefined") {
    if (mode === "alabaster") delete document.documentElement.dataset.paper;
    else document.documentElement.dataset.paper = mode;
  }
  emit();
}

export function usePaperMode(): [PaperMode, (mode: PaperMode) => void] {
  const mode = useSyncExternalStore(subscribe, getPaperMode, () => "alabaster" as PaperMode);
  return [mode, applyPaperMode];
}

export function getSplitRatio(): number {
  if (splitCache !== undefined) return splitCache;
  const raw = safeGet(SPLIT_KEY);
  splitCache = raw ? clampSplitRatio(Number(raw)) : DEFAULT_SPLIT_RATIO;
  return splitCache;
}

export function setSplitRatio(next: number) {
  splitCache = clampSplitRatio(next);
  safeSet(SPLIT_KEY, String(splitCache));
  emit();
}

export function useSplitRatio(): [number, (next: number) => void] {
  const ratio = useSyncExternalStore(subscribe, getSplitRatio, () => DEFAULT_SPLIT_RATIO);
  return [ratio, setSplitRatio];
}

export function resetStudyStoreForTests() {
  vocabCache = undefined;
  resumeCache = undefined;
  paperCache = undefined;
  splitCache = undefined;
  if (typeof document !== "undefined") {
    delete document.documentElement.dataset.paper;
  }
}
