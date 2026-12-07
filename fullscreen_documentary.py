"""Full-screen documentary modules: the AI footage leaves the screen completely.

photo_dissection — one real photo or document, large on a dark or textured surface of the episode theme; the camera
                   pushes in to `focus_box`, a thin frame/circle/underline and a leader line mark the detail, a short
                   factual tag (2–5 words) names it, and the cleaned credit sits in the corner.
split_compare    — two stills side by side (two photos, a photo and a frame, before/after), 50/50 or 60/40, with a hard
                   divider line in the theme colour and captions of up to four words per side. Like paired_evidence it
                   spans two neighbouring photo scenes of one `comparison_group`: the first scene opens on the left
                   picture, the second scene opens the split on its first frame.

Both are clean Remotion compositions (DissectionScene, SplitCompare); the retired V1 `panels` stay disabled.
Generated stills are never dissected as evidence, and never get the archival grade in a comparison.
"""
import math

from next_reference_templates import text

FPS = 30
FULLSCREEN_DOC_TEMPLATES = {"photo_dissection": "photo-dissection", "split_compare": "split-compare"}
DEFAULT_FOCUS = [0.3, 0.28, 0.4, 0.44]
MARKS = ("frame", "circle", "underline")
SPLIT_LAYOUTS = ("50/50", "60/40", "40/60")
SPLIT_MODES = ("pair", "before_after")
MAX_TAG_WORDS = 5
MAX_LABEL_WORDS = 4
# Timing keys the plan may set for a dissection; everything missing is computed from the scene and the speech.
DISSECTION_TIMING = ("arrival_frames", "push_start", "push_frames", "mark_start", "mark_frames", "tag_start", "tag_frames")


def _short_text(value, label, max_words, max_chars):
    text(value, label, max_chars)
    count = len(str(value).split())
    if not 1 <= count <= max_words:
        raise ValueError(f"{label}: {count} слов; на экране только {max_words} опорных слов, не фраза диктора")
    return " ".join(str(value).split())


def _int(p, key, default, label):
    value = p.get(key, default)
    if type(value) is not int:
        raise ValueError(f"{label}.{key}: целое число кадров")
    return value


def focus_box(value, label="photo_dissection.focus_box"):
    box = DEFAULT_FOCUS if value is None else value
    if not isinstance(box, (list, tuple)) or len(box) != 4 or any(
            isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) for v in box):
        raise ValueError(f"{label}: [x,y,width,height] в долях исходного изображения 0..1")
    x, y, w, h = box
    if not (0 <= x < x + w <= 1 and 0 <= y < y + h <= 1) or w < .04 or h < .04:
        raise ValueError(f"{label}: область внутри изображения, не меньше 4% по каждой стороне")
    return [float(v) for v in box]


def dissection_params(template, params, frames):
    """Validated parameters with every timing filled in (also the motion-timing normalizer for this template).

    Keys are named push_* because zoom_start/zoom_end already mean the photo preset's zoom in every scene's params.
    The photo is on screen from frame 0 (the module replaces the footage on the cut); `push_start` is the first
    speech-bound moment, so an anchor word moves the push-in, the mark and the tag together."""
    label = "photo_dissection"
    if type(frames) is not int or frames < 60:
        raise ValueError(f"{label}: нужно минимум 2 секунды")
    p = dict(params)
    p["focus_box"] = focus_box(p.get("focus_box"))
    p["tag"] = _short_text(p.get("tag"), f"{label}.tag", MAX_TAG_WORDS, 48)
    if p.get("mark", "frame") not in MARKS:
        raise ValueError(f"{label}.mark: {'/'.join(MARKS)}")
    if "push_zoom" in p and (isinstance(p["push_zoom"], bool) or not isinstance(p["push_zoom"], (int, float))
                             or not math.isfinite(p["push_zoom"]) or not 1.1 <= p["push_zoom"] <= 4):
        raise ValueError(f"{label}.push_zoom: 1.1–4 (без параметра приближение считается по focus_box)")
    if p.get("ground", "theme") not in ("theme", "dark", "paper"):
        raise ValueError(f"{label}.ground: theme/dark/paper")
    arrival = _int(p, "arrival_frames", 14, label)
    push_start = _int(p, "push_start", arrival + 10, label)
    push_frames = _int(p, "push_frames", max(24, min(54, round(frames * .3))), label)
    mark_start = _int(p, "mark_start", push_start + push_frames - 8, label)
    mark_frames = _int(p, "mark_frames", 16, label)
    tag_start = _int(p, "tag_start", mark_start + 8, label)
    tag_frames = _int(p, "tag_frames", 12, label)
    if not (1 <= arrival <= push_start and push_frames >= 1 and push_start + push_frames <= frames - 10):
        raise ValueError(f"{label}: сначала фото целиком, затем приближение, с временем для чтения до стыка")
    if not (push_start <= mark_start and mark_frames >= 1 and mark_start + mark_frames <= frames - 10):
        raise ValueError(f"{label}: метка детали после начала приближения и до конца сцены")
    if not (mark_start <= tag_start and tag_frames >= 1 and tag_start + tag_frames <= frames - 10):
        raise ValueError(f"{label}: тег после метки, с временем для чтения")
    p.update(arrival_frames=arrival, push_start=push_start, push_frames=push_frames, mark_start=mark_start,
             mark_frames=mark_frames, tag_start=tag_start, tag_frames=tag_frames)
    return p


