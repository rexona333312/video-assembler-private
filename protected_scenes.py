"""Protected scenes of the director's styleguide (v14): graphics stay off them.

  cold_open          — the first COLD_OPEN_SECONDS of the episode: the thumbnail comes alive. No full-screen inserts,
                       cards or heavy text plaques; at most one minimal accent (a marker over footage), and only when the
                       plan asks for it explicitly with params.cold_open_accent: true.
  illustrated_moment — the drawn register (pastel, kraft paper, ink, watercolour, engraving, …): the drawing itself is the
                       picture, nothing is laid over it.
  locked_frame       — locked-off / fixed-tripod frames: rests for the eye and the shots under the calls to subscribe.

Markers are read from the VarAgent scene's visual_intent and reason. The NEGATIVE part of a prompt lists what the shot
must not look like, so it is ignored; a real photo is a record, never the drawn register.
"""
import re

from episode_style import COLD_OPEN_SECONDS

PROTECTED_REASONS = ("cold_open", "illustrated_moment", "locked_frame")
_ILLUSTRATED = re.compile(
    r"illustrat\w*|hand[- ]?made|hand[- ]?drawn|\bdrawn\b|pastel|kraft(?:[- ]paper)?|linocut|lino[- ]?cut|"
    r"watercolou?r|\bink\b|charcoal|engrav\w*|explainer sheet|"
    # Spanish reasons of the same scenes
    r"ilustraci\w*|acuarela|carboncillo|linograbado|papel kraft|hecho a mano|dibujad[oa]s?", re.I)
_LOCKED = re.compile(r"locked[- ]?off|fixed[- ]tripod|subscri\w*|suscri\w*|plano fijo", re.I)
# Minimal accents a cold open may carry: a marker over the footage, nothing that covers the frame.
COLD_OPEN_ACCENTS = frozenset({"marker_highlight", "selective_marker"})


def _positive(text):
    """The part of a prompt that describes the shot (everything before NEGATIVE:)."""
    return re.split(r"\bNEGATIVE\s*:", str(text or ""), maxsplit=1, flags=re.I)[0]


def scene_markers(chunk):
    """(illustrated markers, locked markers) found in the scene's intent and reason."""
    text = f"{_positive(chunk.get('visual_intent'))}\n{_positive(chunk.get('reason'))}"
    found = lambda pattern: sorted({m.group(0).lower() for m in pattern.finditer(text)})
    illustrated = [] if chunk.get("media_kind") == "real_photo" else found(_ILLUSTRATED)
    return illustrated, found(_LOCKED)


def protected_reason(chunk, offset=0.0):
    """The scene's protection, or None. `offset` is where the imported window starts in the episode."""
    reasons = protected_reasons(chunk, offset)
    return reasons[0] if reasons else None


def protected_reasons(chunk, offset=0.0):
    reasons = []
    if offset + float(chunk["start"]) < COLD_OPEN_SECONDS - 1e-6:
        reasons.append("cold_open")
    illustrated, locked = scene_markers(chunk)
    if illustrated:
        reasons.append("illustrated_moment")
    if locked:
        reasons.append("locked_frame")
    return reasons


def mark_protected(chunks, offset=0.0):
    """Set protected_reason (None when free) and the markers on every scene; returns the chunks."""
    for chunk in chunks:
        reasons = protected_reasons(chunk, offset)
        chunk["protected_reason"] = reasons[0] if reasons else None
        if reasons:
            illustrated, locked = scene_markers(chunk)
            chunk["protected"] = {"reasons": reasons, "markers": illustrated + locked}
        else:
            chunk.pop("protected", None)
    return chunks


def needs_marking(chunks):
    """Sessions imported before protected scenes existed carry no protected_reason key."""
    return any("protected_reason" not in c for c in chunks)


def protected_summary(chunks, offset=0.0):
    """For the director brief and reports: counts per reason and one row per protected scene."""
    rows = []
    for index, chunk in enumerate(chunks):
        reason = chunk.get("protected_reason")
        if not reason:
            continue
        info = chunk.get("protected") or {}
        rows.append({"chunk_id": index, "varagent_scene": chunk.get("varagent_clip"),
                     "start": round(offset + float(chunk["start"]), 2), "end": round(offset + float(chunk["end"]), 2),
                     "reason": reason, "reasons": info.get("reasons", [reason]), "markers": info.get("markers", [])})
    counts = {name: sum(name in r["reasons"] for r in rows) for name in PROTECTED_REASONS}
    return {"count": len(rows), "by_reason": counts, "scenes": rows,
            "rule": "на защищённых сценах нет шаблонов, подач фото (кроме full_bleed) и текстовых вставок; "
                    f"в cold_open (0:00–0:{COLD_OPEN_SECONDS:02d}) допустим максимум один маркер "
                    f"({'/'.join(sorted(COLD_OPEN_ACCENTS))}) с params.cold_open_accent:true"}


def cold_open_accent(cue):
    """A text cue the plan explicitly allows in the cold open."""
    return cue.get("template") in COLD_OPEN_ACCENTS and cue.get("params", {}).get("cold_open_accent") is True
