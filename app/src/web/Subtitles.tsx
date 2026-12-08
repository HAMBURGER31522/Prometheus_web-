import "../features/subtitle/subtitle.css";
import { type CSSProperties, useState } from "react";

import { SubtitleRows } from "../features/subtitle/SubtitleRows";
import { clock, videoMoment } from "../shared/format";
import { icons } from "../shared/icons";
import { ReaderTools, ZoomControls, useZoom } from "../shared/ReaderTools";
import { ScrollArea } from "../shared/ScrollArea";
import type { Segment } from "../shared/types";
import { itemHref, type Note, useResource } from "./content";
import { LoadFailure } from "./LoadFailure";
import { useWordLookup } from "./WordLookup";

export default function Subtitles({
  note,
  at,
  requestedRaw = false,
  companion = false,
}: {
  note: Note;
  at?: number;
  requestedRaw?: boolean;
  companion?: boolean;
}) {
  const raw = Boolean(requestedRaw && note.resources.raw);
  const [showZh, setShowZh] = useState(true);
  const fixed = useResource<Segment[]>(note.resources.subtitles, "json");
  const original = useResource<Segment[]>(raw ? note.resources.raw : undefined, "json");
  const data = raw ? original : fixed;
  const plain = useResource<string>(note.resources.subtitles ? undefined : note.resources.txt, "text");
  const { zoom } = useZoom();
  const { word, popup } = useWordLookup({ noteId: note.id, noteTitle: note.title });
  const translated = data.data?.some((segment) => segment.zh) ?? false;
  const txt = raw ? note.resources.rawTxt : note.resources.txt;
  const srt = raw ? note.resources.rawSrt : note.resources.srt;
  const matched = data.data && at !== undefined ? findSubtitle(data.data, at) : undefined;
  const targeted = !companion ? matched : undefined;

  return (
    <div className={`subtitles web-subtitles${companion ? " is-companion" : ""}`} style={{ "--reader-zoom": zoom } as CSSProperties}>
      {!companion && <ReaderTools><ZoomControls shortcuts={false} /></ReaderTools>}
      <div className="subtitle-bar">
        <div className="web-sub-options">
          {translated && <Toggle name="译文" checked={showZh} change={() => setShowZh(!showZh)} />}
          {!companion && note.resources.raw && (
            <Toggle
              name="原始识别"
              checked={raw}
              change={() => location.replace(itemHref(note.id, "subtitles", at, !raw))}
            />
          )}
          {!companion && data.data && at !== undefined && !matched && (
            <span className="web-sub-position" role="status">这个时间没有字幕</span>
          )}
        </div>
        <div className="web-sub-download">
          {srt && <a className="btn small quiet" href={srt} download>下载 SRT</a>}
          {txt && <a className="btn small quiet" href={txt} download>下载 TXT</a>}
        </div>
      </div>
      {data.error || plain.error ? (
        <LoadFailure label={raw ? "原始字幕" : "字幕"} retry={data.error ? data.retry : plain.retry} />
      ) : data.data ? (
        <SubtitleRows
          rows={data.data}
          showZh={showZh}
          word={word}
          current={targeted && at !== undefined ? { index: targeted.index, time: at } : undefined}
          followIndex={companion && matched ? matched.index : undefined}
          currentActions={targeted && at !== undefined ? (segment) => (
            <SubtitleExcerpt
              key={`${raw}-${segment.start}-${showZh}`}
              note={note}
              segment={segment}
              at={at}
              exact={targeted.exact}
              raw={raw}
              showZh={showZh}
              companion={companion}
            />
          ) : undefined}
          time={(seconds) => {
            const url = videoMoment(note.source, seconds);
            return url
              ? <a className="subtitle-time" href={url} target="_blank" rel="noreferrer">{clock(seconds)}</a>
              : <span className="subtitle-time">{clock(seconds)}</span>;
          }}
        />
      ) : plain.data !== undefined ? (
        <ScrollArea className="web-sub-plain"><pre>{plain.data}</pre></ScrollArea>
      ) : (
        <p className="empty" role="status">正在加载字幕…</p>
      )}
      {popup}
    </div>
  );
}

function findSubtitle(rows: Segment[], at: number): { index: number; exact: boolean } | undefined {
  let closest = -1;
  let distance = Infinity;
  let start = Infinity;
  let end = -Infinity;
  for (const [index, row] of rows.entries()) {
    if (row.start <= at && at < row.end) return { index, exact: true };
    start = Math.min(start, row.start);
    end = Math.max(end, row.end);
    const gap = Math.max(row.start - at, at - row.end);
    if (gap <= distance) {
      closest = index;
      distance = gap;
    }
  }
  return start <= at && at < end && closest >= 0 ? { index: closest, exact: false } : undefined;
}

function SubtitleExcerpt({
  note,
  segment,
  at,
  exact,
  raw,
  showZh,
  companion,
}: {
  note: Note;
  segment: Segment;
  at: number;
  exact: boolean;
  raw: boolean;
  showZh: boolean;
  companion: boolean;
}) {
  const [copy, setCopy] = useState<"copied" | "manual">();
  const source = videoMoment(note.source, segment.start);
  const reader = new URL(itemHref(note.id, "subtitles", segment.start, raw), location.origin);
  const text = [
    `${raw ? "原始识别" : "字幕"}：${segment.text}`,
    ...(showZh && segment.zh ? [`译文：${segment.zh}`] : []),
    "",
    `《${note.title}》 ${clock(segment.start)}`,
    `阅读：${reader.href}`,
    ...(note.source ? [`来源：${source ?? note.source}`] : []),
  ].join("\n");

  return (
    <div className="web-sub-excerpt">
      <div className="web-sub-excerpt-actions">
        <span className="web-sub-position">{exact ? "当前段" : "邻近段"}</span>
        <button
          className="btn quiet small"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopy("copied");
            } catch {
              setCopy("manual");
            }
          }}
        >
          复制摘录
        </button>
        {!companion && note.resources.report && (
          <a className="btn quiet small" href={itemHref(note.id, "report", at)}>回到精读</a>
        )}
        {source && (
          <a className="btn quiet small" href={source} target="_blank" rel="noreferrer" aria-label="到原视频核对">
            原视频 ↗
          </a>
        )}
        {!companion && (
          <button
            type="button"
            className="btn quiet small icon-sq web-sub-dismiss"
            aria-label="取消字幕定位"
            title="取消当前时间定位"
            onClick={() => location.replace(itemHref(note.id, "subtitles", undefined, raw))}
          >
            {icons.close}
          </button>
        )}
        {copy && <span role="status">{copy === "copied" ? "已复制" : "请选择下方摘录复制"}</span>}
      </div>
      {copy === "manual" && (
        <textarea aria-label="摘录文字" value={text} readOnly rows={4} onFocus={(event) => event.currentTarget.select()} />
      )}
    </div>
  );
}

function Toggle({ name, checked, change }: { name: string; checked: boolean; change: () => void }) {
  return (
    <button
      type="button"
      className="btn quiet small web-sub-toggle"
      aria-label={name}
      role="switch"
      aria-checked={checked}
      onClick={change}
    >
      <span className="switch" data-checked={checked} aria-hidden="true" />
      {name}
    </button>
  );
}
