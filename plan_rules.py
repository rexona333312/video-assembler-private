"""Hard checks of a motion plan, with an optional auto-fix.

Rules (each violation names the rule, the scene and what to change):
  module      — template outside the episode pool or banned for the episode;
  cooldown    — one module again within COOLDOWN scenes;
  limit       — per-episode limits (one photo carousel, few archive cards, …);
  plane       — more than two overlays over AI footage in a row without air or a full-screen switch;
  air         — less than the air floor of the running time free of active motion graphics (air_floor: 65 % for the
                documentary passports of VarAgent, 33 % for passports written before that calibration);
  hook        — the opening breaks the episode's hook style;
  redundancy  — on-screen text repeats the narration instead of 2–5 anchor words (Mayer's redundancy principle);
  protected   — graphics on a protected scene of the styleguide (cold_open, illustrated_moment, locked_frame; see
                protected_scenes.py). Strict mode refuses the plan; the auto-fix takes the graphics off.

Two shares are measured separately (union of intervals, no double counting):
  motion graphics — text overlays, cards (archive prints), maps, charts, timelines, carousels, documentary modules;
  clean photo     — a real photo shown clean (full-bleed, dark mat, editorial frame) with no overlay on it.
A clean photo is a change of picture plane, not a graphic load: it never eats the air budget.
Density over the episode target by more than DENSITY_TOLERANCE points is a warning; the auto-fix unloads it.
"""
import copy
import re

from episode_style import (COLD_OPEN_SECONDS, ENERGIES, HOOK_SECONDS, HOOK_STYLES, LEGACY_DENSITY_MIN, MODULES, module_of,
                           normalize_episode)
from protected_scenes import cold_open_accent
from still_treatment import TREATMENT_MODULE, plan_treatments

COOLDOWN = 3          # the same module needs at least 3 other scenes in between
DOC_MIN_AIR = .65     # documentary mode: clean footage + clean real photos without overlays
LEGACY_MIN_AIR = .33  # passports from before the documentary calibration (density targets 35–55 %)
MIN_AIR = LEGACY_MIN_AIR
MAX_OVERLAY_RUN = 2   # overlays over AI footage in a row
MAX_TEXT_WORDS = 5
COPY_RUN = 7          # this many narration words in a row inside scene text is a copied sentence
DENSITY_TOLERANCE = 15  # percentage points over the passport's density_target before the auto-fix unloads the plan
CLEAN_TREATMENTS = {"dark_mat", "editorial_frame"}   # a real photo, presented clean: a switch of plane, not graphics
ACTIVE_TREATMENTS = {"archive_card"}                 # a paper print that flies in: a card, i.e. motion graphics
GRAPHIC_TREATMENTS = CLEAN_TREATMENTS | ACTIVE_TREATMENTS  # every treatment that replaces the frame (plane = switch)
RANK = {name: i for i, name in enumerate(ENERGIES)}
_GROUP_KEYS = ("carousel_group", "comparison_group")
_SCENE_TEXT_KEYS = ("text", "statement", "heading", "title", "description", "caption")


def archive_limit(total_seconds):
    """Archive cards per episode: one per started ~2.5 minutes, at least one."""
    return max(1, round(total_seconds / 150))


def documentary_mode(episode):
    """A VarAgent documentary passport (hook style chosen, density target below the old 35–55 % band)."""
    return bool(episode.get("hook_style")) and episode["density_target"] < LEGACY_DENSITY_MIN


def air_floor(episode):
    return DOC_MIN_AIR if documentary_mode(normalize_episode(episode)) else LEGACY_MIN_AIR


LIMITS = {"photo_carousel": lambda total: 1, "evidence_board": lambda total: max(1, round(total / 300)),
          "paper_card": archive_limit}


def scene_energy(chunk):
    value = chunk.get("energy")
    if value in ENERGIES:
        return value
    return "emphasis" if chunk.get("template") else "context"


def cue_energy(cue):
    value = cue.get("energy") or cue.get("params", {}).get("energy")
    return value if value in ENERGIES else "emphasis"


def _words(text):
    return re.findall(r"\w+", str(text or "").casefold())


