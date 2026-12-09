"""Douyin watermark-free video resolution & download via KuKuTool protocol.

Adapted from kukutool-api (verified 2026-11) using PyCryptodome (`Cryptodome`),
which is already bundled with `yt-dlp[default]`, requiring zero extra dependencies.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from Cryptodome.Cipher import AES
from Cryptodome.Util.Padding import unpad

BASE_URL = "https://dy.kukutool.com"
AUTH_PATH = "/api/auth-970b03"
FIELDS = {
    "key": "k_970b03",
    "seed": "s_970b03",
    "payload": "p_970b03",
    "iv": "i_970b03",
    "version": "r_970b03",
}
RESPONSE_KEY = b"12345678901234567890123456789013"
TRANSLATION = str.maketrans(
    "ZYXABCDEFGHIJKLMNOPQRSTUVWzyxabcdefghijklmnopqrstuvw9876543210-_",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",
)
_AUTHOR_RE = re.compile(r'"nickname"\s*:\s*"([^"\\]+)"')


class KukuToolError(RuntimeError):
    """An upstream rejection, including captcha, quota or protocol errors."""

    def __init__(self, message: str, *, status_code: int | None = None, code: str | None = None, details=None):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.details = details


def make_envelope(params: dict, ticket: dict) -> dict:
    key, seed = ticket[FIELDS["key"]], ticket[FIELDS["seed"]]
    aes_key = hashlib.sha256(f"{key}:{seed}".encode()).digest()
    iv = secrets.token_bytes(12)
    plaintext = json.dumps(params, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    cipher = AES.new(aes_key, AES.MODE_GCM, nonce=iv)
    ciphertext, tag = cipher.encrypt_and_digest(plaintext)
    return {
        "version": 3,
        FIELDS["key"]: key,
        FIELDS["payload"]: base64.b64encode(ciphertext + tag).decode("ascii"),
        FIELDS["iv"]: base64.b64encode(iv).decode("ascii"),
        FIELDS["version"]: 1,
    }


def _decode_wire(value: str) -> bytes:
    xored = "".join(chr(ord(char) ^ 90) for char in value)
    flipped = "".join(xored[index:index + 8][::-1] for index in range(0, len(xored), 8))
    return base64.b64decode(flipped.translate(TRANSLATION), validate=True)


def decode_result(result: dict) -> dict:
    if result.get("status") != 0 or not result.get("data"):
        raise KukuToolError(
            result.get("message") or result.get("error") or f"Parse returned status {result.get('status')!r}",
            code=result.get("code") or result.get("reason"),
            details=result,
        )
    if not result.get("encrypt"):
        return result["data"]
    key = hashlib.sha256(RESPONSE_KEY).digest()
    cipher = AES.new(key, AES.MODE_CBC, iv=_decode_wire(result["iv"]))
    padded = cipher.decrypt(_decode_wire(result["data"]))
    plaintext = unpad(padded, 16)
    return json.loads(plaintext.decode("utf-8"))


def pick_primary_video_url(data: dict) -> str:
    """Return the primary downloadable MP4 URL from a parsed KuKuTool payload."""
    url = data.get("url")
    if isinstance(url, str) and url.startswith(("https://", "http://")):
        return url
    for item in data.get("videos") or []:
        candidate = item.get("url") if isinstance(item, dict) else item
        if isinstance(candidate, str) and candidate.startswith(("https://", "http://")):
            return candidate
    raise KukuToolError("未在抖音解析结果中找到可下载的视频流地址")


class KukuToolClient:
    def __init__(self, state_path: Path | None = None, *, proxy: str = ""):
        self.state_path = Path(state_path) if state_path else Path.home() / ".cache" / "prometheus" / "kukutool-session.json"
        if self.state_path.exists():
            try:
                self.state = json.loads(self.state_path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                self.state = {}
        else:
            self.state = {}
        if "uwx_id" not in self.state:
            self.state = {
                "uwx_id": "uwx_" + str(int(time.time() * 1000))[-6:] + secrets.token_hex(2) + "PY",
                "successCount": 0,
                "totalSuccessCount": 0,
                "firstSuccessDate": "",
            }
        self.session = requests.Session()
        if proxy:
            self.session.proxies.update({"http": proxy, "https": proxy})
        self.session.headers.update({
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            "Origin": BASE_URL,
            "Referer": BASE_URL + "/",
        })
        for cookie in self.state.get("cookies", []):
            try:
                self.session.cookies.set_cookie(requests.cookies.create_cookie(**cookie))
            except TypeError:
                continue
        self._save()

    def _save(self) -> None:
        self.state["cookies"] = [
            {key: getattr(cookie, key) for key in ("name", "value", "domain", "path", "secure", "expires")}
            for cookie in self.session.cookies
        ]
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.state_path.with_name(self.state_path.name + ".tmp")
        temporary.write_text(json.dumps(self.state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        os.replace(temporary, self.state_path)

    def _post(self, path: str, payload: dict, timeout: int = 30) -> dict:
        response = self.session.post(BASE_URL + path, json=payload, timeout=(10, timeout))
        self._save()
        try:
            result = response.json()
        except ValueError as error:
            raise KukuToolError(
                f"{path}: HTTP {response.status_code}, non-JSON response",
                status_code=response.status_code,
            ) from error
        if not isinstance(result, dict):
            raise KukuToolError(f"{path}: unexpected response format", status_code=response.status_code)
        if not response.ok:
            message = result.get("message") or result.get("error") or response.reason
            reason = result.get("reason") or result.get("code") or ""
            raise KukuToolError(
                f"{path}: HTTP {response.status_code}: {message} {reason}".strip(),
                status_code=response.status_code,
                code=reason or None,
                details=result,
            )
        return result

    def parse(self, text: str, quality: str = "standard", *, captcha_key: str = "", captcha_input: str = "") -> dict:
        if not text or not text.strip():
            raise ValueError("Provide a Douyin link or share text")
        if quality not in ("standard", "hd"):
            raise ValueError("quality must be standard or hd")
        self.session.get(BASE_URL + "/", timeout=(10, 20)).raise_for_status()
        quote = self._post("/api/parse-entitlement-status", {
            "uwx_id": self.state["uwx_id"],
            "page_path": "/",
            "request_url": text,
        })
        if quote.get("success") is not True:
            raise KukuToolError(quote.get("message") or "Cannot confirm parsing entitlement")
        tier = quote.get("data", {}).get("tiers", {}).get(quality, {})
        if float(tier.get("chargeCost") or 0) > 0:
            if quality == "hd":
                return self.parse(text, quality="standard", captcha_key=captcha_key, captcha_input=captcha_input)
            raise KukuToolError("This request requires paid points; no purchase was made")

        ticket = self._post(AUTH_PATH, {"requestURL": text, "pagePath": "/", "mode": "single"})
        if FIELDS["key"] not in ticket or FIELDS["seed"] not in ticket:
            raise KukuToolError("Authorization fields changed; refresh the protocol from the website")
        today = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
        if self.state.get("successCountDate") != today:
            self.state["successCountDate"] = today
            self.state["successCount"] = 0
        params = {
            "requestURL": text,
            "captchaKey": captcha_key,
            "captchaInput": captcha_input,
            "totalSuccessCount": str(self.state["totalSuccessCount"]),
            "successCount": str(self.state["successCount"]),
            "firstSuccessDate": self.state["firstSuccessDate"],
            "pagePath": "/",
            "uwx_id": self.state["uwx_id"],
            "isMobile": "false",
            "geoipIp": "",
            "country_code": None,
            "confirmPurchased": False,
            "qualityTier": quality,
            "quoteToken": quote.get("quoteToken"),
        }
        result = self._post("/api/parse", make_envelope(params, ticket), timeout=90)
        data = decode_result(result)
        self.state["successCount"] += 1
        self.state["totalSuccessCount"] += 1
        if not self.state["firstSuccessDate"]:
            self.state["firstSuccessDate"] = today
        self._save()
        return data

    @staticmethod
    def download(url: str, output: Path, *, proxy: str = "") -> int:
        output = Path(output)
        output.parent.mkdir(parents=True, exist_ok=True)
        partial = output.with_name(output.name + ".part")
        proxies = {"http": proxy, "https": proxy} if proxy else None
        try:
            with requests.get(
                url,
                headers={"User-Agent": "Mozilla/5.0", "Referer": "https://www.douyin.com/"},
                proxies=proxies,
                stream=True,
                timeout=(10, 120),
            ) as response:
                response.raise_for_status()
                content_type = response.headers.get("Content-Type", "").lower()
                if "text/html" in content_type or "application/json" in content_type:
                    raise KukuToolError("The download URL returned a page instead of media")
                total = 0
                with partial.open("wb") as stream:
                    for chunk in response.iter_content(256 * 1024):
                        if chunk:
                            total += len(chunk)
                            stream.write(chunk)
                if not total:
                    raise KukuToolError("The downloaded media is empty")
                expected = response.headers.get("Content-Length")
                if expected and not response.headers.get("Content-Encoding") and total != int(expected):
                    raise KukuToolError("The download was incomplete")
            partial.replace(output)
            return total
        finally:
            partial.unlink(missing_ok=True)


def probe_duration_seconds(media_path: Path) -> float | None:
    """Use ffprobe to determine exact media duration in seconds."""
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                str(media_path),
            ],
            capture_output=True,
            text=True,
            check=False,
            timeout=20,
        )
        val = float((proc.stdout or "").strip())
        return round(val, 2) if val > 0 else None
    except (OSError, ValueError, subprocess.SubprocessError):
        return None


def probe_douyin_uploader(video_id: str, proxy: str = "") -> str | None:
    """Best-effort lightweight fetch of uploader nickname from iesdouyin share page."""
    if not video_id.isdigit():
        return None
    proxies = {"http": proxy, "https": proxy} if proxy else None
    try:
        resp = requests.get(
            f"https://www.iesdouyin.com/share/video/{video_id}/",
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
                    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
                )
            },
            proxies=proxies,
            timeout=10,
        )
        if resp.ok:
            match = _AUTHOR_RE.search(resp.text)
            if match:
                return match.group(1).strip()
    except requests.RequestException:
        pass
    return None


def resolve_douyin(work_dir: Path, row: dict, settings: dict) -> dict:
    """Resolve Douyin metadata via KuKuTool and write work_dir/source.info.json."""
    proxy = ((settings or {}).get("network", {}).get("proxy") or "").strip()
    state_file = work_dir.parent / ".kukutool-session.json"
    client = KukuToolClient(state_file, proxy=proxy)
    parsed = client.parse(row["source_url"], quality="standard")
    stream_url = pick_primary_video_url(parsed)
    raw_title = (parsed.get("title") or "").strip()
    # Strip trailing hashtags if the whole title isn't just hashtags, or keep clean title
    clean_title = re.sub(r"(?:\s+#[^\s#]+)+\s*$", "", raw_title).strip() or raw_title or row["video_id"]
    uploader = (
        parsed.get("author")
        or parsed.get("nickname")
        or parsed.get("uploader")
        or probe_douyin_uploader(str(row.get("video_id", "")), proxy=proxy)
        or "抖音创作者"
    )
    duration_s = parsed.get("duration")
    if isinstance(duration_s, (int, float)) and duration_s > 10000:
        # Milliseconds -> seconds if upstream returned ms
        duration_s = round(float(duration_s) / 1000.0, 2)

    info = {
        "id": row["video_id"],
        "title": clean_title,
        "full_title": raw_title,
        "description": raw_title,
        "uploader": uploader,
        "duration": duration_s,
        "webpage_url": row["source_url"],
        "douyin_stream_url": stream_url,
        "cover": parsed.get("cover"),
        "kukutool": parsed,
    }
    work_dir.mkdir(parents=True, exist_ok=True)
    (work_dir / "source.info.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "source_title": clean_title,
        "uploader": uploader,
        "duration_s": float(duration_s) if isinstance(duration_s, (int, float)) and duration_s > 0 else None,
    }


def download_douyin(work_dir: Path, row: dict, settings: dict, *, media: str) -> Path:
    """Download Douyin MP4 into work/media.mp4 or work/video.mp4 (reusing existing download if present)."""
    work_dir = Path(work_dir)
    work_dir.mkdir(parents=True, exist_ok=True)
    stem = "media" if media == "audio" else "video"
    other_stem = "video" if stem == "media" else "media"
    target = work_dir / f"{stem}.mp4"
    sibling = work_dir / f"{other_stem}.mp4"

    if target.is_file() and target.stat().st_size > 0:
        return target
    if sibling.is_file() and sibling.stat().st_size > 0:
        shutil.copy2(sibling, target)
        return target

    proxy = ((settings or {}).get("network", {}).get("proxy") or "").strip()
    info_path = work_dir / "source.info.json"
    info = json.loads(info_path.read_text(encoding="utf-8")) if info_path.is_file() else {}
    stream_url = info.get("douyin_stream_url")

    def _fetch(url_to_get: str) -> None:
        KukuToolClient.download(url_to_get, target, proxy=proxy)

    try:
        if not stream_url:
            resolve_douyin(work_dir, row, settings)
            info = json.loads(info_path.read_text(encoding="utf-8"))
            stream_url = info["douyin_stream_url"]
        _fetch(stream_url)
    except (KukuToolError, requests.RequestException):
        # CDN link may have expired; re-parse once for a fresh signed URL
        resolve_douyin(work_dir, row, settings)
        info = json.loads(info_path.read_text(encoding="utf-8"))
        _fetch(info["douyin_stream_url"])

    if not info.get("duration"):
        probed = probe_duration_seconds(target)
        if probed:
            info["duration"] = probed
            info_path.write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    return target
