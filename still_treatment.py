"""How a still without a scene template is shown, decided by media kind, orientation and a deterministic seed.

ai_still   — generated illustration: always full-bleed with a soft camera move, never an archive print.
real_photo — rotation of clean presentations; the archive card is only an occasional option.
"""
import hashlib

MEDIA_KINDS = ("ai_video", "ai_still", "real_photo")
TREATMENTS = ("full_bleed", "dark_mat", "editorial_frame", "archive_card")
REAL_PHOTO_TREATMENTS = TREATMENTS
ENTRANCES = ("top-right", "top-left", "bottom-right", "bottom-left", "top", "bottom", "left", "right")
# Composited in Remotion; full_bleed stays an FFmpeg camera move like the surrounding footage.
REMOTION_TREATMENTS = {"dark_mat", "editorial_frame"}
# Plan-supplied presets that mean "nothing chosen yet": the VarAgent import writes these for every scene.
_IMPORT_DEFAULT = ("PHOTO_STATIC", 0, 0)


def unit(*parts):
    digest = hashlib.sha256("|".join(map(str, parts)).encode()).digest()
    return int.from_bytes(digest[:8], "big") / 2**64


def orientation(width, height):
    if not width or not height:
        return None
    ratio = width / height
    return "landscape" if ratio > 1.1 else "portrait" if ratio < 0.9 else "square"


def media_meta(width, height):
    return {"width": int(width), "height": int(height), "orientation": orientation(width, height)}


def has_default_camera(chunk):
    params = chunk.get("params", {})
    return (chunk.get("preset", "PHOTO_STATIC"), params.get("zoom_start", 0), params.get("zoom_end", 0)) == _IMPORT_DEFAULT


def ai_still_camera(chunk, seed):
    """A soft move that matches generated footage: slow push, slow pull or a gentle drift."""
    pick = unit(seed, chunk.get("start"), "camera")
    if pick < .35:
        return "PHOTO_SLOW_ZOOM", {"zoom_start": 0, "zoom_end": .05}
    if pick < .65:
        return "PHOTO_SLOW_ZOOM_OUT", {"zoom_start": .06, "zoom_end": 0}
    return "PHOTO_PAN", {"zoom_start": .07, "zoom_end": .07,
                         "direction": "left" if unit(seed, chunk.get("start"), "pan") < .5 else "right"}


def _weights(meta):
    shape = (meta or {}).get("orientation") or "landscape"
    sharp = (meta or {}).get("width", 0) >= 1600 and (meta or {}).get("height", 0) >= 900
    if shape == "landscape" and sharp:
        return {"full_bleed": 4, "dark_mat": 3, "editorial_frame": 3, "archive_card": 1}
    if shape == "landscape":
        return {"full_bleed": 0, "dark_mat": 4, "editorial_frame": 3, "archive_card": 1}
    return {"full_bleed": 0, "dark_mat": 4, "editorial_frame": 3, "archive_card": 1}


def choose_real_photo(chunk, seed, previous=None, archive_used_recently=False):
    """Explicit params.still_treatment wins; otherwise a seeded, orientation-aware rotation without repeats."""
    explicit = chunk.get("params", {}).get("still_treatment")
    if explicit:
        if explicit not in TREATMENTS:
            raise ValueError(f"still_treatment: выбери {'/'.join(TREATMENTS)}")
        return explicit
    weights = _weights(chunk.get("media_meta"))
    if previous in weights and sum(1 for w in weights.values() if w) > 1:
        weights[previous] = 0
    if archive_used_recently:
        weights["archive_card"] = 0
    total = sum(weights.values())
    point = unit(seed, chunk.get("start"), chunk.get("varagent_clip"), "treatment") * total
    for name, weight in weights.items():
        point -= weight
        if point < 0 and weight:
            return name
    return next(name for name, weight in weights.items() if weight)


def archive_entrance(chunk, seed):
    explicit = chunk.get("params", {}).get("entrance")
    if explicit:
        if explicit not in ENTRANCES:
            raise ValueError(f"entrance: выбери {'/'.join(ENTRANCES)}")
        return explicit
    return ENTRANCES[int(unit(seed, chunk.get("start"), "entrance") * len(ENTRANCES)) % len(ENTRANCES)]