def _group(chunk):
    params = chunk.get("params", {})
    for key in _GROUP_KEYS:
        if isinstance(params.get(key), str) and params[key]:
            return (key, params[key])
    return None


def _uses(chunks, text_cues, treatments):
    """Module uses in timeline order: one use per scene, per text cue, per group (a carousel is one device)."""
    uses, seen_groups = [], set()
    for index, chunk in enumerate(chunks):
        module = module_of(chunk.get("template")) if chunk.get("template") else TREATMENT_MODULE.get(treatments.get(index))
        if not module:
            continue
        group = _group(chunk)
        if group:
            if group in seen_groups:
                continue
            seen_groups.add(group)
        uses.append({"kind": "scene", "index": index, "module": module, "energy": scene_energy(chunk),
                     "explicit": bool(chunk.get("template") or chunk.get("params", {}).get("still_treatment")),
                     "group": group})
    for number, cue in enumerate(text_cues):
        module = module_of(cue.get("template"))
        if module:
            uses.append({"kind": "text", "index": cue.get("chunk_index", 0), "cue": number, "module": module,
                         "energy": cue_energy(cue), "explicit": True, "group": None})
    return sorted(uses, key=lambda u: (u["index"], u["kind"] == "text"))


def _union(windows):
    result = []
    for start, end in sorted(windows):
        if end <= start:
            continue
        if result and start <= result[-1][1]:
            result[-1][1] = max(end, result[-1][1])
        else:
            result.append([start, end])
    return result


def _active_template(chunk):
    template = chunk.get("template")
    return bool(template) and not template.startswith("avatar_")


def graphic_windows(chunks, text_cues, treatments):
    """Active motion graphics: scene templates, archive prints and text overlays."""
    windows = []
    for index, chunk in enumerate(chunks):
        if _active_template(chunk) or treatments.get(index) in ACTIVE_TREATMENTS:
            windows.append([chunk["start"], chunk["end"]])
    for cue in text_cues:
        if "start" in cue and "end" in cue:
            windows.append([cue["start"], cue["end"]])
    return _union(windows)


def photo_windows(chunks, treatments):
    """Photos without a template and without an archive print: full-bleed, dark mat or editorial frame."""
    return _union([[c["start"], c["end"]] for i, c in enumerate(chunks)
                   if c.get("type") == "photo" and not _active_template(c) and treatments.get(i) not in ACTIVE_TREATMENTS])


def _minus(windows, holes):
    """Parts of `windows` not covered by `holes` (both merged and sorted)."""
    result = []
    for start, end in windows:
        cursor = start
        for a, b in holes:
            if b <= cursor or a >= end:
                continue
            if a > cursor:
                result.append([cursor, a])
            cursor = max(cursor, b)
        if cursor < end:
            result.append([cursor, end])
    return result


def _covered(windows, start, end):
    return sum(max(0, min(b, end) - max(a, start)) for a, b in windows)


def _planes(chunks, text_cues, treatments):
    """Per scene: air (clean footage), overlay (graphics over AI video) or switch (a different picture plane)."""
    texted = {cue.get("chunk_index") for cue in text_cues}
    result = []
    for index, chunk in enumerate(chunks):
        template = chunk.get("template")
        fullscreen = bool(template) and MODULES.get(module_of(template), {}).get("fullscreen", False)
        if chunk.get("type") == "photo" or fullscreen or treatments.get(index) in GRAPHIC_TREATMENTS:
            result.append("switch")
        elif template or index in texted:
            result.append("overlay")
        else:
            result.append("air")
    return result


_REASON_RU = {"cold_open": "холодное открытие (0:00–0:%02d)" % COLD_OPEN_SECONDS,
              "illustrated_moment": "рисованный момент", "locked_frame": "неподвижный кадр / призыв к подписке"}


