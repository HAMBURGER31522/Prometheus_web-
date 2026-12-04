const MAX_PACK_BYTES = 15 * 1024 * 1024;
const LANGUAGES = ["en-zh", "en-en", "zh-en", "zh-zh"] as const;

export type DictionaryInfo = {
  id: string;
  name: string;
  language: typeof LANGUAGES[number];
};
type Entry = { headword: string; text: string };
type StoredEntry = Entry & { dictionary: string; word: string };

function normalizeWord(word: string) {
  return word.trim().toLowerCase().replaceAll("’", "'");
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function invalidPack(): never {
  throw new Error("无法识别这个词典包，请选择 Prometheus 词典 JSON 文件。");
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
  // Composite keys begin with the dictionary ID. A trailing array sorts above every word string.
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
    rows.push({ dictionary: id, word, headword: entry.headword, text: entry.text });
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

export async function lookupDictionary(id: string, word: string): Promise<Entry | undefined> {
  const db = await openDatabase();
  return request(db.transaction("entries").objectStore("entries").get([id, normalizeWord(word)]));
}
