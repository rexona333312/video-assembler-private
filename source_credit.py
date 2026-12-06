"""Keep raw web-page titles off the screen: only short, clean titles and credits survive."""
import re
from urllib.parse import urlsplit

MAX_LENGTH = 40
# Words of shop pages, SEO titles and listing sites; a caption never needs them.
_SEO = re.compile(
    r"\b(book now|tours?|tickets?|buy|shop|sale|deals?|best|top \d+|official site|reviews?|tripadvisor|expedia|"
    r"booking|reddit|pinterest|facebook|instagram|twitter|tiktok|youtube|pdf|download|free|wallpapers?|"
    r"stock (photo|image)s?|alamy|shutterstock|getty ?images|dreamstime|istock|123rf|depositphotos|"
    r"magazine|blog|news|click|guide|things to do|how to|everything you need)\b", re.I)
_SEPARATORS = re.compile(r"\s[|•·–—-]\s|\||»|«|::|\?|!|https?://|www\.|\.(com|org|net|edu|gov)\b", re.I)
_GLUED_REPEAT = re.compile(r"(\b\w{4,})\1\b", re.I)
_IMAGE_EXT = re.compile(r"\.(jpe?g|png|webp|gif|tiff?|bmp|svg)$", re.I)
# Search engines and scrapers find images; they never own them.
_SEARCH_ENGINES = re.compile(r"google|yandex|\bbing\b|duckduckgo|baidu|bright ?data|serp ?api|reserp", re.I)
_NOT_SOURCES = re.compile(r"^(web|internet|unknown|n/?a|none|local|локальный файл)$", re.I)
_UNKNOWN_AUTHOR = re.compile(r"unknown|unbekannt|desconocido|anonymous|anónimo|неизвест", re.I)
_REDIRECT_HOSTS = re.compile(r"(^|\.)(google|yandex|bing|duckduckgo|baidu|brightdata)\.", re.I)
_CDN_HOSTS = re.compile(r"cdn|assets|static|img|image|media|cloudfront|akamai|googleusercontent|fbcdn|twimg|"
                        r"trvl|wp-content|upload\.wikimedia", re.I)


def _collapse(text):
    return " ".join(str(text).split())


def _is_clean(text):
    if not text or len(text) > MAX_LENGTH or _SEO.search(text) or _SEPARATORS.search(text) or _GLUED_REPEAT.search(text):
        return False
    words = [w.casefold() for w in re.findall(r"\w+", text)]
    if not words or len(words) != len(set(words)):
        return False
    if text.count("(") != text.count(")"):
        return False
    return True


def clean_title(raw):
    """A short descriptive title, or None when it looks like a web page/SEO title."""
    if not isinstance(raw, str):
        return None
    text = _collapse(raw)
    if re.match(r"^(file|datei|archivo|fichier|файл):", text, re.I):
        # Wikimedia file names are the photo's own name once the prefix and extension go.
        text = _IMAGE_EXT.sub("", text.split(":", 1)[1]).replace("_", " ").strip()
    elif _IMAGE_EXT.search(text):
        return None
    return text if _is_clean(text) else None


def _domain(url):
    try:
        host = (urlsplit(url).hostname or "").lower()
    except ValueError:
        return None
    if not host or _REDIRECT_HOSTS.search(host) or _CDN_HOSTS.search(host):
        return None
    labels = host.removeprefix("www.").split(".")
    keep = 3 if len(labels) >= 3 and labels[-2] in {"co", "com", "org", "gov", "edu", "ac", "gob"} else 2
    return ".".join(labels[-keep:])


def clean_credit(meta):
    """Short credit (author, archive or the owning domain) or None; never a search engine."""
    if not isinstance(meta, dict):
        return None
    candidates = []
    author = meta.get("author")
    if isinstance(author, str) and author.strip() and not _UNKNOWN_AUTHOR.search(author):
        candidates.append(author)
    for key in ("photo_credit", "credit_text", "credit", "caption_text", "archive"):
        if isinstance(meta.get(key), str):
            candidates.append(meta[key])
    for key in ("page_url", "url"):
        if isinstance(meta.get(key), str):
            domain = _domain(meta[key])
            if domain:
                candidates.append(domain)
    for candidate in candidates:
        text = _collapse(candidate)
        if text and not _NOT_SOURCES.match(text) and not _SEARCH_ENGINES.search(text) and _is_clean(text):
            return text
    return None


def photo_caption(meta):
    """Caption fields for a photo card: caption_title only when clean, photo_credit as a small line."""
    result = {}
    title = clean_title((meta or {}).get("title") or (meta or {}).get("caption_title"))
    if title:
        result["caption_title"] = title
    credit = clean_credit(meta)
    if credit and credit != title:
        result["photo_credit"] = credit
    return result
