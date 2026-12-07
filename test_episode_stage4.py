"""Stage 4: channel typography (Barlow Condensed / IBM Plex Sans / IBM Plex Mono instead of Coolvetica), documentary
density 18–28 % with 65 % air, and the protected scenes of the director's styleguide (cold open, drawn register,
locked frames)."""
import copy
import json
from pathlib import Path
import re
import subprocess
import unittest

from director_brief import build_brief
from episode_style import COLD_OPEN_SECONDS, DENSITY_BANDS, DOC_DENSITY_RANGE, next_passport, normalize_episode
from plan_rules import DOC_MIN_AIR, LEGACY_MIN_AIR, air_floor, check_plan, documentary_mode, fix_plan
from presets import asset_path
from protected_scenes import mark_protected, protected_reason, protected_summary, scene_markers
from still_treatment import plan_treatments
from varagent_import import MOTION_INSTRUCTIONS, ensure_protected

ROOT = Path(__file__).parent
PKG = ROOT / "assets/remotion/paper_card"
SRC = PKG / "src"
DOC = {"hook_style": "cold_clean_cinema", "density_target": 20, "seed": 1}
LEGACY = {"density_target": 45, "seed": 1}


def scene(i, start, end, kind="ai_video", template=None, **extra):
    chunk = {"id": i, "start": start, "end": end, "duration": end - start, "type": "photo" if kind != "ai_video" else "video",
             "media_kind": kind, "params": {}, "scene_id": "c1", "files": [f"f{i}.mp4"]}
    if template:
        chunk["template"] = template
    chunk.update(extra)
    return chunk


def cue(i, start, end, template="marker_highlight", **params):
    return {"template": template, "text": "dos palabras", "start": start, "end": end, "chunk_index": i,
            "params": {"energy": "emphasis", **params}}


def rules(report, rule):
    return [v for v in report["violations"] if v["rule"] == rule]


class TypographyTests(unittest.TestCase):
    def test_no_coolvetica_anywhere_in_tracked_sources(self):
        files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
        hits = []
        for name in files:
            path = ROOT / name
            if name == Path(__file__).name or not path.is_file() or path.suffix in {".mov", ".mp4", ".png", ".jpg", ".webp",
                                                                                     ".ttf", ".woff", ".woff2", ".wav", ".mp3"}:
                continue
            try:
                text = path.read_text(errors="ignore")
            except OSError:
                continue
            for line in text.splitlines():
                if re.search("coolvetica", line, re.I) and not line.startswith("RENAMED_ASSETS"):
                    hits.append(f"{name}: {line.strip()[:80]}")
        self.assertEqual(hits, [])
        self.assertFalse(list((PKG / "public/fonts").glob("*coolvetica*")) if (PKG / "public/fonts").exists() else [])
        for old in ("coolvetica-rg.ttf", "special-elite.ttf", "libre-baskerville-italic.ttf"):
            self.assertFalse((PKG / "public/fonts" / old).exists(), old)

    def test_three_fontsource_families_are_bundled_locally(self):
        deps = json.loads((PKG / "package.json").read_text())["dependencies"]
        for package in ("@fontsource/barlow-condensed", "@fontsource/ibm-plex-sans", "@fontsource/ibm-plex-mono"):
            self.assertIn(package, deps)
        fonts = (SRC / "Fonts.jsx").read_text()
        for weight in ("barlow-condensed/latin-600.css", "barlow-condensed/latin-ext-700.css", "ibm-plex-sans/latin-400.css",
                       "ibm-plex-sans/latin-ext-600.css", "ibm-plex-mono/latin-400.css", "ibm-plex-mono/latin-ext-500.css"):
            self.assertIn(f"@fontsource/{weight}", fonts)
        self.assertIn("¿", fonts)
        self.assertIn("ñ", fonts)
        for path in SRC.rglob("*.jsx"):
            text = path.read_text()
            self.assertNotIn("useCoolvetica", text, path.name)
            self.assertNotIn("fonts.googleapis", text, path.name)
            self.assertNotRegex(text, r"Libre Baskerville|Special Elite", path.name)

    def test_every_role_is_a_channel_face(self):
        fonts = (SRC / "Fonts.jsx").read_text()
        self.assertRegex(fonts, r"display:\s*'\"Barlow Condensed\"")
        self.assertRegex(fonts, r"ui:\s*'\"IBM Plex Sans\"")
        self.assertRegex(fonts, r"mono:\s*'\"IBM Plex Mono\"")
        # Components take faces from the roles, never a hard-coded family.
        for path in SRC.rglob("*.jsx"):
            if path.name == "Fonts.jsx":
                continue
            self.assertNotRegex(path.read_text(), r"fontFamily:\s*['\"][A-Z]", path.name)

    def test_old_overlay_name_still_resolves(self):
        self.assertTrue(asset_path("overlays/support_channel_de_coolvetica.mov").name == "support_channel_de.mov")
        self.assertTrue(asset_path("overlays/support_channel_de.mov").exists())
        meta = json.loads((ROOT / "assets/overlays/support_channel_de.mov.json").read_text())
        self.assertEqual(meta["font"], "IBM Plex Sans")


