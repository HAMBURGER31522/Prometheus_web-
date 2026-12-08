"""Build 27-shard static built-in dictionaries (a..z + _misc) for zero-bloat web lookup."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sqlite3
from pathlib import Path

from build_dictionary_pack import (
    WORD,
    discover_content_subtitles,
    normalize,
    subtitle_terms,
)

SOURCES = (
    ("ecdict-zh", "内置英汉双解", "en-zh", "translation"),
    ("ecdict-en", "内置英英释义", "en-en", "definition"),
)

EXCHANGE_TAGS = {"p", "d", "i", "3", "r", "t", "s", "0"}


def shard_bucket(word: str) -> str:
    norm = normalize(word)
    if norm and "a" <= norm[0] <= "z":
        return norm[0]
    return "_misc"


def score_row(word: str, phonetic: str, translation: str, definition: str, exchange: str, wanted: set[str]) -> tuple[int, int, str]:
    """Lower tuple sorts first (higher priority)."""
    if word in wanted:
        return (0, len(word), word)
    has_phonetic = 1 if phonetic else 0
    has_def = 1 if definition else 0
    has_exchange = 1 if exchange else 0
    has_pos = 1 if re.search(r"\b(n|v|vt|vi|adj|adv|prep|conj|pron)\.", translation) else 0
    is_net_only = translation.startswith("[网络]") and "\n" not in translation
    if is_net_only:
        return (9, len(word), word)
    tier = 4 - (has_phonetic + has_def + has_exchange + has_pos)
    return (max(1, tier), len(word), word)


def parse_exchange_forms(exchange: str) -> list[str]:
    forms: list[str] = []
    if not exchange:
        return forms
    for item in exchange.split("/"):
        if ":" not in item:
            continue
        tag, val = item.split(":", 1)
        form = normalize(val)
        if tag in EXCHANGE_TAGS and WORD.fullmatch(form) and len(form) >= 2:
            forms.append(form)
    return forms


def format_entry_text(raw: str, max_lines: int = 6) -> str:
    cleaned = raw.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\r\n", "\n").strip()
    lines = [line.strip() for line in cleaned.splitlines() if line.strip() and not line.strip().startswith("[网络]")]
    if not lines:
        lines = [line.strip() for line in cleaned.splitlines() if line.strip()]
    return "\n".join(lines[:max_lines])


def build_from_sqlite(
    db_path: Path,
    out_dir: Path,
    wanted_words: set[str],
    limit: int = 55_000,
) -> dict[str, int]:
    conn = sqlite3.connect(str(db_path))
    cursor = conn.execute("SELECT word, phonetic, translation, exchange, definition FROM words")

    candidates: list[tuple[tuple[int, int, str], str, str, str, str, str, str]] = []
    for raw_word, phonetic, translation, exchange, definition in cursor:
        if not raw_word:
            continue
        headword = raw_word.strip()
        word = normalize(headword)
        if not WORD.fullmatch(word) or len(word) < 2:
            continue
        phonetic = (phonetic or "").strip()
        translation = (translation or "").strip()
        exchange = (exchange or "").strip()
        definition = (definition or "").strip()
        if not translation and not definition:
            continue
        sc = score_row(word, phonetic, translation, definition, exchange, wanted_words)
        if sc[0] >= 9 and word not in wanted_words:
            continue
        candidates.append((sc, word, headword, phonetic, translation, exchange, definition))

    conn.close()
    candidates.sort(key=lambda item: item[0])
    selected = candidates[:limit]
    selected_keys = {item[1] for item in selected}
    for item in candidates[limit:]:
        if item[1] in wanted_words and item[1] not in selected_keys:
            selected.append(item)
            selected_keys.add(item[1])

    out_dir.mkdir(parents=True, exist_ok=True)
    # Remove legacy monolithic files if present
    for legacy in ("ecdict-zh.json", "ecdict-en.json"):
        legacy_file = out_dir / legacy
        if legacy_file.exists():
            legacy_file.unlink()

    manifest_items = []
    counts: dict[str, int] = {}

    for dict_id, dict_name, language, column in SOURCES:
        entries: dict[str, dict[str, str]] = {}
        inflections: list[tuple[str, dict[str, str]]] = []

        for _, word, headword, phonetic, translation, exchange, definition in selected:
            raw_body = translation if column == "translation" else definition
            if not raw_body:
                continue
            body = format_entry_text(raw_body)
            if not body:
                continue
            if word in entries and word != headword:
                continue
            entry: dict[str, str] = {"headword": headword, "text": body}
            if phonetic:
                entry["phonetic"] = phonetic if phonetic.startswith(("/", "[")) else f"/{phonetic}/"
            entries[word] = entry

            for form in parse_exchange_forms(exchange):
                if form != word:
                    inflections.append((form, entry))

        # Populate inflected forms that don't already have a dedicated headword entry
        for form, lemma_entry in inflections:
            entries.setdefault(form, lemma_entry)

        dict_dir = out_dir / dict_id
        if dict_dir.exists():
            shutil.rmtree(dict_dir)
        dict_dir.mkdir(parents=True, exist_ok=True)

        buckets: dict[str, dict[str, dict[str, str]]] = {}
        for key, val in sorted(entries.items()):
            b = shard_bucket(key)
            buckets.setdefault(b, {})[key] = val

        for bucket_name, bucket_entries in sorted(buckets.items()):
            shard_payload = {
                "version": 1,
                "id": dict_id,
                "bucket": bucket_name,
                "entries": bucket_entries,
            }
            (dict_dir / f"{bucket_name}.json").write_text(
                json.dumps(shard_payload, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )

        manifest_items.append({
            "id": dict_id,
            "name": dict_name,
            "language": language,
            "shardBase": f"/dictionaries/{dict_id}",
        })
        counts[dict_id] = len(entries)

    (out_dir / "index.json").write_text(
        json.dumps({"version": 1, "dictionaries": manifest_items}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ecdict-db", type=Path, required=True, help="Path to ECDICT SQLite ecdict.db")
    parser.add_argument("--out", type=Path, required=True, help="Output public/dictionaries directory")
    parser.add_argument("--content-dir", type=Path, default=None, help="Optional content/ dir to guarantee 100% term coverage")
    parser.add_argument("--limit", type=int, default=55_000, help="Max curated base headwords (default: 55000)")
    args = parser.parse_args()

    wanted: set[str] = set()
    if args.content_dir and args.content_dir.exists():
        for sub_path in discover_content_subtitles(args.content_dir):
            wanted.update(normalize(w) for w in subtitle_terms(sub_path))
    counts = build_from_sqlite(args.ecdict_db, args.out, wanted, limit=args.limit)
    print(json.dumps({"wanted_terms": len(wanted), "built_entries": counts}, ensure_ascii=False))


if __name__ == "__main__":
    main()
