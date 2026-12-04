import { useEffect, useRef, useState } from "react";

import { DICTIONARIES } from "../features/subtitle/words";
import { type DictionaryInfo, importDictionary, listDictionaries, lookupDictionary, removeDictionary } from "./dictionaryPacks";

const ONLINE = ":online";
const LABEL: Record<DictionaryInfo["language"], string> = {
  "en-zh": "英汉双解",
  "en-en": "英英",
  "zh-en": "汉英",
  "zh-zh": "汉语",
};

type Result = { dictionary: DictionaryInfo; word: string; entry: Awaited<ReturnType<typeof lookupDictionary>> };

export function DictionaryLookup({ word, preference, select }: {
  word: string;
  preference: string;
  select: (dictionary: string) => void;
}) {
  const [packs, setPacks] = useState<DictionaryInfo[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const current = preference === ONLINE ? undefined : packs.find((pack) => pack.id === preference) ?? packs[0];
  const activeResult = result?.dictionary === current && result?.word === word ? result : null;

  useEffect(() => {
    let active = true;
    listDictionaries().then((items) => { if (active) setPacks(items); }).catch(() => {
      if (active) setError("当前浏览器无法打开本地词典。");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!current) return;
    let active = true;
    lookupDictionary(current.id, word).then((entry) => {
      if (active) setResult({ dictionary: current, word, entry });
    }).catch(() => {
      if (active) {
        setResult({ dictionary: current, word, entry: undefined });
        setError("无法读取该词条，请重试或切换词典。");
      }
    });
    return () => { active = false; };
  }, [current, word]);

  async function addPack(value: File) {
    setBusy(true);
    setError("");
    try {
      const info = await importDictionary(value);
      setPacks(await listDictionaries());
      select(info.id);
    } catch (failure) {
      setError(failure instanceof DOMException ? "无法保存词典，请检查浏览器存储权限和可用空间。" :
        failure instanceof Error ? failure.message : "词典导入失败。");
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
      select("");
    } catch {
      setError("无法移除该词典，请重试。");
    } finally {
      setBusy(false);
    }
  }

  return <>
    {current ? <div className="web-lookup-entry" aria-live="polite" aria-label="释义" tabIndex={activeResult?.entry ? 0 : undefined}>
      {activeResult?.entry ? <>
        {activeResult.entry.headword.toLowerCase() !== word.toLowerCase() &&
          <p className="lookup-form">词条 · {activeResult.entry.headword}</p>}
        <p className="web-lookup-definition" lang={current.language === "en-en" ? "en" : undefined}>{activeResult.entry.text}</p>
      </> : <p className="lookup-label">{activeResult ? "此词典未收录该词。" : "正在查词…"}</p>}
    </div> : <div className="lookup-links" aria-label="在线词典">
      {DICTIONARIES.map((dictionary) =>
        <a className="btn quiet" key={dictionary.name} href={dictionary.url(word)} target="_blank" rel="noreferrer">{dictionary.name}</a>)}
    </div>}
    {error && <p className="web-lookup-error" role="alert">{error}</p>}
    <div className="web-lookup-footer">
      <select aria-label="切换词典" value={current?.id ?? ONLINE} disabled={busy} onChange={(event) => {
        setError("");
        select(event.currentTarget.value);
      }}>
        <option value={ONLINE}>在线词典</option>
        {packs.map((pack) => <option key={pack.id} value={pack.id}>{pack.name} · {LABEL[pack.language]}</option>)}
      </select>
      <button className="btn quiet" type="button" disabled={busy} aria-label="导入本地词典"
        onClick={() => file.current?.click()}>{busy ? "处理中" : "导入"}</button>
      {current && <button className="btn quiet" type="button" disabled={busy} aria-label="移除当前词典"
        onClick={() => void removePack(current.id)}>移除</button>}
      <input type="file" accept=".json,application/json" ref={file} hidden aria-label="选择词典 JSON 文件"
        onChange={(event) => {
          const value = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (value && !busy) void addPack(value);
        }} />
    </div>
  </>;
}
