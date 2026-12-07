"""Stage 2: episode passport, channel memory, director brief, plan checker, speech timing, energy SFX, physics."""
import copy
import json
from pathlib import Path
import re
import tempfile
import threading
import unittest

from automatic_sfx import distribute_sfx, energy_timeline, shape_by_energy
from director_brief import build_brief, chapters, energy_at, load_music_energy, pauses
from editorial_planning import strip_frame_defaults
from episode_style import (BANNABLE, HOOK_STYLES, MODULES, MOTION_PROFILES, THEMES, active_episode, active_scene,
                           dominant_modules, load_history, next_passport, normalize_episode, record_episode)
from motion_timing import resolve_scene_timing
from plan_rules import COOLDOWN, check_plan, fix_plan
from presets import REMOTION_SOUNDS
from remotion_renderer import episode_props
from still_treatment import plan_treatments
from varagent_import import MOTION_INSTRUCTIONS, apply_motion_plan, is_directed_plan

ROOT = Path(__file__).parent
SRC = ROOT / "assets/remotion/paper_card/src"


def scene(i, start, end, kind="ai_video", template=None, **extra):
    chunk = {"id": i, "start": start, "end": end, "duration": end - start, "type": "photo" if kind != "ai_video" else "video",
             "media_kind": kind, "params": {}, "scene_id": "c1", "files": [f"f{i}.mp4"]}
    if template:
        chunk["template"] = template
    chunk.update(extra)
    return chunk


def words(text, start=0.0, step=.4):
    return [{"word": w, "start": start + i * step, "end": start + i * step + .3} for i, w in enumerate(text.split())]


