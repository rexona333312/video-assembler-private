"""Episode passport: how one episode looks, opens and moves, on top of the shared channel DNA.

The passport travels from the project/plan to every Remotion render (theme, seed, motion profile) and to the
planner and plan checker (hook style, module pool, density). `channel_history.json` remembers the passports
of finished episodes so the next one does not repeat the last two or three.
"""
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import tempfile

# Theme names must match THEMES in assets/remotion/paper_card/src/Theme.jsx.
# backdrop — surface behind graphic scenes; archive_paper — surface under archive photo cards
# (Theme.jsx grades it and the blurred footage per theme, so every theme gets its own archive look).
THEMES = {
    "neutral": {"description": "Нейтральный документальный: красный акцент, жёлтый маркер, сепийная подложка",
                "backdrop": "remotion/paper_card/public/vintage11.png", "archive_paper": "paper/paper1.jpg"},
    "horror": {"description": "Холодный и тревожный: тёмная сине-серая подложка, кровавый акцент, сильное зерно",
               "backdrop": "paper/paper2.jpg", "archive_paper": "paper/paper2.jpg"},
    "paleo": {"description": "Полевой блокнот: песок, охра и янтарь, тёплая подложка, спокойный темп",
              "backdrop": "remotion/paper_card/public/vintage11.png", "archive_paper": "paper/paper4.jpg"},
    "celebrity": {"description": "Журнальный глянец: тёплый чёрный, золото и белый, живой темп",
                  "backdrop": "paper/paper3.jpg", "archive_paper": "paper/paper3.jpg"},
}
DEFAULT_THEME = "neutral"

# The first 45–60 seconds of an episode.
HOOK_SECONDS = 55
# Styleguide v14: the first 25 seconds are the thumbnail coming alive (cold open); no inserts, cards or heavy text there.
COLD_OPEN_SECONDS = 25
HOOK_STYLES = {
    "cold_clean_cinema": {"description": "Холодный чистый кинематограф: почти без графики, видео и голос держат зрителя; "
                                         "не больше одной короткой текстовой вставки, первая графика — опорное слово",
                          "modules": ["chapter_heading", "marker", "title_card"], "graphics_max": .2},
    "dossier_zoom": {"description": "Досье: документы, портреты и архив приближаются к детали; выделение маркером "
                                    "того, что произносит диктор",
                     "modules": ["document_focus", "photo_dissection", "portrait_profile", "detail_callouts", "marker",
                                 "paper_card"],
                     "graphics_max": .55},
    "stat_impact": {"description": "Удар цифрой: сразу после холодного открытия (после 0:25) — одно число или дата "
                                   "крупно, затем видео; цифры только из речи",
                    "modules": ["stat_callout", "date_countback", "data_comparison", "impact_typewriter"],
                    "graphics_max": .5},
    "contrast_cut": {"description": "Контраст на жёстких склейках: тогда/сейчас, версия/версия, вопрос; короткие "
                                    "плашки встык с речью",
                     "modules": ["text_highlight_split", "paired_evidence", "split_compare", "question_panel",
                                 "fracture_words", "lower_third_contrast"], "graphics_max": .45},
}

# Physics names must match MOTION_PROFILES in Theme.jsx. arrival — multiplier on default entrance length,
# lead — frames the element arrives before its anchor word, sfx_cooldown — seconds between accent sounds.
MOTION_PROFILES = {
    "editorial_crisp": {"description": "Чёткая редакционная подача: быстрый вход с долгим доводом, ровный ритм",
                        "arrival": 1.0, "lead": 4, "sfx_cooldown": 3.0},
    "snappy_doc": {"description": "Живой док: короткие резкие входы, частые лёгкие акценты",
                   "arrival": .75, "lead": 3, "sfx_cooldown": 2.5},
    "heavy_cinematic": {"description": "Тяжёлое кино: медленные весомые входы с разгоном, редкие сильные удары",
                        "arrival": 1.4, "lead": 7, "sfx_cooldown": 4.5},
    "hard_cut_punch": {"description": "Жёсткие склейки: элементы появляются встык за 0–2 кадра, без вылета",
                       "arrival": .45, "lead": 0, "sfx_cooldown": 2.0},
}
DEFAULT_PROFILE = "editorial_crisp"
ENERGIES = ("breather", "context", "emphasis", "impact")
# Entrance length per scene role, on top of the profile.
ENERGY_ARRIVAL = {"breather": 1.25, "context": 1.0, "emphasis": .85, "impact": .55}