def _protected_violations(chunks, text_cues):
    """Graphics on protected scenes: templates, presented photos (anything but full_bleed) and text cues.
    A cold open may keep one marker that the plan allowed explicitly (params.cold_open_accent: true)."""
    found, accents = [], 0
    for index, chunk in enumerate(chunks):
        reason = chunk.get("protected_reason")
        if not reason:
            continue
        what = chunk.get("template") if _active_template(chunk) else None
        treatment = chunk.get("params", {}).get("still_treatment")
        if not what and treatment and treatment != "full_bleed":
            what = treatment
        if what:
            found.append({"rule": "protected", "chunk_id": index, "reason": reason, "message":
                          f"сцена {index}: {_REASON_RU[reason]} защищена стайлгайдом — без {what}; оставь чистый кадр"})
    for number, cue in enumerate(text_cues):
        hit = [i for i, c in enumerate(chunks) if c.get("protected_reason")
               and min(cue.get("end", 0), c["end"]) - max(cue.get("start", 0), c["start"]) > .05]
        if cue.get("chunk_index") in [i for i, c in enumerate(chunks) if c.get("protected_reason")]:
            hit = sorted(set(hit) | {cue["chunk_index"]})
        if not hit:
            continue
        reasons = {chunks[i]["protected_reason"] for i in hit}
        if reasons == {"cold_open"} and cold_open_accent(cue) and accents == 0:
            accents += 1
            continue
        reason = next(r for r in ("illustrated_moment", "locked_frame", "cold_open") if r in reasons)
        found.append({"rule": "protected", "chunk_id": hit[0], "text_cue": number, "reason": reason, "message":
                      f"текст «{str(cue.get('text'))[:40]}» на сцене {hit[0]}: {_REASON_RU[reason]} — без текстовых "
                      f"вставок" + (" (в cold_open — максимум один маркер с params.cold_open_accent:true)"
                                    if reason == "cold_open" else "")})
    return found


