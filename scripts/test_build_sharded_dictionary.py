"""Unit tests for scripts/build_sharded_dictionary.py."""

from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from build_sharded_dictionary import (
    build_from_sqlite,
    parse_exchange_forms,
    shard_bucket,
)


def test_shard_bucket_partitions_alphabet_and_misc() -> None:
    assert shard_bucket("Compare") == "c"
    assert shard_bucket("  optimize ") == "o"
    assert shard_bucket("zebra") == "z"
    assert shard_bucket("") == "_misc"


def test_parse_exchange_forms_extracts_irregular_inflections() -> None:
    forms = parse_exchange_forms("p:went/d:gone/i:going/3:goes/1:s")
    assert "went" in forms
    assert "gone" in forms
    assert "going" in forms
    assert "goes" in forms


def test_build_from_sqlite_writes_sharded_packs_and_irregular_aliases(tmp_path: Path) -> None:
    db_file = tmp_path / "mini.db"
    conn = sqlite3.connect(str(db_file))
    conn.execute("CREATE TABLE words (key TEXT, word TEXT, phonetic TEXT, translation TEXT, exchange TEXT, definition TEXT)")
    conn.executemany(
        "INSERT INTO words VALUES (?, ?, ?, ?, ?, ?)",
        [
            ("go", "go", "gəʊ", "vi. 去；走\nn. 尝试", "p:went/d:gone/3:goes", "v. move from one place to another"),
            ("optimize", "optimize", "'ɒptɪmaɪz", "vt. 优化；使最优化", "p:optimized/i:optimizing", "v. make optimal"),
            ("junk", "junkword", "", "[网络] 纯机器噪声", "", ""),
            ("differential", "differential", "ˌdɪfəˈrenʃl", "[网络] 微分", "", ""),
        ],
    )
    conn.commit()
    conn.close()

    out_dir = tmp_path / "dictionaries"
    counts = build_from_sqlite(db_file, out_dir, wanted_words={"differential"}, limit=100)
    assert counts["ecdict-zh"] >= 5  # go, went, gone, goes, optimize, optimized, optimizing, differential

    index = json.loads((out_dir / "index.json").read_text(encoding="utf-8"))
    assert index["version"] == 1
    assert index["dictionaries"][0]["shardBase"] == "/dictionaries/ecdict-zh"

    # Irregular "went" lives in w.json and resolves directly to headword "go"!
    w_shard = json.loads((out_dir / "ecdict-zh" / "w.json").read_text(encoding="utf-8"))
    assert w_shard["entries"]["went"]["headword"] == "go"
    assert w_shard["entries"]["went"]["phonetic"] == "/gəʊ/"

    # Wanted content word "differential" is preserved even if net-only, while "junkword" is filtered out
    d_shard = json.loads((out_dir / "ecdict-zh" / "d.json").read_text(encoding="utf-8"))
    assert "differential" in d_shard["entries"]
    assert not (out_dir / "ecdict-zh" / "j.json").exists()
