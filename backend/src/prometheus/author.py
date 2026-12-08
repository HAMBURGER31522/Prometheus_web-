"""Headless author & Cloud-AI execution state, decoupled from FastAPI HTTP routes."""

import json
import logging
import os
import threading
from pathlib import Path

from prometheus import paths
from prometheus import runtime as runtime_mod
from prometheus.agents.versions import FakeAgents, LocalAgents
from prometheus.fake.pipeline import build_impls as build_fake_impls
from prometheus.ingest.links import LinkUnsupported, Source, parse_url
from prometheus.library import db, guide, migrate
from prometheus.llm import catalogue_update, pi_models
from prometheus.settings import store
from prometheus.subtitle import paragraphs as subtitle_paragraphs
from prometheus.tasks.queue import TaskQueue
from prometheus.tasks.stages import build_real_impls


class AuthorState:
    """Pipeline execution state shared by the CLI (`prometheus generate`) and legacy test harness."""

    def __init__(self, fake: bool | None, runtime_dir=None, found_runtime=None, *, external_agent=None,
                 source_subtitles=None, author_asr=None):
        self.data_dir: Path | None = None
        self.config_dir: Path | None = None
        self.queue: TaskQueue | None = None
        self.fake = bool(os.getenv("PROMETHEUS_FAKE") == "1") if fake is None else fake
        self.runtime_dir = Path(runtime_dir) if runtime_dir else None
        self._runtime = found_runtime
        self.external_agent = external_agent
        self.source_subtitles = source_subtitles
        self.author_asr = author_asr
        self.catalogue_fetch = (lambda url, proxy="": {}) if self.fake else None
        self.catalogue_providers = ["anthropic", "deepseek", "openai"] if self.fake else None
        self.catalogue_thread: threading.Thread | None = None
        if self.fake or self.external_agent is not None:
            self.agents = FakeAgents()
        else:
            self.agents = LocalAgents(
                self.get_runtime,
                busy=lambda: self.queue is not None and self.queue.busy(),
                proxy=self._proxy,
                config_root=lambda: paths.pi_config_dir(self.data_dir).parent,
            )

    def _proxy(self) -> str:
        return store.load(self.data_dir)["network"].get("proxy", "") if self.data_dir else ""

    def get_runtime(self) -> runtime_mod.Runtime:
        if self._runtime is None:
            self._runtime = runtime_mod.resolve(self.runtime_dir, require_pi=self.external_agent is None)
        return self._runtime

    def _pi_cli(self):
        try:
            return self.get_runtime().pi_cli
        except runtime_mod.RuntimeConfigError:
            return None

    def initialize(self, data_dir: Path, *, start_queue: bool = True) -> None:
        self.data_dir = Path(data_dir)
        migrate.migrate_legacy_layout(self.data_dir)
        paths.init_data_dir(self.data_dir)
        guide.write(self.data_dir)
        db.init_db(self.data_dir)
        if self.external_agent is None:
            pi_models.ensure_models_json(self.data_dir)
            pi_models.refresh_custom_provider(self.data_dir, pi_cli=self._pi_cli())
            if catalogue_update.due(self.data_dir):
                self.catalogue_thread = threading.Thread(target=self._update_catalogue, daemon=True)
                self.catalogue_thread.start()
        db.mark_running_as_interrupted(self.data_dir)
        subtitle_paragraphs.convert_library(self.data_dir)
        if self.queue is None:
            impls = build_fake_impls(self.data_dir) if self.fake else build_real_impls(
                self.data_dir,
                runtime=self.get_runtime,
                external_agent=self.external_agent,
                source_subtitles=self.source_subtitles,
                author_asr=self.author_asr,
            )
            self.queue = TaskQueue(self.data_dir, impls)
            if start_queue:
                self.queue.start()

    def _update_catalogue(self) -> None:
        try:
            proxy = store.load(self.data_dir)["network"].get("proxy", "")
            catalogue_update.refresh(
                self.data_dir,
                pi_cli=self._pi_cli(),
                fetch=self.catalogue_fetch,
                proxy=proxy,
                providers=self.catalogue_providers,
            )
            pi_models.refresh_custom_provider(self.data_dir, pi_cli=self._pi_cli())
        except Exception as exc:  # noqa: BLE001 - offline or pi.dev down: keep existing catalogue
            logging.getLogger(__name__).warning("model catalogue update failed: %s", exc)

    def shutdown(self) -> None:
        if self.queue is not None:
            self.queue.stop()
            self.queue = None


def match_published_source(url_text: str, content_dir: Path) -> dict:
    """Normalize a Bilibili/YouTube link and find any matching entry in `content/<id>/entry.json`."""
    target: Source = parse_url(url_text)
    matched_id: str | None = None
    matched_title: str | None = None
    if content_dir.is_dir():
        for entry_dir in sorted(content_dir.iterdir()):
            meta_file = entry_dir / "entry.json"
            if not entry_dir.is_dir() or not meta_file.is_file():
                continue
            try:
                meta = json.loads(meta_file.read_text(encoding="utf-8"))
                existing_source = meta.get("source")
                if not isinstance(existing_source, str) or not existing_source.strip():
                    continue
                parsed_existing = parse_url(existing_source)
            except (OSError, ValueError, LinkUnsupported):
                continue
            if (parsed_existing.platform, parsed_existing.video_id) == (target.platform, target.video_id):
                matched_id = entry_dir.name
                matched_title = meta.get("title")
                break
    return {
        "platform": target.platform,
        "video_id": target.video_id,
        "page": target.page,
        "canonical_url": target.canonical_url,
        "existing_id": matched_id,
        "existing_title": matched_title,
    }
