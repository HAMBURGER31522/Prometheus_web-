const MAX_PACK_BYTES = 15 * 1024 * 1024;
const LANGUAGES = ["en-zh", "en-en", "zh-en", "zh-zh"] as const;

export type DictionaryLanguage = typeof LANGUAGES[number];

export type DictionaryInfo = {
  id: string;
  name: string;
  language: DictionaryLanguage;
};
export type BuiltInDictionary = DictionaryInfo & {
  url?: string;
  shardBase?: string;
};
export type DictionaryEntry = { headword: string; text: string; phonetic?: string };
type StoredEntry = DictionaryEntry & { dictionary: string; word: string };

export interface SenseExample {
  en: string;
  zh?: string;
}

export interface SenseItem {
  index?: string;
  pos?: string;
  primary: string;
  secondary?: string;
  examples: SenseExample[];
}

export interface ParsedDefinition {
  headerPos?: string;
  senses: SenseItem[];
}

const IRREGULARS: Record<string, string> = {
  went: "go", gone: "go", goes: "go",
  paid: "pay", pays: "pay",
  made: "make", taken: "take", took: "take",
  came: "come", seen: "see", saw: "see",
  gave: "give", given: "give",
  knew: "know", known: "know",
  thought: "think", bought: "buy", brought: "bring",
  taught: "teach", caught: "catch",
  wrote: "write", written: "write",
  spoke: "speak", spoken: "speak",
  broke: "break", broken: "break",
  chose: "choose", chosen: "choose",
  fell: "fall", fallen: "fall",
  felt: "feel", kept: "keep", left: "leave", leaves: "leave",
  lost: "lose", meant: "mean", met: "meet",
  ran: "run", said: "say",
  sent: "send", spent: "spend", stood: "stand",
  told: "tell", understood: "understand",
  won: "win", held: "hold", built: "build",
  found: "find", heard: "hear", led: "lead",
  read: "read", sat: "sit",
  children: "child", men: "man", women: "woman",
  people: "person", feet: "foot", teeth: "tooth", mice: "mouse",
  analyses: "analysis", criteria: "criterion", phenomena: "phenomenon",
  indices: "index", matrices: "matrix",
  was: "be", were: "be", been: "be", am: "be", is: "be", are: "be",
  had: "have", has: "have", did: "do", does: "do",
};

const SUFFIX_RULES: Array<[string, string]> = [
  ["ies", "y"],
  ["ied", "y"],
  ["ying", "ie"],
  ["ves", "f"],
  ["ves", "fe"],
  ["ing", ""],
  ["ing", "e"],
  ["ed", ""],
  ["ed", "e"],
  ["es", ""],
  ["s", ""],
  ["er", ""],
  ["er", "e"],
  ["est", ""],
  ["est", "e"],
];

export function normalizeWord(word: string) {
  return word.trim().toLowerCase().replaceAll("’", "'");
}

export function shardBucket(word: string): string {
  const norm = normalizeWord(word);
  if (norm && norm[0] >= "a" && norm[0] <= "z") return norm[0];
  return "_misc";
}