class DensityTests(unittest.TestCase):
    def test_generated_passports_are_documentary(self):
        for seed in range(40):
            passport = next_passport(seed=seed, project=f"p{seed}")
            low, high = DENSITY_BANDS[passport["hook_style"]]
            self.assertTrue(DOC_DENSITY_RANGE[0] <= low <= passport["density_target"] <= high <= DOC_DENSITY_RANGE[1])
            self.assertTrue(documentary_mode(normalize_episode(passport)))
            self.assertEqual(air_floor(passport), DOC_MIN_AIR)

    def test_legacy_passports_keep_the_old_air(self):
        self.assertEqual(DOC_MIN_AIR, .65)
        self.assertEqual(air_floor(LEGACY), LEGACY_MIN_AIR)
        self.assertEqual(air_floor(None), LEGACY_MIN_AIR)
        self.assertEqual(air_floor({"hook_style": "dossier_zoom", "density_target": 50}), LEGACY_MIN_AIR)
        self.assertEqual(normalize_episode(None)["density_target"], 45)

    def test_documentary_plan_needs_65_percent_air(self):
        chunks = [scene(i, 10 * i, 10 * i + 10) for i in range(10)]   # 100 s, not marked: only the air rule speaks
        cues = [cue(2 * i, 20 * i, 20 * i + 6) for i in range(5)]       # 30 s of graphics → air 70 %
        self.assertFalse(rules(check_plan(chunks, cues, DOC), "air"))
        cues = [cue(2 * i, 20 * i, 20 * i + 8) for i in range(5)]       # 40 s → air 60 %
        report = check_plan(chunks, cues, DOC)
        self.assertTrue(rules(report, "air"))
        self.assertEqual(report["min_air_percent"], 65)
        self.assertFalse(rules(check_plan(chunks, cues, LEGACY), "air"))
        self.assertEqual(check_plan(chunks, cues, LEGACY)["min_air_percent"], 33)

    def test_prompts_ask_for_surgical_graphics(self):
        self.assertIn("ГРАФИКА ХИРУРГИЧЕСКИ", MOTION_INSTRUCTIONS)
        self.assertIn("18–28", MOTION_INSTRUCTIONS)
        self.assertIn("65", MOTION_INSTRUCTIONS)
        self.assertIn("ЗАЩИЩЁННЫЕ СЦЕНЫ", MOTION_INSTRUCTIONS)
        brief = build_brief([scene(0, 0, 10)], [], episode=DOC, window_start=100)
        self.assertEqual(brief["density"]["min_air_percent"], 65)
        self.assertEqual(brief["density"]["documentary_range_percent"], list(DOC_DENSITY_RANGE))


