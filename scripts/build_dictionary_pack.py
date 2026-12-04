# /// script
# requires-python = ">=3.12"
# dependencies = ["mdict-utils==1.3.14"]
# ///
"""Make a browser dictionary pack from a local MDX and the words in a subtitle."""

import argparse
import json
import re
import shutil
import unicodedata
import zipfile
from contextlib import contextmanager
from html.parser import HTMLParser
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory
from typing import NamedTuple

MAX_PACK_BYTES = 15 * 1024 * 1024
MAX_ENTRY_CHARS = 12_000
MAX_HEADWORD_CHARS = 120
MAX_TERMS = 20_000
LANGUAGES = ("en-zh", "en-en", "zh-en", "zh-zh")
WORD = re.compile(r"[A-Za-z]+(?:['’-][A-Za-z]+)*")
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
CUE_TIME = re.compile(r"^\s*(?:\d+:)?\d{2}:\d{2}[.,]\d{3}\s+-->")
VTT_METADATA = re.compile(r"^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)")
SUFFIXES = (("ies", "y"), ("ied", "y"), ("ying", "ie"), ("ing", ""), ("ing", "e"),
            ("ed", ""), ("ed", "e"), ("es", ""), ("s", ""), ("er", ""), ("est", ""))
BLOCKS = {"article", "blockquote", "br", "dd", "div", "dl", "dt", "h1", "h2", "h3", "hr", "li", "ol", "p", "q",
          "section", "table", "td", "th", "tr", "ul", "expen", "expcn", "explen", "explcn"}
HIDDEN = {"audio", "button", "head", "iframe", "nav", "noscript", "object", "script", "select", "style", "svg",
          "template", "video"}
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source",
             "track", "wbr"}


def normalize(word: str) -> str:
    return unicodedata.normalize("NFC", word).strip().replace("’", "'").lower()