# Modules: the families the planner chooses from. A family groups templates that read as one device on screen.
# fullscreen — the module replaces the frame (photo or data scene), so it counts as a change of plane.
MODULES = {
    "paper_card": {"kind": "scene", "fullscreen": True,
                   "templates": ["paper_card_top_right", "paper_card_bottom_left", "paper_card_bottom"],
                   "description": "фото-карточка на подложке; в сборке — архивная подача реального фото"},
    "photo_still": {"kind": "scene", "fullscreen": True, "templates": [],
                    "description": "реальное фото в тёмном паспарту или в редакционной рамке (still_treatments)"},
    "photo_entrance": {"kind": "scene", "fullscreen": True, "templates": ["blur-in", "fade-in", "scale-in", "spring-in"],
                       "description": "простой вход фотографии"},
    "photo_carousel": {"kind": "scene", "fullscreen": True,
                       "templates": ["photo_carousel_dark", "photo_carousel_editorial", "photo_carousel_film",
                                     "photo_carousel_paper"], "description": "последовательная смена фото одного объекта"},
    "evidence_board": {"kind": "scene", "fullscreen": True, "templates": ["evidence_board"],
                       "description": "накопление независимых доказательств"},
    "stat_callout": {"kind": "scene", "fullscreen": False, "templates": ["stat_callout"],
                     "description": "один числовой факт"},
    "data_comparison": {"kind": "scene", "fullscreen": True, "templates": ["data_comparison"],
                        "description": "2–5 сравнимых величин"},
    "document_focus": {"kind": "scene", "fullscreen": True, "templates": ["document_focus"],
                       "description": "приближение к читаемому документу"},
    "portrait_profile": {"kind": "scene", "fullscreen": True, "templates": ["portrait_profile"],
                         "description": "портрет с именем и пояснением"},
    "map": {"kind": "scene", "fullscreen": True, "templates": ["map_geographic", "map_annotations"],
            "description": "география, точки и маршруты"},
    "history_timeline": {"kind": "scene", "fullscreen": True, "templates": ["history_timeline"],
                         "description": "лента времени"},
    "person_intro": {"kind": "scene", "fullscreen": True,
                     "templates": ["person_intro_left", "person_intro_center", "person_intro_right"],
                     "description": "представление человека с вырезанным фоном"},
    "chapter_heading": {"kind": "scene", "fullscreen": False, "templates": ["chapter_heading"],
                        "description": "заголовок главы"},
    "date_countback": {"kind": "scene", "fullscreen": False, "templates": ["date_countback", "date_interval"],
                       "description": "дата или интервал лет"},
    "editorial_statement": {"kind": "scene", "fullscreen": False, "templates": ["editorial_statement", "echo_statement"],
                            "description": "короткое утверждение с выделением"},
    "paired_evidence": {"kind": "scene", "fullscreen": True, "templates": ["paired_evidence", "split_verdict"],
                        "description": "сравнение двух фото/версий"},
    "photo_dissection": {"kind": "scene", "fullscreen": True, "templates": ["photo_dissection"],
                         "description": "полноэкранный разбор реального фото/документа: наезд к детали, метка, "
                                        "тег 2–5 слов, кредит; ИИ-видео на экране нет"},
    "split_compare": {"kind": "scene", "fullscreen": True, "templates": ["split_compare"],
                      "description": "чистый документальный сплит 50/50 или 60/40 двух кадров (фото/фото, фото/стоп-кадр, "
                                     "было/стало) с жёсткой линией раздела и подписями до 4 слов"},
    "text_highlight_split": {"kind": "scene", "fullscreen": False, "templates": ["text_highlight_split"],
                             "description": "фраза с выделением и разделением кадра"},
    "lower_third_contrast": {"kind": "scene", "fullscreen": False, "templates": ["lower_third_contrast"],
                             "description": "нижняя плашка с контрастными сегментами"},
    "bullet_panel": {"kind": "scene", "fullscreen": False, "templates": ["bullet_panel", "corner_section"],
                     "description": "панель пунктов или угловой раздел"},
    "detail_callouts": {"kind": "scene", "fullscreen": False, "templates": ["detail_callouts", "object_pointer"],
                        "description": "выноски к деталям кадра"},
    "marker": {"kind": "text", "fullscreen": False, "templates": ["marker_highlight", "selective_marker"],
               "description": "маркер на 2–5 опорных словах"},
    "question_panel": {"kind": "text", "fullscreen": False, "templates": ["question_panel_top", "question_panel_bottom"],
                       "description": "короткий вопрос"},
    "impact_typewriter": {"kind": "text", "fullscreen": False, "templates": ["impact_typewriter"],
                          "description": "до 4 ударных слов"},
    "speech_words": {"kind": "text", "fullscreen": False, "templates": ["speech_words_grid", "speech_words_overlay"],
                     "description": "опорные слова речи"},
    "title_card": {"kind": "text", "fullscreen": False, "templates": ["title_card"], "description": "титр"},
    "fracture_words": {"kind": "text", "fullscreen": False, "templates": ["fracture_words"],
                       "description": "разлом слова"},
}
TEMPLATE_MODULE = {template: name for name, module in MODULES.items() for template in module["templates"]}
# Modules an episode may switch off completely, so whole episodes feel different.
BANNABLE = ("photo_carousel", "paper_card", "evidence_board", "speech_words", "fracture_words", "photo_entrance")
POOL_SIZE = (7, 10)
# VarAgent already cuts a dynamic, multi-shot picture: the documentary target is 18–28 % active motion graphics.
DOC_DENSITY_RANGE = (18, 28)
DENSITY_BANDS = {"cold_clean_cinema": (18, 21), "dossier_zoom": (22, 28), "stat_impact": (20, 26),
                 "contrast_cut": (20, 26)}
