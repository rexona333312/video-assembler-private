"""Director's brief for the planner: chapters, music energy, natural pauses and a density wave.

Everything here is derived from the project files; nothing is a fixed number taken from a reference video.
"""
import json
from pathlib import Path

from episode_style import COLD_OPEN_SECONDS, DOC_DENSITY_RANGE, ENERGIES, HOOK_SECONDS, HOOK_STYLES, normalize_episode
from plan_rules import air_floor
from protected_scenes import protected_summary

PAUSE_SECONDS = .6
_LEVEL = {"low": 0.25, "mid": 0.55, "medium": 0.55, "high": 0.9}
# Graphics share of a stretch relative to the episode target: quiet music leaves more air.
_WAVE = {"low": .7, "mid": 1.0, "high": 1.2}


def _level(value, default=.55):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return max(0., min(1., float(value)))
    return _LEVEL.get(str(value or "").strip().lower(), default)


def _arc(track):
    """(start, end) levels from energy_arc 'high->mid' / 'low→high', else the flat energy."""
    arc = str(track.get("energy_arc") or "").replace("→", "->")
    if "->" in arc:
        first, _, last = arc.partition("->")
        return _level(first, _level(track.get("energy"))), _level(last, _level(track.get("energy")))
    flat = _level(track.get("energy"))
    return flat, flat


def load_music_energy(root, offset=0.0, duration=None):
    """Music tracks of the project rebased to the window: [{start, end, energy, arc:[from,to], mood}]."""
    path = Path(root) / "music_plan.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return []
    tracks = (data.get("music_plan") or data).get("tracks") if isinstance(data, dict) else None
    result = []
    for track in tracks if isinstance(tracks, list) else []:
        if not isinstance(track, dict):
            continue
        try:
            start, end = float(track["startTime"]) - offset, float(track["endTime"]) - offset
        except (KeyError, TypeError, ValueError):
            continue
        a, b = _arc(track)
        length = end - start
        lo, hi = max(0., start), min(end, duration) if duration else end
        if hi <= lo or length <= 0:
            continue
        # Clip the arc to the window by linear interpolation.
        at = lambda t: a + (b - a) * (t - start) / length
        result.append({"start": round(lo, 3), "end": round(hi, 3), "energy": str(track.get("energy") or ""),
                       "arc": [round(at(lo), 3), round(at(hi), 3)], "mood": str(track.get("mood") or "")[:160]})
    return result


def energy_at(music, t):
    for track in music:
        if track["start"] <= t < track["end"] or (t == track["end"] and track is music[-1]):
            span = max(1e-6, track["end"] - track["start"])
            a, b = track["arc"]
            return a + (b - a) * (t - track["start"]) / span
    return None


def scene_energy_hint(level):
    """Music level → suggested role. The planner may override it by meaning."""
    if level is None:
        return None
    return "breather" if level < .35 else "context" if level < .6 else "emphasis" if level < .8 else "impact"


def chapters(chunks):
    """Chapters from scene_id runs (VarAgent chapter_id) with their timecodes."""
    result = []
    for chunk in chunks:
        scene = str(chunk.get("scene_id", ""))
        if result and result[-1]["id"] == scene:
            result[-1].update(end=round(chunk["end"], 3), last_chunk=chunk["id"])
        else:
            result.append({"id": scene, "start": round(chunk["start"], 3), "end": round(chunk["end"], 3),
                           "first_chunk": chunk["id"], "last_chunk": chunk["id"]})
    return result


def pauses(words, minimum=PAUSE_SECONDS):
    """Gaps between spoken words: natural places for a cut, a switch of plane or air."""
    result = []
    for index in range(len(words) - 1):
        gap = words[index + 1]["start"] - words[index]["end"]
        if gap > minimum:
            result.append({"after_word": index, "start": round(words[index]["end"], 3),
                           "end": round(words[index + 1]["start"], 3), "seconds": round(gap, 3)})
    return result


def build_brief(chunks, words, music=(), episode=None, window_start=0.0, summaries=None):
    """The planner's brief. `window_start` > 0 means the hook of the episode is not in this window."""
    episode = normalize_episode(episode)
    music = list(music or [])
    target = episode["density_target"]
    acts = []
    for chapter in chapters(chunks):
        mid = (chapter["start"] + chapter["end"]) / 2
        level = energy_at(music, mid)
        band = "low" if level is not None and level < .4 else "high" if level is not None and level >= .75 else "mid"
        share = round(max(10, min(35, target * _WAVE[band])))
        acts.append({**chapter, "summary": (summaries or {}).get(chapter["id"], "")[:300],
                     "music_energy": None if level is None else round(level, 2),
                     "graphics_share_percent": share,
                     "role_mix": {"low": "больше breather/context, графика редкая и тихая",
                                  "mid": "context с отдельными emphasis",
                                  "high": "emphasis и impact, но между ними окна чистого видео"}[band]})
    scene_curve = []
    for chunk in chunks:
        level = energy_at(music, (chunk["start"] + chunk["end"]) / 2)
        scene_curve.append({"chunk_id": chunk["id"], "music_energy": None if level is None else round(level, 2),
                            "suggested_energy": scene_energy_hint(level)})
    total = max((c["end"] for c in chunks), default=0)
    hook = None
    if window_start <= 1e-6 and episode["hook_style"]:
        hook = {"style": episode["hook_style"], "start": 0, "end": round(min(total, HOOK_SECONDS), 3),
                "cold_open_end": COLD_OPEN_SECONDS,
                "rule": HOOK_STYLES[episode["hook_style"]]["description"] +
                        f"; первые {COLD_OPEN_SECONDS} с — cold open (обложка оживает), приёмы зацепки — после него",
                "max_graphics_percent": round(HOOK_STYLES[episode["hook_style"]]["graphics_max"] * 100)}
    return {"chapters": acts, "music_energy": music, "scene_energy_curve": scene_curve,
            "pauses": pauses(words), "hook": hook,
            "protected_scenes": protected_summary(chunks, window_start),
            "density": {"target_percent": target, "min_air_percent": round(air_floor(episode) * 100),
                        "documentary_range_percent": list(DOC_DENSITY_RANGE),
                        "measurement": "объединение интервалов моушн-графики (шаблоны, карточки, карты, текст) без "
                                       "двойного счёта; воздух — чистое видео и чистые реальные фото "
                                       "(full_bleed/dark_mat/editorial_frame без надписей)",
                        "surgical": "видеоряд VarAgent уже динамичный (смена миров, планов, мультишоты): графика только "
                                    "там, где без неё зритель не поймёт — карта, разбор реального фото (photo_dissection), "
                                    "сравнение (split_compare), дата/таймлайн или одна точечная цифра/факт; не на каждую "
                                    "вторую сцену, между вставками — несколько сцен чистого видео",
                        "wave": "доля графики меняется по главам вместе с энергией (graphics_share_percent)"},
            "energies": list(ENERGIES)}
