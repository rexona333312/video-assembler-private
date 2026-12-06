"""Episode passport: the theme and base seed that travel from the project/plan to every Remotion render."""
from contextlib import contextmanager
from contextvars import ContextVar
import hashlib

# Theme names must match THEMES in assets/remotion/paper_card/src/Theme.jsx.
# backdrop — surface texture behind graphic scenes; archive_paper — surface under archive photo cards.
THEMES = {
    "neutral": {"description": "Нейтральный документальный: красный акцент, жёлтый маркер, сепийная подложка",
                "backdrop": "remotion/paper_card/public/vintage11.png", "archive_paper": "paper/paper2.jpg"},
    "horror": {"description": "Холодный и тревожный: тёмная сине-серая подложка, кровавый акцент, сильное зерно",
               "backdrop": "paper/paper2.jpg", "archive_paper": "paper/paper2.jpg"},
    "paleo": {"description": "Полевой блокнот: песок, охра и янтарь, тёплая подложка, спокойный темп",
              "backdrop": "remotion/paper_card/public/vintage11.png", "archive_paper": "paper/paper1.jpg"},
    "celebrity": {"description": "Журнальный глянец: тёплый чёрный, золото и белый, живой темп",
                  "backdrop": "paper/paper3.jpg", "archive_paper": "paper/paper3.jpg"},
}
DEFAULT_THEME = "neutral"
DEFAULT_EPISODE = {"theme": DEFAULT_THEME, "seed": 0}
EPISODE_SCHEMA = {"type": "object", "properties": {
    "theme": {"type": "string", "enum": list(THEMES)}, "seed": {"type": "integer"}},
    "required": ["theme", "seed"], "additionalProperties": False}

_current = ContextVar("episode", default=None)


def normalize_episode(value=None, fallback=None):
    """Validate an episode passport; missing fields fall back to the project, then to neutral/0."""
    base = dict(DEFAULT_EPISODE)
    for source in (fallback, value):
        if source is None:
            continue
        if not isinstance(source, dict):
            raise ValueError("episode: нужен объект {theme, seed}")
        if "theme" in source and source["theme"] not in (None, ""):
            if source["theme"] not in THEMES:
                raise ValueError(f"episode.theme: выбери {'/'.join(THEMES)}")
            base["theme"] = source["theme"]
        if "seed" in source and source["seed"] is not None:
            seed = source["seed"]
            if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed <= 2**31 - 1:
                raise ValueError("episode.seed: целое число 0..2147483647")
            base["seed"] = seed
    return base


def seed_from_text(text):
    return int.from_bytes(hashlib.sha256(str(text).encode()).digest()[:4], "big") & 0x7FFFFFFF


def theme_asset(episode, key):
    return THEMES[normalize_episode(episode)["theme"]][key]


def catalog():
    return {name: theme["description"] for name, theme in THEMES.items()}


@contextmanager
def active_episode(episode):
    token = _current.set(normalize_episode(episode))
    try:
        yield _current.get()
    finally:
        _current.reset(token)


def current_episode():
    return _current.get()