def split_params(params, group_frames, split_frame):
    """Validated group parameters of a split comparison (they live on the first scene of the group)."""
    label = "split_compare"
    p = dict(params)
    if p.get("layout", "50/50") not in SPLIT_LAYOUTS:
        raise ValueError(f"{label}.layout: {'/'.join(SPLIT_LAYOUTS)}")
    if p.get("mode", "pair") not in SPLIT_MODES:
        raise ValueError(f"{label}.mode: {'/'.join(SPLIT_MODES)}")
    if type(p.get("archival", False)) is not bool:
        raise ValueError(f"{label}.archival: true/false")
    if type(split_frame) is not int or not 15 <= split_frame <= group_frames - 30:
        raise ValueError(f"{label}: левая картинка держится не меньше 0,5 с, общий кадр — не меньше секунды")
    split = _int(p, "split_frames", 14, label)
    if not 0 <= split <= 40:
        raise ValueError(f"{label}.split_frames: 0–40 кадров")
    p.update(layout=p.get("layout", "50/50"), mode=p.get("mode", "pair"), split_frames=split, split_frame=split_frame)
    return p


def validate_fullscreen_scene(scene):
    template, params = scene.get("template"), scene.get("params", {})
    if template not in FULLSCREEN_DOC_TEMPLATES:
        return
    if scene.get("type") != "photo":
        raise ValueError(f"{template}: нужен photo (для ИИ-видео — media_mode:frame)")
    frames = round(float(scene.get("end", scene.get("duration", 5))) * FPS) - round(float(scene.get("start", 0)) * FPS)
    if template == "photo_dissection":
        if scene.get("media_kind") == "ai_still":
            raise ValueError("photo_dissection: ИИ-стоп-кадр нельзя разбирать как подлинное фото или документ")
        dissection_params(template, params, frames)
        return
    _short_text(params.get("label"), "split_compare.label", MAX_LABEL_WORDS, 32)
    key = params.get("comparison_group")
    if not isinstance(key, str) or not key.strip() or len(key) > 50:
        raise ValueError("split_compare: нужен comparison_group до 50 символов (две соседние сцены)")
    if scene.get("media_kind") == "ai_still" and params.get("archival"):
        raise ValueError("split_compare: ИИ-стоп-кадр нельзя оформлять как архивное фото (archival)")
    if frames < 15:
        raise ValueError("split_compare: каждая сторона не короче 0,5 с")


def split_group_params(first, second):
    """Group-level check of a split comparison: called by reference_templates.comparison_groups."""
    for key in ("layout", "mode", "archival", "split_frames"):
        if key in second.get("params", {}) and second["params"][key] != first.get("params", {}).get(key, second["params"][key]):
            raise ValueError("split_compare: layout/mode/archival/тайминг задаются в первой сцене группы")
    if first.get("params", {}).get("archival") and "ai_still" in (first.get("media_kind"), second.get("media_kind")):
        raise ValueError("split_compare: ИИ-стоп-кадр в паре — archival запрещён (не оформляем как архивное фото)")
    anchor = round(float(first["start"]) * FPS)
    group_frames = round(float(second["end"]) * FPS) - anchor
    split_frame = round(float(second["start"]) * FPS) - anchor
    return split_params(first.get("params", {}), group_frames, split_frame)


def fullscreen_sfx(template, params, frames):
    """Visible events only: the mark being drawn and the tag landing. The split's hit is added by the builder."""
    if template != "photo_dissection":
        return []
    p = dissection_params(template, params, frames)
    return [{"asset": "sfx/marker_scribble.mp3", "start_frame": p["mark_start"],
             "end_frame": p["mark_start"] + p["mark_frames"], "loop": True},
            {"asset": "sfx/text3.mp3", "start_frame": p["tag_start"],
             "end_frame": p["tag_start"] + p["tag_frames"], "loop": False}]
