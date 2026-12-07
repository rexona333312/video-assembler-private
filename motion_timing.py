"""Frame windows shared by the automatic renderer and its SFX tracks (30 fps)."""

def marker_window(frames):
    delay = min(9, max(1, frames // 5))
    sweep = min(33, max(1, frames - delay - 9))
    return delay, sweep


def timeline_scroll_frames(frames, params):
    return min(int(params.get("scroll_frames", 72)), max(1, frames - 45))


# ----- speech- and profile-driven timing -----
# The planner names a scene's role (energy) and its anchor word; the frames are computed here from the word
# timestamps and the episode's motion profile, never copied from a reference video.
FPS = 30
# Keys that are content, not tempo: they stay as the template computes them.
_CONTENT_KEYS = {"camera_frames", "count_frames", "scroll_frames", "highlight_frames"}


def _normalizer(template):
    from documentary_templates import DOCUMENTARY_TEMPLATES, documentary_params
    from reference_templates import REFERENCE_TEMPLATES, motion_params
    if template in DOCUMENTARY_TEMPLATES and template != "data_comparison":
        return documentary_params
    if template in REFERENCE_TEMPLATES and template not in ("paired_evidence", "split_verdict"):
        return motion_params
    if template == "photo_dissection":
        from fullscreen_documentary import dissection_params
        return dissection_params
    return None


def anchor_frame(chunk, words, anchor_word):
    """Local frame of the anchor word's onset, or None when the word is not spoken inside the scene."""
    if anchor_word is None or type(anchor_word) is not int or not 0 <= anchor_word < len(words or ()):
        return None
    onset = words[anchor_word]["start"]
    if not chunk["start"] - 1e-6 <= onset < chunk["end"]:
        return None
    return round(onset * FPS) - round(chunk["start"] * FPS)


def resolve_scene_timing(chunk, words, episode, energy=None, anchor_word=None):
    """Fill the template's entrance frames the plan left out: scaled by profile × energy, moved to the anchor word.

    Frames given explicitly in the plan are kept. Returns (params, note); params are unchanged if the template has
    no frame contract or no variant fits the scene."""
    from episode_style import ENERGY_ARRIVAL, MOTION_PROFILES, normalize_episode
    template, params = chunk.get("template"), dict(chunk.get("params", {}))
    normalizer = _normalizer(template)
    if not normalizer:
        return params, None
    episode = normalize_episode(episode)
    profile = MOTION_PROFILES[episode["motion_profile"]]
    frames = round(chunk["end"] * FPS) - round(chunk["start"] * FPS)
    given = set(params)
    try:
        defaults = normalizer(template, params, frames)
    except (ValueError, KeyError, TypeError):
        return params, None
    multiplier = profile["arrival"] * ENERGY_ARRIVAL.get(energy or "emphasis", 1)
    anchor = anchor_frame(chunk, words, anchor_word)
    starts = [k for k in defaults if (k == "start_frame" or k.endswith("_start")) and k not in given
              and type(defaults[k]) is int]
    first = min((defaults[k] for k in starts), default=0)
    # Try the full feel first; shorter scenes fall back towards the template's own timing.
    for scale, anchored in ((multiplier, True), ((multiplier + 1) / 2, True), (multiplier, False), (1, True)):
        # The shift is taken after scaling, so the first element lands `lead` frames before the anchor word at any scale.
        move = max(0, anchor - profile["lead"] - round(first * scale)) if anchored and anchor is not None else 0
        candidate = dict(params)
        for key, value in defaults.items():
            if key in given or type(value) is not int or isinstance(value, bool):
                continue
            if key.endswith("_frames") and key not in _CONTENT_KEYS:
                candidate[key] = max(1, round(value * scale))
            elif key in starts:
                candidate[key] = move + round(value * scale)
        try:
            normalizer(template, candidate, frames)
        except (ValueError, KeyError, TypeError):
            continue
        return candidate, {"profile": episode["motion_profile"], "energy": energy or "emphasis",
                           "scale": round(scale, 3), "anchor_frame": anchor, "shift": move}
    return params, None