# Passports written before the documentary calibration (35–55 %) stay valid and keep their own target.
LEGACY_DENSITY_MIN = 35
DENSITY_RANGE = (10, 55)

# Old projects have no hook style: no opening rule is imposed on them.
DEFAULT_EPISODE = {"theme": DEFAULT_THEME, "seed": 0, "hook_style": None,
                   "motion_profile": DEFAULT_PROFILE, "density_target": 45,
                   "allowed_modules": None, "banned_modules": []}
_module_list = {"type": "array", "items": {"type": "string", "enum": list(MODULES)}}
EPISODE_SCHEMA = {"type": "object", "properties": {
    "theme": {"type": "string", "enum": list(THEMES)}, "seed": {"type": "integer"},
    "hook_style": {"type": "string", "enum": list(HOOK_STYLES)},
    "motion_profile": {"type": "string", "enum": list(MOTION_PROFILES)},
    "density_target": {"type": "integer"},
    "allowed_modules": _module_list, "banned_modules": _module_list},
    "required": ["theme", "seed", "hook_style", "motion_profile", "density_target", "allowed_modules", "banned_modules"],
    "additionalProperties": False}

_current = ContextVar("episode", default=None)
_scene = ContextVar("scene_energy", default=None)


def _modules(value, label):
    if not isinstance(value, list) or any(not isinstance(m, str) or m not in MODULES for m in value):
        raise ValueError(f"episode.{label}: список модулей из {'/'.join(MODULES)}")
    return list(dict.fromkeys(value))


def normalize_episode(value=None, fallback=None):
    """Validate a passport; missing fields fall back to the project passport, then to the defaults.

    Old projects and plans carry only {theme, seed}: they get the default hook, profile, density and the
    full module pool, which keeps their behaviour."""
    base = {**DEFAULT_EPISODE, "banned_modules": []}
    for source in (fallback, value):
        if source is None:
            continue
        if not isinstance(source, dict):
            raise ValueError("episode: нужен объект {theme, seed, …}")
        if source.get("theme") not in (None, ""):
            if source["theme"] not in THEMES:
                raise ValueError(f"episode.theme: выбери {'/'.join(THEMES)}")
            base["theme"] = source["theme"]
        if source.get("seed") is not None:
            seed = source["seed"]
            if isinstance(seed, bool) or not isinstance(seed, int) or not 0 <= seed <= 2**31 - 1:
                raise ValueError("episode.seed: целое число 0..2147483647")
            base["seed"] = seed
        for key, choices in (("hook_style", HOOK_STYLES), ("motion_profile", MOTION_PROFILES)):
            if source.get(key) not in (None, ""):
                if source[key] not in choices:
                    raise ValueError(f"episode.{key}: выбери {'/'.join(choices)}")
                base[key] = source[key]
        if source.get("density_target") is not None:
            density = source["density_target"]
            if isinstance(density, bool) or not isinstance(density, (int, float)) or not DENSITY_RANGE[0] <= density <= DENSITY_RANGE[1]:
                raise ValueError(f"episode.density_target: {DENSITY_RANGE[0]}–{DENSITY_RANGE[1]} (% графики)")
            base["density_target"] = int(round(density))
        if source.get("allowed_modules") is not None:
            allowed = _modules(source["allowed_modules"], "allowed_modules")
            # An empty list from an old client means "not chosen", not "nothing allowed".
            base["allowed_modules"] = allowed or None
        if source.get("banned_modules") is not None:
            base["banned_modules"] = _modules(source["banned_modules"], "banned_modules")
    if base["allowed_modules"]:
        base["allowed_modules"] = [m for m in base["allowed_modules"] if m not in base["banned_modules"]]
    return base


