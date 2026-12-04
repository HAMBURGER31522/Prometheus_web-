import { useCallback } from "react";

import { ReportReader } from "../features/report/ReportReader";
import "../features/report/report.css";
import type { Coverage } from "../shared/api";
import { videoMoment } from "../shared/format";
import { itemHref, type Note, useResource } from "./content";
import { LoadFailure } from "./LoadFailure";

export default function Report({ note, at, outline = false }: { note: Note; at?: number; outline?: boolean }) {
  const url = (outline ? note.resources.outlineHtml : note.resources.report)!;
  const report = useResource<string>(url, "text");
  const coverage = useResource<Coverage>(outline ? undefined : note.resources.coverage, "json");
  const label = outline ? "导图大纲" : "精读报告";
  const openSubtitle = useCallback((seconds: number) => {
    history.replaceState(history.state, "", itemHref(note.id, "report", seconds));
    location.assign(itemHref(note.id, "subtitles", seconds));
  }, [note.id]);
  if (report.error) return <LoadFailure label={label} retry={report.retry} />;
  if (report.data === undefined) return <p className="empty" role="status">正在打开{label}…</p>;
  return <>
    <ReportReader text={report.data} base={url} at={at} coverage={coverage.data} label={label}
      onSubtitle={!outline && note.resources.subtitles ? openSubtitle : undefined}
      onMoment={videoMoment(note.source, 0) ? (seconds) => { window.open(videoMoment(note.source, seconds), "_blank", "noopener,noreferrer"); } : undefined} />
    {coverage.error && <div className="web-coverage-error"><LoadFailure label="要点覆盖" retry={coverage.retry} /></div>}
  </>;
}
