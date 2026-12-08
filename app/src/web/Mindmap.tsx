import { MindmapCanvas } from "../features/mindmap/MindmapCanvas";
import "../features/mindmap/mindmap.css";
import { clock, videoMoment } from "../shared/format";
import type { MindmapTree } from "../shared/types";
import { type Note, itemHref, useResource } from "./content";
import { LoadFailure } from "./LoadFailure";

export default function Mindmap({
  note,
  at,
  companion = false,
  onPosition,
  onJumpReport,
}: {
  note: Note;
  at?: number;
  companion?: boolean;
  onPosition?: (seconds: number) => void;
  onJumpReport?: (seconds: number) => void;
}) {
  const tree = useResource<MindmapTree>(note.resources.mindmap, "json");
  if (tree.error) return <LoadFailure label="思维导图" retry={tree.retry} />;
  if (!tree.data) return <p className="empty" role="status">正在加载导图…</p>;

  return (
    <MindmapCanvas
      tree={tree.data}
      web
      companion={companion}
      at={at}
      onPosition={onPosition}
      tools={!companion && note.resources.outline && (
        <a className="btn small quiet" href={note.resources.outline} download>
          下载大纲
        </a>
      )}
      links={(seconds) => {
        const source = videoMoment(note.source, seconds);
        return (
          <>
            {note.resources.report && (
              onJumpReport ? (
                <button type="button" className="btn small" onClick={() => onJumpReport(seconds)}>
                  定位章节 {clock(seconds)}
                </button>
              ) : (
                <a className="btn small" href={itemHref(note.id, "report", seconds)}>
                  在精读中查看
                </a>
              )
            )}
            {!companion && note.resources.subtitles && (
              <a className="btn small quiet" href={itemHref(note.id, "subtitles", seconds)}>
                对照字幕
              </a>
            )}
            {source && (
              <a className="btn small quiet" href={source} target="_blank" rel="noreferrer">
                视频 {clock(seconds)} ↗
              </a>
            )}
          </>
        );
      }}
    />
  );
}
