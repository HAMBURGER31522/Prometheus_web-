"""Cloud-AI & Author CLI commands (decoupled from FastAPI sidecar)."""

import argparse
import json
import sys
import time
from contextlib import contextmanager
from pathlib import Path

from prometheus import paths, runtime
from prometheus.agents.external import ExternalAgent
from prometheus.author import AuthorState, match_published_source
from prometheus.ingest.links import parse_url
from prometheus.ingest.source_subtitles import SourceSubtitles
from prometheus.library import items
from prometheus.library.web_export import export_web
from prometheus.settings import store
from prometheus.tasks import outputs

TERMINAL = {"done", "failed", "cancelled", "interrupted"}


@contextmanager
def _author_lock(data_dir: Path):
    path = paths.internal_dir(data_dir) / "generate.lock"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a+b") as lock:
        try:
            if sys.platform == "win32":
                import msvcrt

                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise RuntimeError(f"已有生成进程使用数据目录 {data_dir}") from error
        yield


def _generate(args) -> int:
    source = parse_url(args.url)
    external = ExternalAgent(args.agent_jobs) if args.agent_jobs else None
    depth = args.depth or ("full" if external else None)
    selected, depth = outputs.from_submit({"outputs": {part: part in args.outputs for part in outputs.PARTS},
                                           **({"depth": depth} if depth else {})})
    captions = None
    if args.subtitle_file is not None:
        captions = SourceSubtitles.load(args.subtitle_file, args.source_title, args.subtitle_language,
                                       args.source_duration)
    elif args.source_title or args.subtitle_language or args.source_duration is not None:
        raise ValueError("--source-title、--subtitle-language、--source-duration 需与 --subtitle-file 一起使用")
    data_dir = args.data_dir.resolve()
    state = AuthorState(fake=None, external_agent=external, source_subtitles=captions, author_asr=args.asr)
    if not state.fake:
        settings = store.load(data_dir)
        if external is None and sys.platform == "linux" and settings["llm"]["agent"] != "pi":
            raise ValueError("未指定 --agent-jobs 时，Linux 生成需使用 Pi 模型配置")
        runtime.activate(state.get_runtime())
    with _author_lock(data_dir):
        state.initialize(data_dir, start_queue=False)
        try:
            if external is not None:
                print(f"AGENT_JOBS {external.directory}", flush=True)
            return _run_item(state, source, selected, depth, args)
        finally:
            state.shutdown()


def _run_item(state, source, selected: dict, depth: str | None, args) -> int:
    data_dir, queue = state.data_dir, state.queue
    existing = items.find_by_video(data_dir, source.platform, source.video_id)
    figures = args.figures if args.figures is not None else store.load(data_dir)["figures_default"]
    if existing is None:
        item_id = items.create_item(data_dir, platform=source.platform, video_id=source.video_id,
                                    source_url=source.canonical_url, figures=int(figures and selected["report"]),
                                    outputs=selected, depth=depth)
    else:
        item_id = existing["id"]
        if existing["status"] in TERMINAL - {"done"} and args.retry:
            items.update_item(data_dir, item_id, status="queued", error_code=None, error_message=None,
                              stage=None, stage_detail=None, started_at=None, finished_at=None, notice=None)
        elif existing["status"] == "done" and any(selected[part] and not outputs.of(existing)[part] for part in selected):
            raise ValueError(f"条目 {item_id} 已生成，已有产物选择与请求不同")
    queue.start(only_item_id=item_id)
    queue.enqueue(item_id)
    last_stage = None
    print(f"ID {item_id}", flush=True)
    try:
        while True:
            row = items.get_item(data_dir, item_id)
            current = (row["status"], row["stage"], row["stage_detail"])
            if current != last_stage:
                print(" ".join(str(part) for part in current if part), file=sys.stderr, flush=True)
                last_stage = current
            if row["status"] in TERMINAL:
                if row["status"] != "done":
                    print(row.get("error_message") or "可用 --retry 重试已失败或中断的条目。", file=sys.stderr)
                    return 1
                failed = [part for part, field in (("mindmap", "mindmap_status"), ("subtitles", "subtitle_status"))
                          if selected[part] and row.get(field) == "failed"]
                if failed:
                    print(f"部分产物未生成：{', '.join(failed)}", file=sys.stderr)
                    return 1
                print(row["library_path"])
                return 0
            time.sleep(0.2)
    except KeyboardInterrupt:
        if state.external_agent is not None:
            state.external_agent.cancel()
        queue.cancel(item_id)
        while queue.is_running(item_id):
            time.sleep(0.1)
        return 130


def main() -> int:
    parser = argparse.ArgumentParser(prog="prometheus")
    commands = parser.add_subparsers(required=True, dest="command")

    check_src = commands.add_parser("check-source", help="规范化 B 站/YouTube/抖音（含分享口令）链接并在 content/ 中查重")
    check_src.add_argument("url")
    check_src.add_argument("--content", type=Path, default=Path("content"), help="公开条目目录（默认 content）")

    generate = commands.add_parser("generate", help="从视频生成文章总结、字幕与思维导图")
    generate.add_argument("url")
    generate.add_argument("--data-dir", type=Path, required=True)
    generate.add_argument("--outputs", choices=outputs.PARTS, nargs="+", default=outputs.PARTS)
    generate.add_argument("--depth", choices=outputs.DEPTHS)
    generate.add_argument("--figures", action=argparse.BooleanOptionalAction)
    generate.add_argument("--retry", action="store_true", help="重试失败或中断的原任务")
    generate.add_argument("--agent-jobs", type=Path, help="将模型任务交给宿主云端 AI（Muse / Hark），无需填写 API Key")
    generate.add_argument("--asr", choices=("local", "cloud"), help="仅对本次生成选择本地转写或必剪云转写")
    generate.add_argument("--subtitle-file", type=Path, help="导入同一版本视频的 SRT / VTT 字幕")
    generate.add_argument("--subtitle-language", default="", help="导入字幕的原始语言，例如 en 或 zh-CN")
    generate.add_argument("--source-title", default="", help="导入字幕时使用的视频原标题")
    generate.add_argument("--source-duration", type=float, help="导入字幕时视频实长（秒），省略时以字幕终点为准")

    export = commands.add_parser("export-web", help="从 PDC 工作库导出公开条目到 content/")
    export.add_argument("--data-dir", type=Path, required=True)
    export.add_argument("--out", type=Path, required=True)
    export.add_argument("--id", action="append", default=[])
    export.add_argument("--outputs", choices=outputs.PARTS, nargs="+", default=outputs.PARTS)

    args = parser.parse_args()
    try:
        if args.command == "check-source":
            info = match_published_source(args.url, args.content.resolve())
            print(json.dumps(info, ensure_ascii=False, indent=2))
            return 0
        if args.command == "generate":
            return _generate(args)
        exported = export_web(args.data_dir, args.out, ids=set(args.id), outputs=set(args.outputs))
        for item_id in exported:
            print(f"ID {item_id}")
        return 0
    except (RuntimeError, ValueError, OSError) as error:
        print(f"prometheus: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
