import json
import zipfile

import build_dictionary_pack as converter
import pytest


class Dictionary:
    def __init__(self, records):
        self.records = records

    def items(self):
        return ((key.encode(), article.encode()) for key, article in self.records)


def test_selected_articles_keep_examples_and_follow_redirects():
    dictionary = Dictionary([
        ("children", "@@@LINK=child"),
        ("child", "<div>A young person.</div><script>no()</script><div>e.g. a happy child</div>"),
        ("stop", "<style>div { color: red; }</style><p>停下</p><p>e.g. Please stop.</p>"),
        ("circular", "@@@LINK=loop"),
        ("loop", "@@@LINK=circular"),
        ("outrider", "Out of scope."),
    ])

    assert converter.select_entries(dictionary, {"children", "stopped", "circular"}) == {
        "children": {"headword": "child", "text": "A young person.\ne.g. a happy child"},
        "stopped": {"headword": "stop", "text": "停下\ne.g. Please stop."},
    }


def test_longman_header_popups_do_not_replace_primary_meanings():
    html = (
        '<div class="lm6"><span class="entry"><span class="entryhead">arrive'
        '<span class="buttons"><span>navigation</span><span>nested popup</span></span>'
        '<span> /əˈraɪv/ </span></span><span class="pos">verb</span><span class="sense">'
        '<span class="def">to reach a place</span><span class="defcn">到达</span>'
        '<expen>We arrived early.</expen><expcn>我们早到了。</expcn></span></span></div>'
    )
    assert converter.article_text(html) == "arrive /əˈraɪv/ verb\nto reach a place\n到达\nWe arrived early.\n我们早到了。"
    assert converter.read_article("arrive", html) == {
        "headword": "arrive",
        "phonetic": "/əˈraɪv/",
        "text": "verb\n\n1. 到达\nto reach a place\n例句 We arrived early.\n我们早到了。",
    }


def test_oxford_follows_opaque_keys_and_recovers_printed_lemma_and_sense():
    html = (
        '<div class="entry t-oalecd10"><span class="t-h">arrive</span><span class="t-pos">verb</span>'
        '<span class="t-phon">/əˈraɪv/</span><div class="t-def"><span class="t-eng">to reach a place</span>'
        '<span class="t-chn">到达</span></div><span class="t-x"><span class="t-eng">We arrived early.</span>'
        '<span class="t-chn">我们早到了。</span></span><div class="t-nav">Navigation</div></div>'
    )
    dictionary = Dictionary([("arrived", "@@@LINK=HKOUPLINK1"), ("HKOUPLINK1", html)])
    assert converter.select_entries(dictionary, {"arrived"}) == {"arrived": {
        "headword": "arrive", "phonetic": "/əˈraɪv/", "text": "verb\n\n1. 到达\nto reach a place\n例句 We arrived early.\n我们早到了。",
    }}


def test_discover_content_subtitles_scans_published_entries(tmp_path):
    first = tmp_path / "alpha"
    first.mkdir()
    (first / "segments.json").write_text('[{"start":0,"end":1,"text":"balance"}]', encoding="utf-8")
    second = tmp_path / "beta"
    second.mkdir()
    (second / "subtitles.srt").write_text("1\n00:00:00,000 --> 00:00:01,000\nflow\n", encoding="utf-8")
    assert converter.discover_content_subtitles(tmp_path) == [first / "segments.json", second / "subtitles.srt"]


def test_clipping_counts_utf16_code_units_for_the_browser():
    assert converter.clip("a😀b", 3, "…") == "a…"


def test_vtt_metadata_is_not_queried(tmp_path):
    path = tmp_path / "video.vtt"
    path.write_text(
        "WEBVTT\n\nNOTE private metadata\n\nidentifier\n00:01.000 --> 00:02.000 align:start\n"
        "<i>That’s</i> helpful.\n\n00:03.000 --> 00:05.000\nCash flows.\n",
        encoding="utf-8",
    )
    assert converter.subtitle_terms(path) == ["That’s", "helpful", "Cash", "flows"]
    assert converter.normalize("That’s") == "that's"


def test_native_segments_select_only_source_language(tmp_path):
    path = tmp_path / "segments.json"
    path.write_text(json.dumps([{"start": 0, "end": 1, "text": "actual words", "zh": "ignored"}]), encoding="utf-8")
    assert converter.subtitle_terms(path) == ["actual", "words"]


def test_zip_extracts_only_selected_mdx_as_a_temporary_file(tmp_path):
    archive_path = tmp_path / "local.zip"
    with zipfile.ZipFile(archive_path, "w") as archive:
        archive.writestr("folder/one.mdx", "a")
        archive.writestr("folder/two.mdx", "b")
        archive.writestr("../extra.mdd", "c")

    with pytest.raises(ValueError, match="--member"), converter.mdx_file(archive_path, None):
        pass
    with converter.mdx_file(archive_path, "folder/two.mdx") as extracted:
        assert extracted.read_bytes() == b"b"
        assert list(extracted.parent.iterdir()) == [extracted]
    assert not extracted.exists()


def test_oversize_pack_preserves_existing_file(tmp_path, monkeypatch):
    path = tmp_path / "private.dict.json"
    path.write_bytes(b"previous")
    monkeypatch.setattr(converter, "MAX_PACK_BYTES", 10)

    with pytest.raises(ValueError, match="15 MiB"):
        converter.write_pack(path, {"entries": {"test": {"headword": "test", "text": "example"}}})
    assert path.read_bytes() == b"previous"
