import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from prometheus.agents.external import ExternalAgent
from prometheus.report.pi_run import run_task
from prometheus.subtitle.fix import SEGMENTS_MARK


def _answer(request: Path, payload: dict) -> None:
    response = request.with_name(request.name.replace(".request.", ".response."))
    pending = response.with_suffix(".tmp")
    pending.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    pending.replace(response)


def _jobs(directory: Path):
    return list(directory.glob("**/*.request.json"))


def test_workspace_job_preserves_instructions_and_returns_the_written_file(tmp_path):
    host = ExternalAgent(tmp_path / "jobs")
    workspace = tmp_path / "chapter"
    workspace.mkdir()
    (workspace / "SKILL.md").write_text("Use source citations.", encoding="utf-8")
    with ThreadPoolExecutor() as pool:
        task = pool.submit(run_task, workspace, "write the chapter", expect="chapter.html",
                           llm={"external_agent": host}, prefix=[], agent_dir=None, timeout=5)
        for _ in range(100):
            if task.done():
                task.result()
            if requests := _jobs(host.directory):
                break
            time.sleep(0.025)
        request, = requests
        job = json.loads(request.read_text(encoding="utf-8"))
        assert job["kind"] == "write" and job["output"] == "chapter.html"
        assert "Use source citations." in job["prompt"] and "write the chapter" in job["prompt"]
        target = Path(job["workspace"]) / job["output"]
        target.write_text("<section>Chapter</section>", encoding="utf-8")
        _answer(request, {"written": True})
        assert task.result(timeout=3) == target


def test_cli_host_model(tmp_path_factory):
    # The vendored transcript builder writes several files with long basenames on Windows.
    tmp_path = tmp_path_factory.mktemp("host")
    tools = tmp_path / "tools"
    tools.mkdir()
    suffix = ".exe" if sys.platform == "win32" else ""
    for tool in ("node", "ffmpeg", "ffprobe"):
        (tools / f"{tool}{suffix}").touch()
    env = {**os.environ, "PROMETHEUS_NODE": str(tools / f"node{suffix}"),
           "PROMETHEUS_FFMPEG": str(tools), "PROMETHEUS_PI_CLI": str(tools / "pi-does-not-exist"),
           "PYTHONUTF8": "1", "PROMETHEUS_FAKE": "0", "PROMETHEUS_FORBID_DEV_PATHS": "0"}
    subtitles = tmp_path / "subtitles.srt"
    subtitles.write_text("1\n00:00:01,000 --> 00:00:05,000\nWhat a useful example.\n", encoding="utf-8")
    data = tmp_path / "d"
    jobs = tmp_path / "jobs"
    command = [sys.executable, "-m", "prometheus.cli", "generate", "https://www.youtube.com/watch?v=q0VzUigrb_g",
               "--data-dir", str(data), "--agent-jobs", str(jobs), "--outputs", "subtitles", "--no-figures",
               "--subtitle-file", str(subtitles), "--subtitle-language", "en", "--source-title", "Test source"]
    handled = set()
    with subprocess.Popen(command, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          encoding="utf-8") as process:
        try:
            deadline = time.monotonic() + 30
            while process.poll() is None and time.monotonic() < deadline:
                for request in _jobs(jobs):
                    if request in handled:
                        continue
                    job = json.loads(request.read_text(encoding="utf-8"))
                    assert job["kind"] == "text" and job["images"] == []
                    if SEGMENTS_MARK in job["prompt"]:
                        batch = json.loads(job["prompt"].split(SEGMENTS_MARK)[1])
                        result = {key: {"text": value, "zh": "这是个有用的例子。"} for key, value in batch.items()}
                    else:
                        assert "选择一个分类" in job["prompt"]
                        result = {"category": "学习", "tags": ["例子"], "description": "用例子学习。"}
                    _answer(request, {"text": json.dumps(result, ensure_ascii=False)})
                    handled.add(request)
                time.sleep(0.025)
            stdout, stderr = process.communicate(timeout=3)
        finally:
            if process.poll() is None:
                process.kill()
    assert process.returncode == 0, (stdout, stderr)
    assert len(handled) == 2
    item = next(line[3:] for line in stdout.splitlines() if line.startswith("ID "))
    from prometheus.cli import export_web

    assert export_web(data, tmp_path / "public", ids={item}, outputs={"subtitles"}) == [item]
    segments = json.loads((tmp_path / "public" / item / "segments.json").read_text(encoding="utf-8"))
    assert segments == [{"start": 1.0, "end": 5.0, "text": "What a useful example.", "zh": "这是个有用的例子。"}]