def browser_length(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def clip(text: str, limit: int, suffix: str = "") -> str:
    encoded = text.encode("utf-16-le")
    if len(encoded) <= 2 * limit:
        return text
    return encoded[:2 * (limit - browser_length(suffix))].decode("utf-16-le", errors="ignore").rstrip() + suffix


class Element(NamedTuple):
    tag: str
    classes: set[str]
    hidden: bool
    paragraph: bool


class ArticleText(HTMLParser):
    """Keep the printed text and its paragraph boundaries, including examples."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.elements: list[Element] = []

    def handle_starttag(self, tag, attrs):
        if self.elements and self.elements[-1].hidden:
            if tag not in VOID_TAGS:
                self.elements.append(Element(tag, set(), True, False))
            return
        attrs = dict(attrs)
        classes = set((attrs.get("class") or "").lower().split())
        # Longman 6's header buttons contain entire popup dictionaries (including thousands of repeated examples).
        longman_buttons = ("buttons" in classes and len(self.elements) >= 3
                           and "entryhead" in self.elements[-1].classes and "lm6" in self.elements[-3].classes)
        hidden = tag in HIDDEN or "hidden" in attrs or longman_buttons
        paragraph = not hidden and (tag in BLOCKS or bool(classes & {"def", "defcn", "example"}))
        if tag not in VOID_TAGS:
            self.elements.append(Element(tag, classes, hidden, paragraph))
        if paragraph:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        for index in range(len(self.elements) - 1, -1, -1):
            if self.elements[index].tag == tag:
                if self.elements[index].paragraph:
                    self.parts.append("\n")
                del self.elements[index:]
                return

    def handle_data(self, data):
        if not self.elements or not self.elements[-1].hidden:
            self.parts.append(data)


def article_text(html: str, *, limit: int | None = None) -> str:
    parser = ArticleText()
    parser.feed(html)
    parser.close()
    lines: list[str] = []
    for raw in "".join(parser.parts).splitlines():
        line = " ".join(raw.split())
        if line and (not lines or lines[-1] != line):
            lines.append(line)
    text = "\n".join(lines)
    return text if limit is None else clip(text, limit, "…")


def subtitle_terms(path: Path):
    source = path.read_text(encoding="utf-8-sig")
    if path.suffix.lower() == ".json":
        segments = json.loads(source)
        if not isinstance(segments, list) or any(
            not isinstance(segment, dict) or not isinstance(segment.get("text"), str) for segment in segments
        ):
            raise ValueError(f"字幕 JSON 应为 {{start, end, text}} 段落数组：{path}")
        source = "\n".join(segment["text"] for segment in segments)
    elif path.suffix.lower() == ".vtt":
        # WEBVTT/NOTE/STYLE/REGION blocks and optional cue IDs aren't dialogue.
        source = "\n".join(
            "\n".join(block.splitlines()[index + 1:])
            for block in re.split(r"\n\s*\n", source)
            if not VTT_METADATA.match(block.lstrip())
            for index, line in enumerate(block.splitlines()) if CUE_TIME.match(line)
        )
    else:
        source = "\n".join(line for line in source.splitlines() if not CUE_TIME.match(line))
    return WORD.findall(article_text(source))


def candidates(word: str) -> list[str]:
    result = [word]
    if not WORD.fullmatch(word):
        return result
    for suffix, replacement in SUFFIXES:
        if word.endswith(suffix) and len(word) - len(suffix) >= 2:
            stem = word[:-len(suffix)] + replacement
            if not replacement and len(stem) >= 3 and stem[-1] == stem[-2]:
                result.append(stem[:-1])
            result.append(stem)
    return result


@contextmanager
def mdx_file(path: Path, member: str | None):
    if path.suffix.lower() == ".mdx" and member is None:
        yield path
        return
    if path.suffix.lower() != ".zip":
        raise ValueError("请提供 .mdx 或包含 .mdx 的 .zip 文件；--member 仅用于 ZIP")
    with zipfile.ZipFile(path) as archive:
        dictionaries = [info for info in archive.infolist() if not info.is_dir() and info.filename.lower().endswith(".mdx")]
        if member:
            dictionaries = [info for info in dictionaries if info.filename == member]
        if len(dictionaries) != 1:
            raise ValueError("ZIP 需能唯一选出一个 .mdx；多个词典时用 --member 指定归档内完整文件名")
        # MDX needs a seekable file. Do not extract the archive's paths or its MDD/CSS/JS companions.
        with TemporaryDirectory(prefix="prometheus-mdx-") as temp:
            extracted = Path(temp) / "dictionary.mdx"
            with archive.open(dictionaries[0]) as source, extracted.open("wb") as destination:
                shutil.copyfileobj(source, destination, length=1024 * 1024)
            yield extracted


def select_entries(dictionary, terms: set[str]) -> dict:
    alternatives = {term: candidates(term) for term in sorted(terms)}
    pending = {key for keys in alternatives.values() for key in keys}
    heads: dict[str, str] = {}
    articles: dict[str, str] = {}
    links: dict[str, str] = {}
    searched: set[str] = set()
    for _ in range(5):
        if not pending:
            break
        searched.update(pending)
        for raw_head, raw_article in dictionary.items():
            head = raw_head.decode("utf-8", errors="replace").strip()
            key = normalize(head)
            if key not in pending:
                continue
            article = raw_article.decode("utf-8", errors="replace").strip()
            if article.startswith("@@@LINK="):
                links.setdefault(key, normalize(article.removeprefix("@@@LINK=")))
            elif (key not in articles or head == key and heads[key] != key) and (
                text := article_text(article, limit=MAX_ENTRY_CHARS)
            ):
                heads[key], articles[key] = clip(head, MAX_HEADWORD_CHARS), text
        pending = {target for target in links.values() if target} - searched

    def resolve(key: str):
        seen = set()
        while key not in articles and key in links and key not in seen:
            seen.add(key)
            key = links[key]
        return {"headword": heads[key], "text": articles[key]} if key in articles else None

    entries = {}
    for term, keys in alternatives.items():
        for key in keys:
            if (entry := resolve(key)) is not None:
                entries[term] = entry
                break
    return entries


def write_pack(target: Path, pack: dict) -> int:
    raw = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(raw) > MAX_PACK_BYTES:
        raise ValueError("词典包超过 15 MiB。请拆分字幕，或用 --words 指定较少的词")
    with NamedTemporaryFile(dir=target.parent, prefix=".dictionary-", delete=False) as temp:
        temporary = Path(temp.name)
    try:
        temporary.write_bytes(raw)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)
    return len(raw)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dictionary", type=Path, help="本地 .mdx 或 ZIP")
    parser.add_argument("--member", help="ZIP 中 .mdx 的完整文件名")
    parser.add_argument("--subtitle", type=Path, action="append", default=[], help="SRT/VTT/TXT 或 segments.json，可重复")
    parser.add_argument("--words", type=Path, action="append", default=[], help="UTF-8 词表，每行一个词或词组，可重复")
    parser.add_argument("--id", required=True, help="词典 ID，例如 oxford-en-zh")
    parser.add_argument("--name", required=True, help="选择器里显示的名称")
    parser.add_argument("--language", required=True, choices=LANGUAGES)
    parser.add_argument("--out", type=Path, required=True, help="将 JSON 保存到本地私有目录或忽略的 tmp/")
    args = parser.parse_args()
    if not args.subtitle and not args.words:
        parser.error("至少需要一个 --subtitle 或 --words")
    if len(args.id) > 64 or not SLUG.fullmatch(args.id) or not 0 < browser_length(args.name.strip()) <= 100:
        parser.error("--id 使用不超过 64 字符的小写字母、数字和中划线；--name 需 1–100 字符")
    if args.out.suffix.lower() != ".json" or args.out.resolve() in {
        path.resolve() for path in [args.dictionary, *args.subtitle, *args.words]
    }:
        parser.error("--out 必须是不同于输入文件的 .json 路径")

    try:
        from mdict_utils.base.readmdict import MDX

        terms = {normalize(word) for path in args.subtitle for word in subtitle_terms(path)}
        terms.update(normalize(word) for path in args.words for word in path.read_text(encoding="utf-8-sig").splitlines())
        terms = {term for term in terms if 0 < browser_length(term) <= MAX_HEADWORD_CHARS}
        if not 0 < len(terms) <= MAX_TERMS:
            raise ValueError(f"需要 1–{MAX_TERMS:,} 个有效词；英文字幕可自动提词，中文词请通过 --words 提供")
        with mdx_file(args.dictionary, args.member) as source:
            entries = select_entries(MDX(str(source)), terms)
        if not entries:
            raise ValueError("词典中没有匹配条目，请检查字幕或词表语言")
        size = write_pack(args.out, {
            "version": 1, "id": args.id, "name": args.name.strip(), "language": args.language, "entries": entries,
        })
    except ModuleNotFoundError as error:
        parser.exit(1, f"缺少 MDX 读取依赖：{error}。请用 uv run scripts/build_dictionary_pack.py 启动。\n")
    except (AssertionError, EOFError, OSError, RuntimeError, ValueError, zipfile.BadZipFile) as error:
        parser.exit(1, f"生成词典包失败：{error or type(error).__name__}\n")
    print(f"{args.out}: {len(entries)}/{len(terms)} 个查询词，{size:,} 字节")


if __name__ == "__main__":
    main()
