import { useVirtualizer } from "@tanstack/react-virtual";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { icons } from "../../shared/icons";
import { ScrollArea } from "../../shared/ScrollArea";
import type { Segment } from "../../shared/types";
import type { WordContext } from "../../web/DictionaryLookup";
import { isForeign, tokenize } from "./words";

type CopyMode = "mono" | "both" | "zh" | "en";

function RowSmartCopy({ segment }: { segment: Segment }) {
  const [copied, setCopied] = useState<CopyMode | null>(null);
  const timer = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const zhText = segment.zh?.trim() ?? "";
  const mainText = segment.text.trim();
  const bilingual = Boolean(mainText && zhText);

  const triggerCopy = async (mode: CopyMode, payload: string) => {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(mode);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(null), 1400);
    } catch {
      /* ignore clipboard denial in restricted contexts */
    }
  };

  if (!bilingual) {
    const done = copied === "mono";
    return (
      <div className="subtitle-copy-rail" data-copied={done || undefined}>
        <button
          type="button"
          className="subtitle-copy-chip"
          data-active={done || undefined}
          aria-label="复制本段字幕"
          onClick={() => void triggerCopy("mono", mainText)}
        >
          {done ? icons.check : icons.copy}
          <span>{done ? "已复制" : "复制"}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="subtitle-copy-rail is-bilingual"
      role="group"
      aria-label="复制本段字幕选项"
      data-copied={Boolean(copied) || undefined}
    >
      <span className="subtitle-copy-icon" aria-hidden="true">{icons.copy}</span>
      <button
        type="button"
        className="subtitle-copy-chip"
        data-active={copied === "both" || undefined}
        onClick={() => void triggerCopy("both", `${mainText}\n${zhText}`)}
      >
        {copied === "both" ? "✓ 已复制" : "中英对照"}
      </button>
      <button
        type="button"
        className="subtitle-copy-chip"
        data-active={copied === "zh" || undefined}
        onClick={() => void triggerCopy("zh", zhText)}
      >
        {copied === "zh" ? "✓ 已复制" : "中文"}
      </button>
      <button
        type="button"
        className="subtitle-copy-chip"
        data-active={copied === "en" || undefined}
        onClick={() => void triggerCopy("en", mainText)}
      >
        {copied === "en" ? "✓ 已复制" : "英文"}
      </button>
    </div>
  );
}

export function SubtitleRows({
  rows,
  showZh,
  time,
  word,
  current,
  currentActions,
  followIndex,
}: {
  rows: Segment[];
  showZh: boolean;
  time: (seconds: number) => ReactNode;
  word: (token: string, text: string, key: number, ctx?: Omit<WordContext, "noteId" | "noteTitle">) => ReactNode;
  current?: { index: number; time: number };
  currentActions?: (segment: Segment) => ReactNode;
  followIndex?: number;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => (showZh ? 84 : 56),
    overscan: 12,
    initialRect: { width: 800, height: 720 },
  });

  const index = current?.index;
  const targetTime = current?.time;
  const scrollTarget = index ?? followIndex;

  useLayoutEffect(() => {
    if (scrollTarget !== undefined && scrollTarget >= 0) {
      virtual.scrollToIndex(scrollTarget, { align: "start" });
    }
  }, [scrollTarget, rows, targetTime, virtual]);

  return (
    <ScrollArea className="subtitle-scroll" ref={scroller}>
      <ul aria-label="字幕" className="subtitle-list" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((row) => {
          const segment = rows[row.index];
          const segCtx = {
            segmentText: segment.text,
            segmentZh: segment.zh,
            time: segment.start,
          };
          const isTargeted = row.index === index;
          const isFollowing = !isTargeted && followIndex !== undefined && row.index === followIndex;

          return (
            <li
              key={row.key}
              data-index={row.index}
              ref={virtual.measureElement}
              className="subtitle-row"
              aria-current={isTargeted || undefined}
              data-following={isFollowing || undefined}
              style={{ transform: `translateY(${row.start}px)` }}
            >
              {time(segment.start)}
              <div className="subtitle-body">
                <span className="subtitle-text">
                  {isForeign(segment.text)
                    ? tokenize(segment.text).map((token, idx) =>
                        token.word ? word(token.word, token.text, idx, segCtx) : token.text,
                      )
                    : segment.text}
                  {showZh && segment.zh && (
                    <span className="subtitle-zh" data-testid="subtitle-zh">
                      {segment.zh}
                    </span>
                  )}
                </span>
                <div className="subtitle-row-foot">
                  {isTargeted ? currentActions?.(segment) : <span />}
                  <RowSmartCopy segment={segment} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </ScrollArea>
  );
}
