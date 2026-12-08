import { useCallback } from "react";

import { ReportReader } from "../features/report/ReportReader";
import "../features/report/report.css";
import { itemHref, type Note, useResource } from "./content";
import { LoadFailure } from "./LoadFailure";

export default function Report({
  note,
  at,
  outline = false,
  companion = false,
  onPosition,
  onProgress,
  onOpenSubtitleMoment,
}: {
  note: Note;
  at?: number;
  outline?: boolean;
  companion?: boolean;
  onPosition?: (seconds: number) => void;
  onProgress?: (ratio: number) => void;
  onOpenSubtitleMoment?: (seconds: number) => void;
}) {
  const url = (outline ? note.resources.outlineHtml : note.resources.report)!;
  const report = useResource<string>(url, "text");
  const label = outline ? "导图大纲" : "精读报告";
  const openSubtitle = useCallback((seconds: number) => {
    if (onOpenSubtitleMoment) {
      onOpenSubtitleMoment(seconds);
      return;
    }
    history.replaceState(history.state, "", itemHref(note.id, "report", seconds));
    location.assign(itemHref(note.id, "subtitles", seconds));
  }, [note.id, onOpenSubtitleMoment]);

  if (report.error) return <LoadFailure label={label} retry={report.retry} />;
  if (report.data === undefined) {
    return (
      <div className="web-report-instant-shell" data-companion={companion || undefined} role="status" aria-label={`正在加载${label}`}>
        <div className="web-report-instant-paper">
          <h1>{note.title}</h1>
          {note.description && <p className="web-report-instant-lead">{note.description}</p>}
        </div>
      </div>
    );
  }

  return (
    <ReportReader
      text={report.data}
      base={url}
      at={at}
      companion={companion}
      label={label}
      onChapter={outline ? undefined : onPosition}
      onProgress={outline ? undefined : onProgress}
      onSubtitle={!outline && note.resources.subtitles ? openSubtitle : undefined}
    />
  );
}
