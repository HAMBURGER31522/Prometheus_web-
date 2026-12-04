"""Locally supplied captions when the author host cannot fetch the platform track."""

import math
import re
from dataclasses import dataclass
from pathlib import Path

from prometheus.subtitle.vtt import parse_vtt


@dataclass(frozen=True)
class SourceSubtitles:
    title: str
    language: str
    duration_s: float
    segments: list[dict]

    @classmethod
    def load(cls, file: Path, title: str, language: str, duration_s: float | None) -> "SourceSubtitles":
        if file.suffix.lower() not in {".vtt", ".srt"}:
            raise ValueError("字幕文件须为 .vtt 或 .srt")
        if not title.strip() or not re.fullmatch(r"[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*", language):
            raise ValueError("导入字幕须提供视频标题和语言，如 en、zh-CN")
        segments = parse_vtt(file.read_text(encoding="utf-8-sig"))
        if not segments or any(segment["end"] <= segment["start"] for segment in segments):
            raise ValueError("字幕没有可用段落，或存在结束时间早于开始时间的段落")
        end = max(segment["end"] for segment in segments)
        if duration_s is None:
            duration_s = end
        if not math.isfinite(duration_s) or duration_s < end:
            raise ValueError("视频时长至少须覆盖最后一条字幕")
        return cls(title.strip(), language.split("-")[0].lower(), duration_s, segments)