def seed_from_text(text):
    return int.from_bytes(hashlib.sha256(str(text).encode()).digest()[:4], "big") & 0x7FFFFFFF


def theme_asset(episode, key):
    return THEMES[normalize_episode(episode)["theme"]][key]


def catalog():
    return {name: theme["description"] for name, theme in THEMES.items()}


def passport_catalog():
    """What the planner may read about passports: descriptions only, no internal numbers."""
    return {"themes": catalog(),
            "hook_styles": {k: v["description"] for k, v in HOOK_STYLES.items()},
            "motion_profiles": {k: v["description"] for k, v in MOTION_PROFILES.items()},
            "modules": {k: {"templates": v["templates"], "kind": v["kind"], "fullscreen": v["fullscreen"],
                            "description": v["description"]} for k, v in MODULES.items()}}


def module_of(template):
    return TEMPLATE_MODULE.get(template)


def allowed_templates(episode):
    """Templates of the episode's pool; None when the passport does not limit the pool (old projects)."""
    episode = normalize_episode(episode)
    if not episode["allowed_modules"]:
        return None
    return {t for m in episode["allowed_modules"] for t in MODULES[m]["templates"]}


# ----- channel memory -----

def _unit(*parts):
    digest = hashlib.sha256("|".join(map(str, parts)).encode()).digest()
    return int.from_bytes(digest[:8], "big") / 2**64


def _seeded_order(seed, label, options):
    return sorted(options, key=lambda option: _unit(seed, label, option))


def history_path():
    configured = os.environ.get("CHANNEL_HISTORY_PATH", "").strip()
    if configured:
        return Path(configured).expanduser()
    from config import OUTPUT_DIR
    return Path(OUTPUT_DIR) / "channel_history.json"


def load_history(path=None):
    path = Path(path) if path else history_path()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"episodes": []}
    except (OSError, ValueError) as exc:
        raise ValueError(f"Память канала {path} повреждена: {exc}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("episodes"), list):
        raise ValueError(f"Память канала {path}: нужен объект с массивом episodes")
    return data


def dominant_modules(chunks=(), text_cues=(), top=3, treatments=None):
    """The modules an episode leaned on most: by on-screen time, scenes and text alike.

    `treatments` — photo treatments the builder chose by itself ({index: treatment}); explicit ones are in params."""
    seconds = {}
    for index, chunk in enumerate(chunks or ()):
        module = module_of(chunk.get("template")) if chunk.get("template") else None
        treatment = chunk.get("params", {}).get("still_treatment") or (treatments or {}).get(index)
        module = module or {"archive_card": "paper_card", "dark_mat": "photo_still",
                            "editorial_frame": "photo_still"}.get(treatment)
        if module:
            seconds[module] = seconds.get(module, 0) + float(chunk.get("end", 0)) - float(chunk.get("start", 0))
    for cue in text_cues or ():
        module = module_of(cue.get("template"))
        if module:
            seconds[module] = seconds.get(module, 0) + float(cue.get("end", 0)) - float(cue.get("start", 0))
    ranked = sorted(seconds.items(), key=lambda item: (-item[1], item[0]))
    return [name for name, _ in ranked[:top]], {k: round(v, 2) for k, v in ranked}


def record_episode(passport, project="", chunks=(), text_cues=(), path=None, title=""):
    """Append a finished episode; one entry per project (a re-record replaces it)."""
    path = Path(path) if path else history_path()
    history = load_history(path)
    from still_treatment import plan_treatments  # the same automatic photo treatments the builder uses
    episode = normalize_episode(passport)
    chunks = list(chunks or ())
    from plan_rules import archive_limit
    total = max((float(c.get("end", 0)) for c in chunks), default=0)
    automatic = plan_treatments(chunks, episode["seed"], banned=episode["banned_modules"],
                                archive_limit=archive_limit(total)) if chunks else {}
    dominant, usage = dominant_modules(chunks, text_cues, treatments=automatic)
    entry = {"project": str(project), "title": str(title)[:200],
             "recorded_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
             "passport": normalize_episode(passport), "dominant_modules": dominant, "module_seconds": usage}
    episodes = [e for e in history["episodes"] if not (project and e.get("project") == str(project))]
    episodes.append(entry)
    history["episodes"] = episodes[-50:]
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False, suffix=".tmp") as file:
        json.dump(history, file, ensure_ascii=False, indent=2)
    os.replace(file.name, path)
    return entry