def check_plan(chunks, text_cues=(), episode=None, words=(), window_start=0.0):
    """Report of every rule violation; empty `violations` means the plan may be applied as is."""
    episode = normalize_episode(episode)
    text_cues = list(text_cues or [])
    total = max((c["end"] for c in chunks), default=0)
    treatments = plan_treatments(chunks, episode["seed"], banned=episode["banned_modules"],
                                 archive_limit=archive_limit(total))
    violations, warnings = [], []

    def add(rule, message, use=None, **extra):
        violations.append({"rule": rule, "message": message, **({"chunk_id": use["index"]} if use else {}),
                           **({"text_cue": use["cue"]} if use and use["kind"] == "text" else {}), **extra})

    uses = _uses(chunks, text_cues, treatments)
    allowed = set(episode["allowed_modules"] or MODULES)
    banned = set(episode["banned_modules"])
    for use in uses:
        if use["module"] in banned and use["explicit"]:
            add("module", f"сцена {use['index']}: модуль {use['module']} отключён в этом выпуске (banned_modules)", use)
        elif use["module"] not in allowed and use["explicit"]:
            add("module", f"сцена {use['index']}: модуль {use['module']} не входит в allowed_modules выпуска", use)
    last = {}
    for use in uses:
        previous = last.get(use["module"])
        # Only the plan's own decisions repeat a module; automatic photo treatments rotate on their own.
        if previous is not None and use["explicit"] and use["index"] - previous["index"] <= COOLDOWN:
            add("cooldown", f"сцена {use['index']}: {use['module']} повторяется через {use['index'] - previous['index'] - 1} "
                            f"сцен(ы) после сцены {previous['index']}; нужно минимум {COOLDOWN}", use,
                previous=previous["index"])
        last[use["module"]] = use
    for module, limit in LIMITS.items():
        found = [u for u in uses if u["module"] == module]
        allowed_count = 0 if module in banned else limit(total)
        for use in found[allowed_count:]:
            add("limit", f"сцена {use['index']}: {module} — лимит выпуска {allowed_count}, это {found.index(use) + 1}-е использование", use)
    planes = _planes(chunks, text_cues, treatments)
    run = []
    for index, plane in enumerate(planes + ["air"]):
        if plane == "overlay":
            run.append(index)
            continue
        if len(run) > MAX_OVERLAY_RUN:
            violations.append({"rule": "plane", "chunk_ids": run, "message":
                               f"сцены {run[0]}–{run[-1]}: {len(run)} оверлея подряд поверх ИИ-видео; нужен breather "
                               f"(чистое видео) или полноэкранное переключение не реже чем через {MAX_OVERLAY_RUN}"})
        run = []
    windows = graphic_windows(chunks, text_cues, treatments)
    graphics = sum(b - a for a, b in windows)
    # A clean photo under a text overlay is counted once, as graphics.
    clean_photo = sum(b - a for a, b in _minus(photo_windows(chunks, treatments), windows))
    air = 1 - graphics / total if total else 1
    floor = air_floor(episode)
    if air < floor - 1e-9:
        violations.append({"rule": "air", "message": f"воздух {air:.0%} < {floor:.0%}: слишком мало хронометража без "
                                                     f"моушн-графики (чистое видео и чистые реальные фото без оверлеев)"})
    violations += _protected_violations(chunks, text_cues)
    hook_report = None
    if window_start <= 1e-6 and total and episode["hook_style"]:
        hook = HOOK_STYLES[episode["hook_style"]]
        end = min(total, HOOK_SECONDS)
        # The hook judges the planner's own decisions; photos the builder dresses automatically are counted in air.
        explicit = graphic_windows(chunks, text_cues, {i: t for i, t in treatments.items()
                                                       if chunks[i].get("params", {}).get("still_treatment")})
        share = _covered(explicit, 0, end) / end
        hook_report = {"style": episode["hook_style"], "graphics_percent": round(share * 100, 1),
                       "max_percent": round(hook["graphics_max"] * 100)}
        if share > hook["graphics_max"] + 1e-9:
            violations.append({"rule": "hook", "message": f"зацепка {episode['hook_style']}: графика {share:.0%} первых {end:.0f} с "
                                                          f"при пределе {hook['graphics_max']:.0%}"})
        # The cold open is protected: the hook's own devices are expected in the 15 seconds right after it.
        reach = COLD_OPEN_SECONDS + 15
        opening = [u for u in uses if chunks[u["index"]]["start"] < min(end, reach)]
        if episode["hook_style"] != "cold_clean_cinema" and not any(u["module"] in hook["modules"] for u in opening):
            warnings.append(f"зацепка {episode['hook_style']}: до {reach} с нет её приёмов ({', '.join(hook['modules'])})")
    narration = _words(" ".join(w.get("word", "") for w in words or ()))
    sequences = {tuple(narration[i:i + COPY_RUN]) for i in range(max(0, len(narration) - COPY_RUN + 1))}
    for number, cue in enumerate(text_cues):
        count = len(_words(cue.get("text")))
        if count > MAX_TEXT_WORDS:
            violations.append({"rule": "redundancy", "text_cue": number, "chunk_id": cue.get("chunk_index"),
                               "message": f"текст «{str(cue.get('text'))[:60]}» — {count} слов; на экране только "
                                          f"{MAX_TEXT_WORDS} опорных слов, дата, цифра или имя, не фраза диктора"})
    for index, chunk in enumerate(chunks):
        for key in _SCENE_TEXT_KEYS:
            tokens = _words(chunk.get("params", {}).get(key))
            if any(tuple(tokens[i:i + COPY_RUN]) in sequences for i in range(max(0, len(tokens) - COPY_RUN + 1))):
                violations.append({"rule": "redundancy", "chunk_id": index, "message":
                                   f"сцена {index}: params.{key} дословно повторяет предложение диктора; сократи до опорных слов"})
    density_gap = round(graphics / total * 100 - episode["density_target"], 1) if total else 0
    if density_gap > DENSITY_TOLERANCE:
        warnings.append(f"моушн-графика {graphics / total:.0%} выше цели выпуска {episode['density_target']}% "
                        f"более чем на {DENSITY_TOLERANCE} п.; авто-исправление снимет слабые context-оверлеи")
    elif density_gap < -DENSITY_TOLERANCE:
        warnings.append(f"моушн-графика {graphics / total:.0%} заметно ниже цели выпуска {episode['density_target']}%")
    motion = round(graphics / total * 100, 1) if total else 0
    photo = round(clean_photo / total * 100, 1) if total else 0
    return {"ok": not violations, "violations": violations, "warnings": warnings,
            "air_percent": round(air * 100, 1), "min_air_percent": round(floor * 100), "graphics_percent": motion,
            "protected": {name: [i for i, c in enumerate(chunks) if c.get("protected_reason") == name]
                          for name in ("cold_open", "illustrated_moment", "locked_frame")},
            "motion_graphics_percent": motion, "clean_photo_percent": photo,
            "clean_footage_percent": round(max(0., 100 - motion - photo), 1), "density_gap": density_gap,
            "density_target": episode["density_target"], "hook": hook_report, "planes": planes,
            "treatments": {str(k): v for k, v in treatments.items()},
            "energies": [scene_energy(c) for c in chunks]}


