# /// script
# requires-python = ">=3.12"
# dependencies = ["mdict-utils==1.3.14"]
# ///
"""Make a browser dictionary pack from a local MDX (e.g. F:\\mdx) and subtitle vocabularies."""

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
PRESETS: dict[str, tuple[str, str, str]] = {
    "longman-6": ("longman-6", "朗文 6 双解", "en-zh"),
    "oxford-10": ("oxford-10", "牛津高阶 10 双解", "en-zh"),
    "collins": ("collins-cobuild", "柯林斯 COBUILD 双解", "en-zh"),
    "merriam-webster": ("mw-2026", "韦氏大学词典 2026", "en-en"),
    "sio": ("sio-bilingual", "SIO 双向双解", "en-zh"),
}
WORD = re.compile(r"[A-Za-z]+(?:['’-][A-Za-z]+)*")
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
CUE_TIME = re.compile(r"^\s*(?:\d+:)?\d{2}:\d{2}[.,]\d{3}\s+-->")
VTT_METADATA = re.compile(r"^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)")
IPA_SLASH = re.compile(r"/[^/\n]{1,48}/")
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


class OxfordArticle(HTMLParser):
    """Read the lemma, pronunciation, senses and examples from an OALECD10 record."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, set[str]]] = []
        self.title: list[str] = []
        self.part: list[str] = []
        self.phones: list[list[str]] = []
        self.senses: list[dict] = []

    def handle_starttag(self, tag, attrs):
        classes = set((dict(attrs).get("class") or "").split())
        if tag not in VOID_TAGS:
            self.stack.append((tag, classes))
        if "t-phon" in classes:
            self.phones.append([])
        if "t-def" in classes:
            self.senses.append({"en": [], "zh": [], "examples": []})
        if "t-x" in classes and self.senses:
            self.senses[-1]["examples"].append({"en": [], "zh": []})

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        context = set().union(*(classes for _, classes in self.stack))
        if "t-h" in context:
            self.title.append(data)
        if "t-pos" in context:
            self.part.append(data)
        if "t-phon" in context and self.phones:
            self.phones[-1].append(data)
        if not self.senses or not context & {"t-eng", "t-chn"}:
            return
        language = "zh" if "t-chn" in context else "en"
        sense = self.senses[-1]
        if "t-def" in context:
            sense[language].append(data)
        elif "t-x" in context and sense["examples"]:
            sense["examples"][-1][language].append(data)

    def entry(self) -> dict | None:
        def joined(parts):
            return " ".join("".join(parts).split())

        senses = []
        for sense in self.senses:
            definition, translation = joined(sense["en"]), joined(sense["zh"])
            if not definition and not translation:
                continue
            lines = [f"{len(senses) + 1}. {translation or definition}"]
            if translation and definition:
                lines.append(definition)
            for example in sense["examples"][:2]:
                english, chinese = joined(example["en"]), joined(example["zh"])
                if english:
                    lines.append("例句 " + english)
                if chinese:
                    lines.append(chinese)
            senses.append("\n".join(lines))
        headword = joined(self.title)
        if not headword or not senses:
            return None
        part = joined(self.part)
        text = "\n\n".join(([part] if part else []) + senses)
        phones = list(dict.fromkeys(value for group in self.phones if (value := joined(group))))
        entry = {"headword": clip(headword, MAX_HEADWORD_CHARS), "text": clip(text, MAX_ENTRY_CHARS, "…")}
        if phones:
            entry["phonetic"] = " · ".join(phones[:2])
        return entry


class LongmanArticle(HTMLParser):
    """Structured extractor for Longman 6 Bilingual (lm6) MDX HTML."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack: list[tuple[str, set[str], bool]] = []
        self.head: list[str] = []
        self.pos: list[str] = []
        self.phones: list[str] = []
        self.senses: list[dict] = []

    def handle_starttag(self, tag, attrs):
        parent_hidden = bool(self.stack and self.stack[-1][2])
        attrs_map = dict(attrs)
        classes = set((attrs_map.get("class") or "").lower().split())
        longman_buttons = ("buttons" in classes and any("entryhead" in c for _, c, _ in self.stack))
        hidden = parent_hidden or tag in HIDDEN or "hidden" in attrs_map or longman_buttons
        if tag not in VOID_TAGS:
            self.stack.append((tag, classes, hidden))
        if hidden:
            return
        if "sense" in classes:
            self.senses.append({"en": [], "zh": [], "examples": []})
        elif tag in {"expen", "explen"} or "exa" in classes or "example" in classes:
            if not self.senses:
                self.senses.append({"en": [], "zh": [], "examples": []})
            self.senses[-1]["examples"].append({"en": [], "zh": []})

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        if not self.stack or self.stack[-1][2]:
            return
        tags = {t for t, _, _ in self.stack}
        classes = set().union(*(c for _, c, _ in self.stack))
        if "hwd" in classes or ("entryhead" in classes and not (classes & {"pron", "proncodes", "pos", "gram"})):
            for match in IPA_SLASH.findall(data):
                self.phones.append(match)
            cleaned = IPA_SLASH.sub("", data)
            if cleaned.strip():
                self.head.append(cleaned)
        if classes & {"pron", "proncodes"}:
            self.phones.append(data)
        if classes & {"pos", "lm5pp_pos"}:
            self.pos.append(data)
        if not self.senses:
            return
        sense = self.senses[-1]
        if tags & {"expcn", "explcn"} or "exa_cn" in classes or "tran" in classes:
            if not sense["examples"]:
                sense["examples"].append({"en": [], "zh": []})
            sense["examples"][-1]["zh"].append(data)
        elif tags & {"expen", "explen"} or classes & {"exa", "example"}:
            if not sense["examples"]:
                sense["examples"].append({"en": [], "zh": []})
            sense["examples"][-1]["en"].append(data)
        elif "defcn" in classes:
            sense["zh"].append(data)
        elif "def" in classes:
            sense["en"].append(data)

    def entry(self, fallback_head: str) -> dict | None:
        def joined(parts):
            return " ".join("".join(parts).split())

        senses = []
        for sense in self.senses:
            en, zh = joined(sense["en"]), joined(sense["zh"])
            if not en and not zh:
                continue
            lines = [f"{len(senses) + 1}. {zh or en}"]
            if zh and en:
                lines.append(en)
            for ex in sense["examples"][:2]:
                ex_en, ex_zh = joined(ex["en"]), joined(ex["zh"])
                if ex_en:
                    lines.append("例句 " + ex_en)
                if ex_zh:
                    lines.append(ex_zh)
            senses.append("\n".join(lines))
        if not senses:
            return None
        headword = joined(self.head) or fallback_head
        pos = joined(self.pos)
        text = "\n\n".join(([pos] if pos else []) + senses)
        entry = {"headword": clip(headword, MAX_HEADWORD_CHARS), "text": clip(text, MAX_ENTRY_CHARS, "…")}
        phones = list(dict.fromkeys(p.strip() for p in self.phones if p.strip()))
        if phones:
            phonetic = " · ".join(phones[:2])
            entry["phonetic"] = phonetic if phonetic.startswith(("/", "[")) else f"/{phonetic}/"
        return entry