def recent_episodes(history, project="", count=3):
    """Latest finished episodes of other projects: re-importing a project must not avoid itself."""
    return [e for e in (history or {}).get("episodes", []) if not (project and e.get("project") == str(project))][-count:]


def next_passport(history=None, seed=0, project="", overrides=None):
    """A new passport that differs from the last episodes of the channel.

    Theme, hook style and motion profile avoid the last two episodes; modules the last three episodes
    leaned on are left out of this episode's pool. Everything else is seeded, so one project keeps its passport."""
    recent = recent_episodes(history, project, 3)
    last_two = recent[-2:]
    overrides = {k: v for k, v in (overrides or {}).items() if v not in (None, "", [])}

    def choose(key, options):
        if key in overrides:
            return overrides[key]
        used = {e.get("passport", {}).get(key) for e in last_two}
        fresh = [o for o in options if o not in used] or list(options)
        return _seeded_order(seed, key, fresh)[0]

    theme = choose("theme", THEMES)
    hook = choose("hook_style", HOOK_STYLES)
    profile = choose("motion_profile", MOTION_PROFILES)
    if "banned_modules" in overrides:
        banned = list(overrides["banned_modules"])
    else:
        # The modules this hook needs are never banned; the last episode's bans rotate out.
        previous_bans = set(last_two[-1].get("passport", {}).get("banned_modules", [])) if last_two else set()
        candidates = [m for m in BANNABLE if m not in HOOK_STYLES[hook]["modules"]]
        fresh = [m for m in candidates if m not in previous_bans] or candidates
        banned = _seeded_order(seed, "ban", fresh)[:1 + (_unit(seed, "ban-count") < .5)]
    if "allowed_modules" in overrides:
        allowed = [m for m in overrides["allowed_modules"] if m not in banned]
    else:
        tired = {m for e in recent for m in e.get("dominant_modules", [])}
        size = POOL_SIZE[0] + int(_unit(seed, "pool-size") * (POOL_SIZE[1] - POOL_SIZE[0] + 1))
        open_modules = [m for m in MODULES if m not in banned]
        hook_core = [m for m in HOOK_STYLES[hook]["modules"] if m in open_modules]
        # Two to three of the hook's own devices carry the opening, even if they were used recently.
        allowed = _seeded_order(seed, "hook-core", hook_core)[:max(2, min(3, len(hook_core)))]
        for kind, minimum in (("text", 2), ("scene", 4)):
            pool = [m for m in _seeded_order(seed, f"pool-{kind}", open_modules)
                    if MODULES[m]["kind"] == kind and m not in allowed]
            preferred = [m for m in pool if m not in tired] + [m for m in pool if m in tired]
            while sum(MODULES[m]["kind"] == kind for m in allowed) < minimum and preferred:
                allowed.append(preferred.pop(0))
        rest = [m for m in _seeded_order(seed, "pool-rest", open_modules) if m not in allowed]
        rest = [m for m in rest if m not in tired] + [m for m in rest if m in tired]
        allowed += rest[:max(0, size - len(allowed))]
    low, high = DENSITY_BANDS[hook]
    density = overrides.get("density_target", low + round(_unit(seed, "density") * (high - low)))
    return normalize_episode({"theme": theme, "seed": overrides.get("seed", seed), "hook_style": hook,
                              "motion_profile": profile, "density_target": density,
                              "allowed_modules": allowed, "banned_modules": banned})


# ----- render context -----

@contextmanager
def active_episode(episode):
    token = _current.set(normalize_episode(episode))
    try:
        yield _current.get()
    finally:
        _current.reset(token)


def current_episode():
    return _current.get()


@contextmanager
def active_scene(energy):
    """The energy of the scene being rendered, read by the Remotion props."""
    token = _scene.set(energy if energy in ENERGIES else None)
    try:
        yield
    finally:
        _scene.reset(token)


def current_scene_energy():
    return _scene.get()