def format_report(report):
    lines = [f"Проверка плана: {'OK' if report['ok'] else str(len(report['violations'])) + ' нарушений'}; "
             f"воздух {report['air_percent']}% (минимум {report.get('min_air_percent', 33)}%); моушн-графика {report['motion_graphics_percent']}% "
             f"(цель {report['density_target']}%); чистые фото {report['clean_photo_percent']}%; "
             f"чистое видео {report['clean_footage_percent']}%"]
    lines += [f"  [{v['rule']}] {v['message']}" for v in report["violations"]]
    lines += [f"  (предупреждение) {w}" for w in report["warnings"]]
    return "\n".join(lines)


def _density_candidate(chunks, text_cues, report):
    """The weakest breather/context graphic to remove for density: overlays first, the longest of the quietest."""
    quiet = ("breather", "context")
    candidates = []
    for number, cue in enumerate(text_cues):
        if cue is not None and cue_energy(cue) in quiet:
            candidates.append((0, RANK[cue_energy(cue)], -(cue["end"] - cue["start"]), "text", number))
    for index, chunk in enumerate(chunks):
        if not _active_template(chunk) or scene_energy(chunk) not in quiet:
            continue
        overlay = report["planes"][index] == "overlay"
        candidates.append((0 if overlay else 1, RANK[scene_energy(chunk)], -(chunk["end"] - chunk["start"]), "scene", index))
    if not candidates:
        return None
    _, _, _, kind, ref = min(candidates)
    return kind, ref