class ProtectedSceneTests(unittest.TestCase):
    def test_cold_open_follows_episode_time(self):
        self.assertEqual(COLD_OPEN_SECONDS, 25)
        self.assertEqual(protected_reason(scene(0, 20, 30)), "cold_open")
        self.assertIsNone(protected_reason(scene(0, 25, 30)))
        self.assertIsNone(protected_reason(scene(0, 0, 5), offset=100))

    def test_drawn_register_and_locked_frames(self):
        drawn = scene(0, 40, 50, visual_intent="Hand-made pastel illustration on kraft paper. NEGATIVE: photo")
        self.assertEqual(protected_reason(drawn), "illustrated_moment")
        self.assertEqual(scene_markers(drawn)[0], ["hand-made", "illustration", "kraft paper", "pastel"])
        negative = scene(0, 40, 50, visual_intent="Documentary footage of a quarry. NEGATIVE: illustration, watercolor, ink")
        self.assertIsNone(protected_reason(negative))
        record = scene(0, 40, 50, kind="real_photo", reason="ilustración de época de Alfredo Chavero")
        self.assertIsNone(protected_reason(record))
        spanish = scene(0, 40, 50, kind="ai_still", reason="acuarela hecha a mano del pueblo")
        self.assertEqual(protected_reason(spanish), "illustrated_moment")
        locked = scene(0, 40, 50, visual_intent="Locked-off shot from a fixed tripod, the monolith at dusk")
        self.assertEqual(protected_reason(locked), "locked_frame")
        both = mark_protected([scene(0, 0, 5, visual_intent="engraving, locked-off")])[0]
        self.assertEqual(both["protected"]["reasons"], ["cold_open", "illustrated_moment", "locked_frame"])
        summary = protected_summary(mark_protected([scene(0, 0, 5), scene(1, 30, 40), copy.deepcopy(drawn)]))
        self.assertEqual(summary["count"], 2)
        self.assertEqual(summary["by_reason"], {"cold_open": 1, "illustrated_moment": 1, "locked_frame": 0})

    def window(self):
        chunks = mark_protected([scene(0, 0, 10), scene(1, 10, 20), scene(2, 20, 30, kind="ai_still"),
                                 scene(3, 30, 40, kind="ai_still", visual_intent="charcoal drawn sheet"),
                                 scene(4, 40, 50), scene(5, 50, 60, visual_intent="locked-off, fixed tripod"),
                                 scene(6, 60, 70), scene(7, 70, 80, kind="real_photo")])
        return chunks

    def test_strict_check_rejects_graphics_on_protected_scenes(self):
        base = self.window()
        self.assertEqual([c["protected_reason"] for c in base], ["cold_open", "cold_open", "cold_open",
                                                                  "illustrated_moment", None, "locked_frame", None, None])
        self.assertFalse(rules(check_plan(base, [], DOC), "protected"))
        chunks = copy.deepcopy(base)
        chunks[3]["template"] = "photo_dissection"
        chunks[1]["params"]["still_treatment"] = "archive_card"
        cues = [cue(5, 52, 55), cue(6, 61, 64)]
        found = rules(check_plan(chunks, cues, DOC), "protected")
        self.assertEqual(sorted((v["chunk_id"], v["reason"]) for v in found),
                         [(1, "cold_open"), (3, "illustrated_moment"), (5, "locked_frame")])
        chunks, cues, fixes, report = fix_plan(chunks, cues, base, DOC)
        self.assertFalse(rules(report, "protected"))
        self.assertNotIn("template", chunks[3])
        self.assertEqual([c["chunk_index"] for c in cues], [6])
        self.assertTrue(any(f["why"].startswith("protected:") for f in fixes))

    def test_one_explicit_marker_may_accent_the_cold_open(self):
        base = self.window()
        accent = cue(1, 12, 15, cold_open_accent=True)
        self.assertFalse(rules(check_plan(base, [accent], DOC), "protected"))
        self.assertTrue(rules(check_plan(base, [cue(1, 12, 15)], DOC), "protected"))
        self.assertTrue(rules(check_plan(base, [cue(1, 12, 15, template="question_panel_bottom", cold_open_accent=True)],
                                         DOC), "protected"))
        second = cue(2, 22, 24, cold_open_accent=True)
        self.assertEqual(len(rules(check_plan(base, [accent, second], DOC), "protected")), 1)

    def test_protected_photos_stay_full_bleed(self):
        chunks = [scene(i, 10 * i, 10 * i + 10, kind="real_photo", media_meta={"width": 2000, "height": 1200,
                                                                              "orientation": "landscape"})
                  for i in range(6)]
        free = plan_treatments(chunks, 7)
        self.assertTrue(any(t != "full_bleed" for t in free.values()))
        for chunk in chunks:
            chunk["protected_reason"] = "locked_frame"
        self.assertEqual(set(plan_treatments(chunks, 7).values()), {"full_bleed"})

    def test_brief_and_old_sessions_carry_the_protection(self):
        chunks = [scene(0, 0, 10), scene(1, 10, 20, visual_intent="linocut print"), scene(2, 20, 30)]
        session = {"episode": DOC, "varagent": {"base_chunks": copy.deepcopy(chunks), "words": [], "window": {"start": 0}}}
        summary = ensure_protected(session)
        self.assertEqual(summary["by_reason"], {"cold_open": 3, "illustrated_moment": 1, "locked_frame": 0})
        self.assertIn("protected_reason", session["varagent"]["base_chunks"][2])
        brief = build_brief(session["varagent"]["base_chunks"], [], episode=DOC)
        self.assertEqual(brief["protected_scenes"]["count"], 3)
        later = build_brief(mark_protected(copy.deepcopy(chunks), 200), [], episode=DOC, window_start=200)
        self.assertEqual(later["protected_scenes"]["by_reason"], {"cold_open": 0, "illustrated_moment": 1, "locked_frame": 0})
        self.assertEqual(brief["hook"]["cold_open_end"], COLD_OPEN_SECONDS)

    def test_removing_a_template_does_not_loop_on_cooldown(self):
        base = [scene(i, 100 + 10 * i, 110 + 10 * i, kind="real_photo",
                      media_meta={"width": 1200, "height": 800, "orientation": "landscape"}) for i in range(8)]
        mark_protected(base, 0)
        chunks = copy.deepcopy(base)
        for i in (1, 2, 3, 4):
            chunks[i]["template"] = "photo_dissection"
        chunks, cues, fixes, report = fix_plan(chunks, [], base, DOC)
        self.assertTrue(report["ok"], report["violations"])
        self.assertLess(len(fixes), 20)


REAL = Path("/home/user/coatlinchan-monolito-varagent")


@unittest.skipUnless(REAL.exists(), "VarAgent project of the episode is not here")
class RealProjectTests(unittest.TestCase):
    def test_coatlinchan_protected_scenes(self):
        from varagent_import import inspect_project
        info = inspect_project(str(REAL))
        protected = info["protected"]
        self.assertEqual(protected["by_reason"]["cold_open"], 7)
        self.assertEqual(protected["count"], 18)
        rows = {r["varagent_scene"]: r["reason"] for r in protected["scenes"]}
        self.assertEqual(rows.get(26), "illustrated_moment")
        self.assertEqual(rows.get(14), "locked_frame")
        self.assertNotIn(29, rows)


if __name__ == "__main__":
    unittest.main()
