"""Link parsing into a normalized source (Bilibili, YouTube & Douyin)."""

import re
from dataclasses import dataclass

BILIBILI_VIDEO_RE = re.compile(
    r"https?://(?:www\.|m\.)?bilibili\.com/video/(BV[0-9A-Za-z]+)/?(?:\?.*?)?$"
)
YOUTUBE_WATCH_RE = re.compile(
    r"https?://(?:www\.|m\.)?youtube\.com/watch\?(?:[^\s]*&)?v=(?P<id>[0-9A-Za-z_-]{11})"
)
YOUTUBE_SHORTS_RE = re.compile(
    r"https?://(?:www\.|m\.)?youtube\.com/shorts/(?P<id>[0-9A-Za-z_-]{11})"
)
YOUTUBE_SHORT_RE = re.compile(r"https?://youtu\.be/(?P<id>[0-9A-Za-z_-]{11})")
DOUYIN_VIDEO_RE = re.compile(
    r"https?://(?:www\.|m\.)?(?:ies)?douyin\.com/(?:share/)?(?:video|note)/(?P<id>\d{12,24})"
)
DOUYIN_MODAL_RE = re.compile(
    r"https?://(?:www\.|m\.)?douyin\.com/[^\s]*?[?&]modal_id=(?P<id>\d{12,24})"
)
DOUYIN_SHORT_RE = re.compile(
    r"https?://v\.douyin\.com/(?P<code>[0-9A-Za-z_-]+)/?"
)
BARE_BV_RE = re.compile(r"BV[0-9A-Za-z]{10}")
URL_RE = re.compile(r"https?://[^\s\"'<>（）【】，！!]+")
P_PARAM_RE = re.compile(r"[?&]p=(\d+)")
B23_HOST_RE = re.compile(r"https?://b23\.tv/")

PLATFORMS = ("bilibili", "youtube", "douyin")


class LinkUnsupported(ValueError):
    pass


@dataclass
class Source:
    platform: str
    video_id: str
    canonical_url: str
    page: int = 1


def resolve_redirect(url: str) -> str:
    """Follow HTTP redirect chain for short share links (b23.tv and v.douyin.com)."""
    import httpx

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
            "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        )
    }
    try:
        response = httpx.head(url, headers=headers, follow_redirects=True, timeout=10)
        if str(response.url) != url:
            return str(response.url)
    except httpx.HTTPError:
        pass
    response = httpx.get(url, headers=headers, follow_redirects=True, timeout=10)
    return str(response.url)


def parse_url(text: str) -> Source:
    for match in URL_RE.finditer(text or ""):
        url = match.group(0).rstrip(".,;，。；、)）]】")
        if B23_HOST_RE.match(url):
            return _parse_absolute(resolve_redirect(url))
        dy_short = DOUYIN_SHORT_RE.match(url)
        if dy_short:
            code = dy_short.group("code")
            try:
                resolved = resolve_redirect(url)
                return _parse_absolute(resolved, fallback_douyin_code=code)
            except Exception:  # noqa: BLE001 - fallback cleanly to short code if redirect blocked
                return Source(
                    platform="douyin",
                    video_id=code,
                    canonical_url=f"https://v.douyin.com/{code}/",
                )
        try:
            return _parse_absolute(url)
        except LinkUnsupported:
            continue
    bare = BARE_BV_RE.search(text or "")
    if bare:
        return Source(
            platform="bilibili",
            video_id=bare.group(0),
            canonical_url=f"https://www.bilibili.com/video/{bare.group(0)}/",
        )
    raise LinkUnsupported(f"unsupported link: {text!r}")


def _parse_absolute(url: str, *, fallback_douyin_code: str | None = None) -> Source:
    bilibili = BILIBILI_VIDEO_RE.match(url)
    if bilibili:
        page_match = P_PARAM_RE.search(url)
        page = int(page_match.group(1)) if page_match else 1
        video_id = bilibili.group(1)
        if page > 1:
            video_id = f"{video_id}?p={page}"
        canonical = f"https://www.bilibili.com/video/{bilibili.group(1)}/?p={page}"
        return Source(platform="bilibili", video_id=video_id, canonical_url=canonical, page=page)
    watch = YOUTUBE_WATCH_RE.search(url)
    if watch and "list=" not in url:
        video_id = watch.group("id")
        return Source(
            platform="youtube",
            video_id=video_id,
            canonical_url=f"https://www.youtube.com/watch?v={video_id}",
        )
    shorts = YOUTUBE_SHORTS_RE.search(url)
    if shorts:
        video_id = shorts.group("id")
        return Source(
            platform="youtube",
            video_id=video_id,
            canonical_url=f"https://www.youtube.com/watch?v={video_id}",
        )
    short = YOUTUBE_SHORT_RE.match(url)
    if short:
        video_id = short.group("id")
        return Source(
            platform="youtube",
            video_id=video_id,
            canonical_url=f"https://www.youtube.com/watch?v={video_id}",
        )
    dy_video = DOUYIN_VIDEO_RE.search(url) or DOUYIN_MODAL_RE.search(url)
    if dy_video:
        video_id = dy_video.group("id")
        return Source(
            platform="douyin",
            video_id=video_id,
            canonical_url=f"https://www.douyin.com/video/{video_id}",
        )
    if fallback_douyin_code:
        return Source(
            platform="douyin",
            video_id=fallback_douyin_code,
            canonical_url=f"https://v.douyin.com/{fallback_douyin_code}/",
        )
    raise LinkUnsupported(f"unsupported link: {url!r}")