def read_article(head: str, html: str) -> dict | None:
    if "t-oalecd10" in html:
        parser = OxfordArticle()
        parser.feed(html)
        parser.close()
        if entry := parser.entry():
            return entry
    if 'class="lm6"' in html or "class='lm6'" in html or " lm6" in html:
        parser_lm = LongmanArticle()
        parser_lm.feed(html)
        parser_lm.close()
        if entry := parser_lm.entry(head):
            return entry
    if text := article_text(html, limit=MAX_ENTRY_CHARS):
        result: dict[str, str] = {"headword": clip(head, MAX_HEADWORD_CHARS), "text": text}
        first_line = text.splitlines()[0] if text else ""
        if ipa := IPA_SLASH.search(first_line):
            result["phonetic"] = ipa.group(0)
        return result
    return None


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


def discover_content_subtitles(content_dir: Path) -> list[Path]:
    found: list[Path] = []
    if not content_dir.is_dir():
        return found
    for item in sorted(content_dir.iterdir()):
        if not item.is_dir():
            continue
        for name in ("segments.json", "subtitles.srt", "subtitles.txt"):
            candidate = item / name
            if candidate.is_file():
                found.append(candidate)
                break
    return found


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
    articles: dict[str, dict] = {}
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
            elif (key not in articles or head == key and heads[key] != key) and (entry := read_article(head, article)):
                heads[key], articles[key] = head, entry
        pending = {target for target in links.values() if target} - searched

    def resolve(key: str):
        seen = set()
        while key not in articles and key in links and key not in seen:
            seen.add(key)
            key = links[key]
        return articles.get(key)

    entries = {}
    for term, keys in alternatives.items():
        for key in keys:
            if (entry := resolve(key)) is not None:
                if entry["headword"].lower().startswith("hkouplink"):
                    entry = {**entry, "headword": term}
                entries[term] = entry
                break
    return entries


