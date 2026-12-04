"""Give the host Agent model jobs through a private directory shared with the CLI."""

import json
import sys
import tempfile
import threading
import time
from pathlib import Path
from uuid import uuid4


class ExternalAgentError(RuntimeError):
    code = "EXTERNAL_MODEL_FAILURE"


class ExternalAgent:
    def __init__(self, root: Path) -> None:
        root = root.resolve()
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.directory = Path(tempfile.mkdtemp(prefix="run-", dir=root))
        self._cancelled = threading.Event()

    def cancel(self) -> None:
        self._cancelled.set()

    def ask(self, workspace, prompt: str, *, files=(), thinking: str) -> str:
        reply = self._request(workspace, prompt, files=files, thinking=thinking, timeout=900)
        text = reply.get("text")
        if not isinstance(text, str) or not text.strip():
            raise ExternalAgentError("Agent 的回答须包含非空 text")
        return text.strip()

    def write(self, workspace, prompt: str, *, expect: str, thinking: str, timeout: float) -> Path:
        workspace = Path(workspace).resolve()
        output = workspace / expect
        if output.resolve().parent != workspace:
            raise ExternalAgentError("Agent 的输出文件须直接位于本次工作区")
        reply = self._request(workspace, prompt, output=expect, thinking=thinking, timeout=timeout)
        if reply.get("written") is not True or not output.is_file() or output.is_symlink() or not output.stat().st_size:
            raise ExternalAgentError(f"Agent 没有写出 {expect}")
        return output

    def _request(self, workspace, prompt: str, *, thinking: str, timeout: float, files=(), output=None) -> dict:
        if self._cancelled.is_set():
            raise ExternalAgentError("Agent 任务已取消")
        job = uuid4().hex[:16]
        reply = self.directory / f"{job}.response.json"
        request = self.directory / f"{job}.request.json"
        temporary = request.with_suffix(".tmp")
        temporary.write_text(json.dumps({
            "version": 1,
            "kind": "write" if output is not None else "text",
            "workspace": str(Path(workspace).resolve()),
            "prompt": prompt,
            "images": [str(Path(path).resolve()) for path in files],
            "output": output,
            "thinking": thinking,
            "python": sys.executable,
        }, ensure_ascii=False), encoding="utf-8")
        temporary.replace(request)
        deadline = time.monotonic() + timeout
        while not self._cancelled.is_set() and time.monotonic() < deadline:
            if reply.is_file():
                try:
                    payload = json.loads(reply.read_text(encoding="utf-8-sig"))
                except (ValueError, OSError) as exc:
                    raise ExternalAgentError(f"Agent 回答文件无效：{reply.name}") from exc
                if not isinstance(payload, dict):
                    raise ExternalAgentError(f"Agent 回答须为 JSON 对象：{reply.name}")
                if isinstance(payload.get("error"), str) and payload["error"].strip():
                    raise ExternalAgentError(payload["error"][:500])
                return payload
            self._cancelled.wait(0.25)
        reason = "已取消" if self._cancelled.is_set() else "等待超时"
        raise ExternalAgentError(f"Agent 任务{reason}：{request.name}")