class PassportTests(unittest.TestCase):
    def test_old_passports_keep_their_behaviour_and_bad_values_are_refused(self):
        legacy = normalize_episode({"theme": "horror", "seed": 3})
        self.assertEqual((legacy["hook_style"], legacy["allowed_modules"], legacy["banned_modules"]), (None, None, []))
        self.assertEqual(legacy["motion_profile"], "editorial_crisp")
        for bad in ({"hook_style": "loud"}, {"motion_profile": "wobbly"}, {"density_target": 70},
                    {"allowed_modules": ["nope"]}, {"banned_modules": "marker"}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                normalize_episode(bad)
        both = normalize_episode({"allowed_modules": ["marker", "map"], "banned_modules": ["map"]})
        self.assertEqual(both["allowed_modules"], ["marker"])

    def test_new_passport_has_a_bounded_pool_and_the_hooks_own_devices(self):
        for seed in range(40):
            p = next_passport(None, seed)
            with self.subTest(seed=seed):
                self.assertTrue(7 <= len(p["allowed_modules"]) <= 10)
                self.assertTrue(18 <= p["density_target"] <= 28)  # Stage 4: documentary range of VarAgent
                self.assertFalse(set(p["allowed_modules"]) & set(p["banned_modules"]))
                self.assertTrue(1 <= len(p["banned_modules"]) <= 2 and set(p["banned_modules"]) <= set(BANNABLE))
                self.assertGreaterEqual(sum(MODULES[m]["kind"] == "text" for m in p["allowed_modules"]), 2)
                self.assertGreaterEqual(sum(MODULES[m]["kind"] == "scene" for m in p["allowed_modules"]), 4)
                self.assertGreaterEqual(len(set(p["allowed_modules"]) & set(HOOK_STYLES[p["hook_style"]]["modules"])), 2)
        self.assertEqual(next_passport(None, 7), next_passport(None, 7))

    def test_history_steers_the_next_episode_away_from_the_last_ones(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "channel_history.json"
            chunks = [scene(0, 0, 10, template="stat_callout"), scene(1, 10, 30, "real_photo", template="paper_card_bottom")]
            cues = [{"template": "marker_highlight", "start": 2, "end": 4}]
            first = next_passport(load_history(path), 11, project="ep1")
            entry = record_episode(first, "ep1", chunks, cues, path=path)
            self.assertEqual(entry["dominant_modules"], ["paper_card", "stat_callout", "marker"])
            second = next_passport(load_history(path), 12, project="ep2")
            record_episode(second, "ep2", path=path)
            third = next_passport(load_history(path), 13, project="ep3")
            for key in ("theme", "hook_style", "motion_profile"):
                self.assertNotEqual(first[key], second[key], key)
                self.assertNotIn(third[key], {first[key], second[key]}, key)
            tired = set(entry["dominant_modules"]) - set(HOOK_STYLES[second["hook_style"]]["modules"])
            self.assertFalse(tired & set(second["allowed_modules"]), second)
            # Re-importing an episode does not avoid itself, and a re-record replaces its entry.
            self.assertEqual(next_passport(load_history(path), 11, project="ep1")["theme"], first["theme"] if
                             first["theme"] != second["theme"] else next_passport(load_history(path), 11, project="ep1")["theme"])
            record_episode(first, "ep1", path=path)
            self.assertEqual([e["project"] for e in load_history(path)["episodes"]], ["ep2", "ep1"])
            explicit = next_passport(load_history(path), 14, project="ep4", overrides={"theme": first["theme"]})
            self.assertEqual(explicit["theme"], first["theme"])
            path.write_text("{broken")
            with self.assertRaises(ValueError):
                load_history(path)

    def test_dominant_modules_count_still_treatments(self):
        chunks = [scene(0, 0, 9, "real_photo", params={"still_treatment": "dark_mat"}), scene(1, 9, 10, template="chapter_heading")]
        self.assertEqual(dominant_modules(chunks)[0], ["photo_still", "chapter_heading"])


class HistoryEndpointTests(unittest.TestCase):
    def test_history_endpoints_show_and_record(self):
        import os
        from unittest.mock import patch
        import app as web
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {"CHANNEL_HISTORY_PATH": str(Path(folder) / "h.json")}):
            client = web.app.test_client()
            shown = client.get("/channel_history").get_json()
            self.assertEqual(shown["episodes"], [])
            self.assertIn(shown["next"]["motion_profile"], MOTION_PROFILES)
            web._sessions["s2_hist"] = {"scene_name": "s2_hist", "scene_dir": folder, "chunks": [scene(0, 0, 5, template="stat_callout")],
                                        "text_cues": [], "episode": shown["next"], "busy": False}
            try:
                entry = client.post("/channel_history/record", json={"scene_name": "s2_hist"}).get_json()["entry"]
            finally:
                web._sessions.pop("s2_hist", None)
            self.assertEqual(entry["dominant_modules"], ["stat_callout"])
            self.assertEqual(len(client.get("/channel_history").get_json()["episodes"]), 1)


class BriefTests(unittest.TestCase):
    def test_chapters_pauses_and_music_energy(self):
        chunks = [scene(0, 0, 4, scene_id="a"), scene(1, 4, 9, scene_id="a"), scene(2, 9, 12, scene_id="b")]
        self.assertEqual([(c["id"], c["start"], c["end"]) for c in chapters(chunks)], [("a", 0, 9), ("b", 9, 12)])
        spoken = [{"word": "a", "start": 0, "end": .5}, {"word": "b", "start": 1.2, "end": 1.6}, {"word": "c", "start": 1.7, "end": 2}]
        self.assertEqual(pauses(spoken), [{"after_word": 0, "start": .5, "end": 1.2, "seconds": .7}])
        with tempfile.TemporaryDirectory() as folder:
            Path(folder, "music_plan.json").write_text(json.dumps({"music_plan": {"tracks": [
                {"startTime": 0, "endTime": 100, "energy": "high", "energy_arc": "high->low"},
                {"startTime": 100, "endTime": 200, "energy": "mid"}]}}))
            music = load_music_energy(folder, offset=50, duration=100)
            self.assertEqual([(t["start"], t["end"]) for t in music], [(0, 50), (50, 100)])
            self.assertAlmostEqual(music[0]["arc"][0], .575)  # halfway down the high→low arc
            self.assertAlmostEqual(energy_at(music, 75), .55)
            self.assertEqual(load_music_energy(Path(folder) / "missing"), [])
        brief = build_brief(chunks, spoken, music, next_passport(None, 1))
        self.assertEqual(brief["hook"]["end"], 12)
        self.assertEqual(len(brief["scene_energy_curve"]), 3)
        self.assertIsNone(build_brief(chunks, spoken, music, next_passport(None, 1), window_start=40)["hook"])

    def test_prompts_lost_the_reference_numbers(self):
        import app
        self.assertNotRegex(app.LUNA_INSTRUCTIONS, r"(count_start|arrival_frames|left_frames)\s*:\s*\d")
        self.assertNotIn("69.9", app.LUNA_INSTRUCTIONS)
        self.assertNotRegex(MOTION_INSTRUCTIONS, r"arrival_frames\s*=\s*\d|70\s*%")
        for rule in ("Майера", "breather", "anchor_word", "banned_modules", "hook_style"):
            self.assertIn(rule, MOTION_INSTRUCTIONS)
        self.assertEqual(strip_frame_defaults("arrival_frames:30, line_frames:12, count_start:33; год"), "; год")


class PlanRuleTests(unittest.TestCase):
    def setUp(self):
        self.episode = normalize_episode({"seed": 1})

    def rules(self, chunks, cues=(), episode=None, spoken=()):
        return [v["rule"] for v in check_plan(chunks, list(cues), episode or self.episode, spoken)["violations"]]

    def test_cooldown_and_limits(self):
        chunks = [scene(i, i * 3, i * 3 + 3) for i in range(10)]
        chunks[1]["template"] = chunks[1 + COOLDOWN]["template"] = "chapter_heading"
        self.assertIn("cooldown", self.rules(chunks))
        chunks[1 + COOLDOWN].pop("template")
        chunks[2 + COOLDOWN]["template"] = "chapter_heading"
        self.assertNotIn("cooldown", self.rules(chunks))
        carousel = [scene(i, i * 3, i * 3 + 3, "real_photo") for i in range(12)]
        for i, group in ((0, "a"), (1, "a"), (8, "b"), (9, "b")):
            carousel[i].update(template="photo_carousel_dark", params={"carousel_group": group})
        report = check_plan(carousel, [], self.episode)
        self.assertEqual([v["chunk_id"] for v in report["violations"] if v["rule"] == "limit"], [8])
        banned = normalize_episode({"banned_modules": ["photo_carousel"]})
        self.assertIn("module", self.rules(carousel, episode=banned))

    def test_planes_air_and_redundancy(self):
        chunks = [scene(i, i * 4, i * 4 + 4) for i in range(6)]
        cues = [{"template": "marker_highlight", "chunk_index": i, "start": i * 4 + 1, "end": i * 4 + 2.5, "text": "dos palabras"}
                for i in (1, 2, 3)]
        self.assertIn("plane", self.rules(chunks, cues))
        chunks[2] = scene(2, 8, 12, "real_photo")  # a full-screen photo breaks the run of overlays
        self.assertNotIn("plane", self.rules(chunks, cues))
        busy = [scene(i, i * 4, i * 4 + 4, template=t) for i, t in enumerate(
            ["chapter_heading", "stat_callout", "editorial_statement", "bullet_panel", "lower_third_contrast", "date_countback"])]
        self.assertIn("air", self.rules(busy))
        spoken = words("la tradición oral del pueblo dice que sus antepasados la escondieron")
        long = [{"template": "marker_highlight", "chunk_index": 1, "start": 5, "end": 7,
                 "text": "la tradición oral del pueblo dice"}]
        self.assertIn("redundancy", self.rules(chunks, long))
        copied = [scene(0, 0, 4, template="editorial_statement",
                        params={"text": "la tradición oral del pueblo dice que sus"})] + chunks[1:]
        self.assertIn("redundancy", self.rules(copied, (), spoken=spoken))

    def test_module_pool_and_hook(self):
        pool = normalize_episode({"allowed_modules": ["marker", "stat_callout"], "hook_style": "cold_clean_cinema"})
        chunks = [scene(i, i * 5, i * 5 + 5) for i in range(14)]
        chunks[0]["template"] = "chapter_heading"
        rules = self.rules(chunks, episode=pool)
        self.assertIn("module", rules)
        for i in (0, 4, 8):
            chunks[i].update(template="stat_callout", params={"layout": "overlay"})
        self.assertIn("hook", self.rules(chunks, episode=pool))
        self.assertNotIn("hook", [v["rule"] for v in check_plan(chunks, [], pool, (), window_start=30)["violations"]])

    def test_fix_removes_the_weakest_and_reports(self):
        chunks = [scene(i, i * 4, i * 4 + 4) for i in range(6)]
        base = copy.deepcopy(chunks)
        cues = [{"template": t, "chunk_index": i, "start": i * 4 + 1, "end": i * 4 + 3, "text": "dos palabras",
                 "params": {"energy": e}} for i, e, t in ((1, "impact", "marker_highlight"), (2, "context", "question_panel_bottom"),
                                                         (3, "emphasis", "title_card"))]
        fixed, kept, fixes, report = fix_plan(chunks, cues, base, self.episode)
        self.assertTrue(report["ok"], report)
        self.assertEqual([f["text_cue"] for f in fixes if f["why"] == "plane"], [1])  # the context cue went first
        self.assertTrue(all(c["params"]["energy"] != "context" for c in kept))

    def test_shared_treatment_plan_respects_banned_modules(self):
        photos = [scene(i, i * 3, i * 3 + 3, "real_photo", media_meta={"width": 900, "height": 1200, "orientation": "portrait"})
                  for i in range(12)]
        everything = set(plan_treatments(photos, 5).values())
        self.assertIn("archive_card", everything)
        self.assertNotIn("archive_card", set(plan_treatments(photos, 5, banned=["paper_card"]).values()))
        self.assertEqual(set(plan_treatments(photos, 5, banned=["paper_card", "photo_still"]).values()), {"full_bleed"})
        self.assertEqual(list(plan_treatments(photos, 5, archive_limit=1).values()).count("archive_card"), 1)


class ApplyPlanTests(unittest.TestCase):
    def session(self, episode):
        chunks = [scene(0, 0, 4), scene(1, 4, 8), scene(2, 8, 12), scene(3, 12, 16)]
        spoken = words("uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis "
                       "diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro "
                       "veinticinco veintiseis veintisiete veintiocho veintinueve treinta treintaiuno treintaidos "
                       "treintaitres treintaicuatro treintaicinco treintaiseis treintaisiete treintaiocho", step=.4)
        return {"scene_dir": tempfile.mkdtemp(), "audio_duration": 16, "chunks": copy.deepcopy(chunks), "assets": {},
                # A window after the 25-second cold open: these scenes are not protected.
                "varagent": {"base_chunks": chunks, "words": spoken, "theme": "", "chapters": [], "window": {"start": 100}},
                "language": "es", "cancel": threading.Event(), "episode": episode}

    def plan(self, energy):
        rows = [{"chunk_id": i, "template": t, "text": "dos palabras", "start": i * 4 + 1, "end": i * 4 + 3,
                 "word_start": -1, "word_end": -1, "params_json": "{}", "reason": "",
                 **({"energy": energy} if energy else {})}
                for i, t in ((0, "marker_highlight"), (1, "question_panel_bottom"), (2, "title_card"))]
        return {"scene_updates": [], "text_cues": rows, "transitions": []}

    def test_directed_plans_are_strict_and_old_plans_apply_as_before(self):
        episode = normalize_episode({"seed": 2})
        self.assertTrue(is_directed_plan(self.plan("emphasis")))
        with self.assertRaisesRegex(ValueError, r"\[plane\]"):
            apply_motion_plan(self.session(episode), self.plan("emphasis"))
        session = self.session(episode)
        apply_motion_plan(session, self.plan(None))
        self.assertEqual(session["plan_report"]["mode"], "report")
        self.assertIn("plane", [v["rule"] for v in session["plan_report"]["violations"]])
        self.assertEqual(len(session["text_cues"]), 3)
        session = self.session(episode)
        apply_motion_plan(session, self.plan("emphasis"), check="fix")
        self.assertTrue(session["plan_report"]["ok"])
        self.assertEqual(len(session["text_cues"]), 2)
        with self.assertRaises(ValueError):
            apply_motion_plan(self.session(episode), self.plan("loud"))

    def test_entrance_frames_follow_the_anchor_word_and_the_profile(self):
        chunk = scene(0, 10, 16, template="chapter_heading", params={"text": "capítulo"})
        spoken = words("a b c d e f g h", start=10, step=.5)
        frames = {}
        for profile in MOTION_PROFILES:
            params, note = resolve_scene_timing(chunk, spoken, {"motion_profile": profile}, "emphasis", anchor_word=4)
            frames[profile] = params
            self.assertEqual(note["anchor_frame"], 60)
        self.assertLess(frames["hard_cut_punch"]["arrival_frames"], frames["editorial_crisp"]["arrival_frames"])
        self.assertLess(frames["editorial_crisp"]["arrival_frames"], frames["heavy_cinematic"]["arrival_frames"])
        self.assertGreaterEqual(frames["heavy_cinematic"]["underline_start"], 60 - MOTION_PROFILES["heavy_cinematic"]["lead"])
        kept, _ = resolve_scene_timing({**chunk, "params": {"text": "x", "arrival_frames": 20}}, spoken,
                                       {"motion_profile": "hard_cut_punch"}, "impact", 4)
        self.assertEqual(kept["arrival_frames"], 20)
        untouched, note = resolve_scene_timing(scene(0, 0, 5, template="photo_carousel_dark"), spoken, None)
        self.assertIsNone(note)


class SfxTests(unittest.TestCase):
    def test_no_template_whoosh_on_frame_zero(self):
        self.assertEqual({k for k, v in REMOTION_SOUNDS.items() if v}, {"history_timeline"})

    def test_roles_decide_what_is_heard(self):
        chunks = [scene(i, i * 4, i * 4 + 4, energy=e) for i, e in enumerate(["breather", "context", "impact", "impact", "context"])]
        at = energy_timeline(chunks)
        tracks = [{"asset": "sfx/whoosh.mp3", "start": i * 4 + .1, "end": i * 4 + 1} for i in range(5)]
        tracks += [{"asset": "sfx/marker_scribble.mp3", "start": 4.5, "end": 5.5, "loop": True, "gain_db": -10.46}]
        kept, log = shape_by_energy(tracks, at, "heavy_cinematic", "s")
        self.assertEqual([round(t["start"], 1) for t in kept if t["_role"] == "hit"], [8.1])  # 12.1 is inside the 4.5 s cooldown
        texture = next(t for t in kept if t["_role"] == "texture")
        self.assertLess(texture["gain_db"], -10.46)
        self.assertIn("кулдаун", " ".join(d.get("why", "") for d in log))
        self.assertEqual(len(shape_by_energy(tracks, at, "hard_cut_punch", "s")[0]), 3)  # 4 s apart passes a 2 s cooldown

    def test_emphasis_is_voiced_on_about_a_third_of_scenes(self):
        chunks = [scene(i, i * 5, i * 5 + 5, energy="emphasis") for i in range(400)]
        tracks = [{"asset": "sfx/text3.mp3", "start": i * 5 + .2, "end": i * 5 + .6} for i in range(400)]
        kept, _ = shape_by_energy(tracks, energy_timeline(chunks), "editorial_crisp", "rate")
        self.assertTrue(.28 < len(kept) / 400 < .48, len(kept))

    def test_impact_whooshes_never_repeat_one_file(self):
        chunks = [scene(i, i * 5, i * 5 + 5, energy="impact") for i in range(12)]
        tracks = [{"asset": "sfx/whoosh.mp3", "start": i * 5 + .2, "end": i * 5 + 1} for i in range(12)]
        out = distribute_sfx(tracks, 60, "seed", energies=energy_timeline(chunks), profile="snappy_doc")
        names = [t["asset"] for t in out]
        self.assertEqual(len(names), 12)
        self.assertTrue(all(a != b for a, b in zip(names, names[1:])), names)

    def test_direct_callers_without_roles_keep_the_plain_rotation(self):
        tracks = [{"asset": "sfx/whoosh.mp3", "start": i * .5, "end": i * .5 + .4} for i in range(3)]
        self.assertEqual(len(distribute_sfx(tracks, 5, "x")), 3)


class PhysicsTests(unittest.TestCase):
    def test_props_carry_profile_and_scene_energy(self):
        with active_episode({"theme": "horror", "seed": 1, "motion_profile": "hard_cut_punch"}):
            with active_scene("impact"):
                self.assertEqual(episode_props({})["energy"], "impact")
            self.assertEqual(episode_props({}), {"theme": "horror", "episodeSeed": 1, "motionProfile": "hard_cut_punch"})

    def test_remotion_profiles_match_python_and_themes_have_their_own_archive(self):
        theme = (SRC / "Theme.jsx").read_text()
        block = theme[theme.index("export const MOTION_PROFILES"):theme.index("};", theme.index("export const MOTION_PROFILES"))]
        self.assertEqual(set(re.findall(r"^\s+(\w+): \{ease", block, re.M)), set(MOTION_PROFILES))
        grades = re.findall(r"archiveGrade: '([^']+)'", theme)
        self.assertEqual(len(grades), len(THEMES))
        self.assertEqual(len(set(grades)), len(THEMES))
        self.assertEqual(len(set(t["archive_paper"] for t in THEMES.values())), len(THEMES))
        self.assertIn("cutExit", theme)
        self.assertIn("EASE_OUT = t => motionEase(t)", (SRC / "TextKit.jsx").read_text())
        self.assertIn("hardCut", (SRC / "PaperCard.jsx").read_text())


if __name__ == "__main__":
    unittest.main()