def write_pack(target: Path, pack: dict) -> int:
    raw = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if len(raw) > MAX_PACK_BYTES:
        raise ValueError("词典包超过 15 MiB。请拆分字幕，或用 --words 指定较少的词")
    target.parent.mkdir(parents=True, exist_ok=True)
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
    parser.add_argument("dictionary", type=Path, help="本地 .mdx 或 ZIP（例如 F:/mdx/朗文6双解.zip）")
    parser.add_argument("--member", help="ZIP 中 .mdx 的完整文件名")
    parser.add_argument("--preset", choices=tuple(PRESETS.keys()), help="常用词典预设（自动填充 id / name / language）")
    parser.add_argument("--content-dir", type=Path, help="自动扫描整个 content/ 目录下所有笔记字幕词汇")
    parser.add_argument("--subtitle", type=Path, action="append", default=[], help="SRT/VTT/TXT 或 segments.json，可重复")
    parser.add_argument("--words", type=Path, action="append", default=[], help="UTF-8 词表，每行一个词或词组，可重复")
    parser.add_argument("--id", help="词典 ID，例如 oxford-10")
    parser.add_argument("--name", help="选择器里显示的名称")
    parser.add_argument("--language", choices=LANGUAGES)
    parser.add_argument("--out", type=Path, required=True, help="将 JSON 保存到本地私有目录或忽略的 tmp/")
    args = parser.parse_args()

    preset = PRESETS.get(args.preset) if args.preset else None
    pack_id = args.id or (preset[0] if preset else None)
    pack_name = args.name or (preset[1] if preset else None)
    pack_lang = args.language or (preset[2] if preset else None)
    if not pack_id or not pack_name or not pack_lang:
        parser.error("请指定 --preset，或同时提供 --id、--name、--language")

    subtitles = [*args.subtitle, *(discover_content_subtitles(args.content_dir) if args.content_dir else [])]
    if not subtitles and not args.words:
        parser.error("至少需要一个 --subtitle、--content-dir 或 --words")
    if len(pack_id) > 64 or not SLUG.fullmatch(pack_id) or not 0 < browser_length(pack_name.strip()) <= 100:
        parser.error("--id 使用不超过 64 字符的小写字母、数字和中划线；--name 需 1–100 字符")
    if args.out.suffix.lower() != ".json" or args.out.resolve() in {
        path.resolve() for path in [args.dictionary, *subtitles, *args.words]
    }:
        parser.error("--out 必须是不同于输入文件的 .json 路径")

    try:
        from mdict_utils.base.readmdict import MDX

        terms = {normalize(word) for path in subtitles for word in subtitle_terms(path)}
        terms.update(normalize(word) for path in args.words for word in path.read_text(encoding="utf-8-sig").splitlines())
        terms = {term for term in terms if 0 < browser_length(term) <= MAX_HEADWORD_CHARS}
        if not 0 < len(terms) <= MAX_TERMS:
            raise ValueError(f"需要 1–{MAX_TERMS:,} 个有效词；英文字幕可自动提词，中文词请通过 --words 提供")
        with mdx_file(args.dictionary, args.member) as source:
            entries = select_entries(MDX(str(source)), terms)
        if not entries:
            raise ValueError("词典中没有匹配条目，请检查字幕或词表语言")
        size = write_pack(args.out, {
            "version": 1, "id": pack_id, "name": pack_name.strip(), "language": pack_lang, "entries": entries,
        })
    except ModuleNotFoundError as error:
        parser.exit(1, f"缺少 MDX 读取依赖：{error}。请用 uv run scripts/build_dictionary_pack.py 启动。\n")
    except (AssertionError, EOFError, OSError, RuntimeError, ValueError, zipfile.BadZipFile) as error:
        parser.exit(1, f"生成词典包失败：{error or type(error).__name__}\n")
    print(f"{args.out}: {len(entries)}/{len(terms)} 个查询词，{size:,} 字节")


if __name__ == "__main__":
    main()
