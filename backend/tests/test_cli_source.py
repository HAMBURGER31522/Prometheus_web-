import json

from prometheus.author import match_published_source


def test_match_published_source_distinguishes_bilibili_pages_and_youtube_variants(tmp_path):
    first = tmp_path / "bili-p1"
    first.mkdir()
    (first / "entry.json").write_text(
        json.dumps({"title": "第一集", "date": "2026-12-01", "source": "https://www.bilibili.com/video/BV1xJYT6EEYc/"}),
        encoding="utf-8",
    )
    second = tmp_path / "bili-p3"
    second.mkdir()
    (second / "entry.json").write_text(
        json.dumps({"title": "第三集", "date": "2026-12-02", "source": "https://www.bilibili.com/video/BV1xJYT6EEYc/?p=3"}),
        encoding="utf-8",
    )
    yt = tmp_path / "yt-note"
    yt.mkdir()
    (yt / "entry.json").write_text(
        json.dumps({"title": "YouTube Note", "date": "2026-12-03", "source": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}),
        encoding="utf-8",
    )

    p1 = match_published_source("https://www.bilibili.com/video/BV1xJYT6EEYc/?p=1", tmp_path)
    assert p1["existing_id"] == "bili-p1"
    assert p1["page"] == 1

    p2 = match_published_source("https://www.bilibili.com/video/BV1xJYT6EEYc/?p=2", tmp_path)
    assert p2["existing_id"] is None
    assert p2["video_id"] == "BV1xJYT6EEYc?p=2"

    p3 = match_published_source("https://www.bilibili.com/video/BV1xJYT6EEYc/?p=3&spm_id_from=333", tmp_path)
    assert p3["existing_id"] == "bili-p3"

    short_yt = match_published_source("https://youtu.be/dQw4w9WgXcQ", tmp_path)
    assert short_yt["existing_id"] == "yt-note"

    dy = tmp_path / "dy-note"
    dy.mkdir()
    (dy / "entry.json").write_text(
        json.dumps({"title": "抖音电机课", "date": "2026-12-08", "source": "https://www.douyin.com/video/7702450987398647050"}),
        encoding="utf-8",
    )
    dy_match = match_published_source(
        "9.46 god:/ 20.1、正序与负序 https://www.iesdouyin.com/share/video/7702450987398647050/?region=CN 复制此链接！",
        tmp_path,
    )
    assert dy_match["platform"] == "douyin"
    assert dy_match["existing_id"] == "dy-note"