export function wordCandidates(rawWord: string): string[] {
  const base = normalizeWord(rawWord);
  if (!base) return [];
  const seen = new Set<string>([base]);
  const add = (candidate: string) => {
    if (candidate && candidate.length >= 2) seen.add(candidate);
  };
  if (IRREGULARS[base]) add(IRREGULARS[base]);
  if (/^[a-z]+(?:['-][a-z]+)*$/.test(base)) {
    for (const [suffix, replacement] of SUFFIX_RULES) {
      if (base.endsWith(suffix) && base.length - suffix.length >= 2) {
        const stem = base.slice(0, -suffix.length) + replacement;
        add(stem);
        if (!replacement && stem.length >= 3 && stem.at(-1) === stem.at(-2)) {
          add(stem.slice(0, -1));
        }
      }
    }
  }
  return [...seen];
}

const POS_LINE_RE = /^(n|v|vt|vi|adj|adv|prep|conj|pron|int|interj|num|art|aux|modal|det|pl|abbr|phr)\.\s+(.+)$/i;
const DOMAIN_LINE_RE = /^\[([^\]]{1,8})\]\s+(.+)$/;
const POS_ONLY_RE = /^(noun|verb|adjective|adverb|preposition|conjunction|pronoun|determiner|exclamation|interjection|number)(?:\s*[,/·]\s*(noun|verb|adjective|adverb|preposition|conjunction|pronoun|determiner))*$/i;

export function parseDefinitionBlocks(text: string): ParsedDefinition {
  const blocks = text.split(/\n[ \t]*\n/).map((part) => part.trim()).filter(Boolean);
  if (blocks.length === 0) return { senses: [] };

  let headerPos: string | undefined;
  let startIndex = 0;
  if (blocks.length > 1 && POS_ONLY_RE.test(blocks[0])) {
    headerPos = blocks[0];
    startIndex = 1;
  }

  const senses: SenseItem[] = [];
  for (const block of blocks.slice(startIndex)) {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    if (!lines.length) continue;

    const numbered = /^(\d+)\.\s+(.+)$/.exec(lines[0]);
    if (numbered) {
      const examples: SenseExample[] = [];
      let secondary: string | undefined;
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith("例句 ")) {
          const exEn = line.slice(3).trim();
          const next = lines[i + 1];
          const hasZhPair = next && !next.startsWith("例句 ") && /[\u4e00-\u9fff]/.test(next);
          examples.push({ en: exEn, ...(hasZhPair ? { zh: next } : {}) });
          if (hasZhPair) i++;
        } else if (!secondary) {
          secondary = line;
        } else {
          examples.push({ en: line });
        }
      }
      senses.push({ index: numbered[1], primary: numbered[2], secondary, examples });
      continue;
    }

    const allTaggedLines = lines.every((line) => POS_LINE_RE.test(line) || DOMAIN_LINE_RE.test(line));
    if (allTaggedLines) {
      for (const line of lines) {
        const posMatch = POS_LINE_RE.exec(line);
        if (posMatch) {
          senses.push({ pos: `${posMatch[1].toLowerCase()}.`, primary: posMatch[2], examples: [] });
        } else {
          const domMatch = DOMAIN_LINE_RE.exec(line)!;
          senses.push({ pos: domMatch[1], primary: domMatch[2], examples: [] });
        }
      }
      continue;
    }

    const firstPos = POS_LINE_RE.exec(lines[0]);
    const examples: SenseExample[] = [];
    for (const detail of lines.slice(1)) {
      examples.push({ en: detail });
    }
    if (firstPos) {
      senses.push({ pos: `${firstPos[1].toLowerCase()}.`, primary: firstPos[2], examples });
    } else {
      senses.push({ primary: lines[0], examples });
    }
  }

  return { headerPos, senses };
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function invalidPack(): never {
  throw new Error("无法识别这个词典包，请选择 Prometheus 词典 JSON 文件。");
}

let manifest: Promise<BuiltInDictionary[]> | undefined;
const builtInPacks = new Map<string, Promise<Record<string, DictionaryEntry>>>();

export function isBuiltInDictionary(source: DictionaryInfo | BuiltInDictionary): source is BuiltInDictionary {
  return (
    ("url" in source && typeof source.url === "string" && source.url.length > 0) ||
    ("shardBase" in source && typeof source.shardBase === "string" && source.shardBase.length > 0)
  );
}

export function listBuiltInDictionaries() {
  if (manifest) return manifest;
  manifest = fetch("/dictionaries/index.json").then(async (response) => {
    if (response.status === 404) return [];
    if (!response.ok) throw new Error("词典目录暂时不可用。");
    const index = await response.json();
    if (!record(index) || index.version !== 1 || !Array.isArray(index.dictionaries)) throw new Error("词典目录无效。");
    return index.dictionaries.filter((item): item is BuiltInDictionary => {
      if (!record(item) || typeof item.id !== "string" || typeof item.name !== "string") return false;
      if (!LANGUAGES.some((language) => item.language === language)) return false;
      const validUrl = typeof item.url === "string" && /^\/dictionaries\/[a-z0-9][a-z0-9-]*\.json$/.test(item.url);
      const validShard = typeof item.shardBase === "string" && /^\/dictionaries\/[a-z0-9][a-z0-9-]*$/.test(item.shardBase);
      return validUrl || validShard;
    });
  }).catch((error: unknown) => {
    manifest = undefined;
    throw error;
  });
  return manifest;
}

function fetchEntriesJson(url: string, expectedId: string, allow404Empty = false): Promise<Record<string, DictionaryEntry>> {
  let loading = builtInPacks.get(url);
  if (!loading) {
    loading = fetch(url).then(async (response) => {
      if (allow404Empty && response.status === 404) return {};
      if (!response.ok) throw new Error("词典暂时不可用。");
      const pack = await response.json();
      if (!record(pack) || pack.version !== 1 || pack.id !== expectedId || !record(pack.entries)) {
        throw new Error("词典文件无效。");
      }
      return pack.entries as Record<string, DictionaryEntry>;
    }).catch((error: unknown) => {
      builtInPacks.delete(url);
      throw error;
    });
    builtInPacks.set(url, loading);
  }
  return loading;
}