def fix_plan(chunks, text_cues, base_chunks, episode=None, words=(), window_start=0.0, max_rounds=60):
    """Remove the weakest offending graphics until the plan passes; returns (chunks, text_cues, fixes, report).

    A scene loses its template (back to the clean imported scene); a group loses all its scenes; a text cue is dropped;
    an explicit archive card becomes a dark mat. Higher-energy decisions survive longer.
    Once every rule passes, a plan denser than the passport's target by more than DENSITY_TOLERANCE points is unloaded:
    the weakest breather/context overlays go first (text cues and overlay templates over footage), then other
    breather/context graphics. Emphasis and impact are never removed for density."""
    chunks, text_cues, fixes = copy.deepcopy(chunks), list(copy.deepcopy(text_cues or [])), []

    def clear_scene(index, why):
        group = _group(chunks[index])
        members = [i for i, c in enumerate(chunks) if group and _group(c) == group] or [index]
        for i in members:
            fixes.append({"chunk_id": i, "removed": chunks[i].get("template") or chunks[i].get("params", {}).get("still_treatment"),
                          "why": why})
            chunks[i] = copy.deepcopy(base_chunks[i])

    def drop_cue(number, why):
        fixes.append({"text_cue": number, "removed": text_cues[number].get("template"),
                      "text": text_cues[number].get("text"), "why": why})
        text_cues[number] = None

    def weakest(candidates):
        return min(candidates, key=lambda c: (RANK[c[1]], -c[2]))

    report = None
    for _ in range(max_rounds):
        text_cues = [c for c in text_cues if c is not None]
        report = check_plan(chunks, text_cues, episode, words, window_start)
        if report["ok"]:
            if report["density_gap"] <= DENSITY_TOLERANCE:
                break
            candidate = _density_candidate(chunks, text_cues, report)
            if candidate is None:
                break
            kind, ref = candidate
            if kind == "text":
                drop_cue(ref, "density")
            else:
                clear_scene(ref, "density")
            continue
        # Protected scenes first, then hard content rules, the overall air last: removing a wrong module may
        # already restore the air.
        order = ("protected", "module", "redundancy", "limit", "cooldown", "plane", "hook", "air")
        violation = min(report["violations"], key=lambda v: order.index(v["rule"]))
        rule = violation["rule"]
        if rule == "protected":
            if "text_cue" in violation:
                drop_cue(violation["text_cue"], f"protected:{violation['reason']}")
            else:
                clear_scene(violation["chunk_id"], f"protected:{violation['reason']}")
            continue
        if rule in ("module", "cooldown", "limit", "redundancy"):
            if "text_cue" in violation:
                drop_cue(violation["text_cue"], rule)
            elif not chunks[violation["chunk_id"]].get("template") and chunks[violation["chunk_id"]]["type"] == "photo" \
                    and chunks[violation["chunk_id"]] == base_chunks[violation["chunk_id"]]:
                # Nothing of the plan is left on this photo: its automatic treatment goes, the photo shows full-bleed.
                chunk = chunks[violation["chunk_id"]]
                chunk["params"] = {**chunk.get("params", {}), "still_treatment": "full_bleed"}
                fixes.append({"chunk_id": violation["chunk_id"], "changed": "→full_bleed", "why": rule})
            elif rule == "limit" and chunks[violation["chunk_id"]].get("params", {}).get("still_treatment") == "archive_card":
                chunk = chunks[violation["chunk_id"]]
                chunk["params"] = {**chunk["params"], "still_treatment": "dark_mat"}
                chunk["params"].pop("entrance", None)
                fixes.append({"chunk_id": violation["chunk_id"], "changed": "archive_card→dark_mat", "why": rule})
            else:
                clear_scene(violation["chunk_id"], rule)
            continue
        if rule == "plane":
            run = violation["chunk_ids"]
            middle = run[1:-1] or run
            candidates = [("scene", scene_energy(chunks[i]), chunks[i]["end"] - chunks[i]["start"], i) for i in middle]
            _, _, _, index = weakest(candidates)
            for number, cue in enumerate(text_cues):
                if cue and cue.get("chunk_index") == index:
                    drop_cue(number, rule)
            if chunks[index].get("template"):
                clear_scene(index, rule)
            continue
        # air / hook: drop the weakest graphic (inside the hook window for the hook rule).
        limit_end = min(HOOK_SECONDS, max(c["end"] for c in chunks)) if rule == "hook" else float("inf")
        treatments = {int(k): v for k, v in report["treatments"].items()}
        candidates = [("scene", scene_energy(c), c["end"] - c["start"], i) for i, c in enumerate(chunks)
                      if (c.get("template") or (c.get("params", {}).get("still_treatment") in ACTIVE_TREATMENTS))
                      and c["start"] < limit_end]
        candidates += [("text", cue_energy(c), c["end"] - c["start"], n) for n, c in enumerate(text_cues)
                       if c["start"] < limit_end]
        if not candidates:
            # Only automatic treatments remain: show the remaining real photos full-bleed.
            automatic = [i for i, t in treatments.items() if t in ACTIVE_TREATMENTS and chunks[i]["start"] < limit_end]
            if not automatic:
                break
            index = automatic[-1]
            chunks[index]["params"] = {**chunks[index].get("params", {}), "still_treatment": "full_bleed"}
            fixes.append({"chunk_id": index, "changed": f"{treatments[index]}→full_bleed", "why": rule})
            continue
        kind, _, _, ref = weakest(candidates)
        if kind == "text":
            drop_cue(ref, rule)
        elif chunks[ref].get("template"):
            clear_scene(ref, rule)
        else:
            chunks[ref]["params"] = {**chunks[ref]["params"], "still_treatment": "full_bleed"}
            fixes.append({"chunk_id": ref, "changed": "→full_bleed", "why": rule})
    text_cues = [c for c in text_cues if c is not None]
    return chunks, text_cues, fixes, check_plan(chunks, text_cues, episode, words, window_start)
