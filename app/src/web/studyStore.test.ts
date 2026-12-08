import { beforeEach, describe, expect, it } from "vitest";
import {
  applyPaperMode, clearReadingResume, clearVocabulary, DEFAULT_SPLIT_RATIO,
  formatVocabularyAnkiTsv, formatVocabularyMarkdown, getPaperMode, getReadingResume,
  getSplitRatio, getVocabulary, isWordStarred, resetStudyStoreForTests,
  saveReadingResume, setSplitRatio, toggleVocabularyWord,
} from "./studyStore";

describe("studyStore", () => {
  beforeEach(() => {
    localStorage.clear();
    resetStudyStoreForTests();
  });

  it("toggles vocabulary words and exports Markdown & Anki TSV", () => {
    expect(getVocabulary()).toEqual([]);
    const added = toggleVocabularyWord({
      word: "balances",
      headword: "balance",
      phonetic: "/ˈbæləns/",
      meaning: "n. 余额；差额",
      dictionaryName: "ECDICT 英汉",
      contextText: "A balance is measured at a point in time.",
      contextZh: "余额要在一个时点量。",
      noteId: "three-pockets",
      noteTitle: "三个口袋里的钱如何流动",
      time: 42,
    });
    expect(added).toBe(true);
    expect(isWordStarred("Balance")).toBe(true);
    expect(getVocabulary()).toHaveLength(1);

    const md = formatVocabularyMarkdown(getVocabulary(), "https://example.com");
    expect(md).toContain("## balance `/ˈbæləns/`");
    expect(md).toContain("https://example.com/#/items/three-pockets/subtitles?t=42");

    const tsv = formatVocabularyAnkiTsv(getVocabulary());
    expect(tsv).toContain("balance\t/ˈbæləns/\tn. 余额；差额");

    expect(toggleVocabularyWord({
      word: "balance",
      headword: "balance",
      meaning: "n. 余额",
      dictionaryName: "ECDICT 英汉",
    })).toBe(false);
    expect(getVocabulary()).toEqual([]);
    clearVocabulary();
  });

  it("persists reading resume, paper comfort theme, and split ratio", () => {
    saveReadingResume({
      noteId: "three-pockets",
      noteTitle: "三个口袋里的钱如何流动",
      view: "report",
      seconds: 42,
      chapterTitle: "存量与流量",
    });
    expect(getReadingResume()?.seconds).toBe(42);
    clearReadingResume();
    expect(getReadingResume()).toBeNull();

    applyPaperMode("night");
    expect(getPaperMode()).toBe("night");
    expect(document.documentElement.dataset.paper).toBe("night");
    applyPaperMode("alabaster");
    expect(document.documentElement.dataset.paper).toBeUndefined();

    expect(getSplitRatio()).toBe(DEFAULT_SPLIT_RATIO);
    setSplitRatio(0.95);
    expect(getSplitRatio()).toBe(0.72);
    setSplitRatio(0.15);
    expect(getSplitRatio()).toBe(0.32);
  });
});