export async function lookupBuiltInDictionary(dictionary: BuiltInDictionary, word: string): Promise<DictionaryEntry | undefined> {
  const candidates = wordCandidates(word);
  if (!candidates.length) return undefined;

  if (dictionary.shardBase) {
    for (const key of candidates) {
      const bucket = shardBucket(key);
      const shardUrl = `${dictionary.shardBase}/${bucket}.json`;
      const entries = await fetchEntriesJson(shardUrl, dictionary.id, true);
      if (Object.hasOwn(entries, key)) return entries[key];
    }
    return undefined;
  }

  if (dictionary.url) {
    const entries = await fetchEntriesJson(dictionary.url, dictionary.id, false);
    for (const key of candidates) {
      if (Object.hasOwn(entries, key)) return entries[key];
    }
  }
  return undefined;
}

export function resetBuiltInDictionaryCacheForTests() {
  manifest = undefined;
  builtInPacks.clear();
}

function request<T>(operation: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  if (database) return database;
  const opening = indexedDB.open("prometheus-dictionaries", 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore("dictionaries", { keyPath: "id" });
    opening.result.createObjectStore("entries", { keyPath: ["dictionary", "word"] });
  };
  database = request(opening).then((db) => {
    db.onversionchange = () => { db.close(); database = undefined; };
    return db;
  }).catch((error: unknown) => {
    database = undefined;
    throw error;
  });
  return database;
}

function writeTransaction(db: IDBDatabase, write: (transaction: IDBTransaction) => void) {
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(["dictionaries", "entries"], "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    try {
      write(transaction);
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

function deleteEntries(transaction: IDBTransaction, id: string) {
  transaction.objectStore("entries").delete(IDBKeyRange.bound([id], [id, []], true, true));
}

export async function listDictionaries(): Promise<DictionaryInfo[]> {
  const db = await openDatabase();
  const dictionaries = await request(db.transaction("dictionaries").objectStore("dictionaries").getAll());
  return dictionaries.sort((first, second) => first.name.localeCompare(second.name));
}

export async function importDictionary(file: File): Promise<DictionaryInfo> {
  if (file.size > MAX_PACK_BYTES) throw new Error("词典包超过 15 MiB，请缩小选词范围后重新生成。");
  let pack: unknown;
  try {
    pack = JSON.parse(await file.text());
  } catch {
    invalidPack();
  }
  if (!record(pack) || pack.version !== 1) invalidPack();
  const { id, name, language, entries } = pack;
  const supportedLanguage = LANGUAGES.find((option) => option === language);
  if (typeof id !== "string" || id.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
      typeof name !== "string" || !name.trim() || name.length > 100 || !supportedLanguage || !record(entries)) invalidPack();
  const rows: StoredEntry[] = [];
  for (const [word, entry] of Object.entries(entries)) {
    if (!word || word.length > 120 || normalizeWord(word) !== word || !record(entry) ||
        typeof entry.headword !== "string" || !entry.headword.trim() || entry.headword.length > 120 ||
        typeof entry.text !== "string" || !entry.text.trim() || entry.text.length > 12_000) invalidPack();
    const phonetic = typeof entry.phonetic === "string" && entry.phonetic.length <= 160 ? entry.phonetic.trim() : undefined;
    rows.push({ dictionary: id, word, headword: entry.headword, text: entry.text, phonetic });
  }
  if (!rows.length) throw new Error("词典包里没有匹配的词条，请检查选词范围。");
  const info: DictionaryInfo = { id, name: name.trim(), language: supportedLanguage };
  const db = await openDatabase();
  await writeTransaction(db, (transaction) => {
    deleteEntries(transaction, id);
    transaction.objectStore("dictionaries").put(info);
    const store = transaction.objectStore("entries");
    for (const row of rows) store.put(row);
  });
  return info;
}

export async function removeDictionary(id: string) {
  const db = await openDatabase();
  await writeTransaction(db, (transaction) => {
    deleteEntries(transaction, id);
    transaction.objectStore("dictionaries").delete(id);
  });
}

export async function lookupDictionary(id: string, word: string): Promise<DictionaryEntry | undefined> {
  const db = await openDatabase();
  const store = db.transaction("entries").objectStore("entries");
  for (const key of wordCandidates(word)) {
    const found: StoredEntry | undefined = await request(store.get([id, key]));
    if (found) return found;
  }
  return undefined;
}
