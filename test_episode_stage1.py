"""Stage 1: test windows, media classification, clean credits, still treatments and the episode passport."""
import copy
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

from PIL import Image

import app as web
from episode_style import normalize_episode, active_episode
from remotion_renderer import episode_props
from source_credit import clean_credit, clean_title, photo_caption
from still_treatment import choose_real_photo, has_default_camera, ai_still_camera, archive_entrance
from varagent_import import apply_motion_plan, import_media, inspect_project, PLAN_SCHEMA, parse_window

ROOT = Path(__file__).resolve().parent


class SourceCreditTests(unittest.TestCase):
    def test_web_page_titles_never_reach_the_screen(self):
        for title in ("National Museum of Anthropology Tours - Book Now | ExpediaExpedia",
                      "PDF) A Monolith on the Street | Academia.eduAcademia.edu",
                      "Monolith of Tlaloc - Real life inspiration for Tlaloc's god power :  r/AgeofMythologyReddit",
                      "Piedra de los Tecomates Museo Nacional Mexico late nineteenth century", "photo.jpg"):
            self.assertIsNone(clean_title(title), title)
        self.assertEqual(clean_title("File:Alfredo_Chavero.jpg"), "Alfredo Chavero")
        self.assertEqual(clean_title("Isla Aguada"), "Isla Aguada")

    def test_credit_is_short_and_never_a_search_engine(self):
        self.assertIsNone(clean_credit({"credit_text": "Google Images (Bright Data)", "archive": "brightdata",
                                        "page_url": "https://www.google.com/goto?url=x"}))
        self.assertIsNone(clean_credit({"credit_text": "Yandex", "page_url": "https://yandex.ru/images/"}))
        self.assertIsNone(clean_credit({"url": "https://images.trvl-media.com/place/1.jpg"}))
        self.assertEqual(clean_credit({"author": "Unknown author", "credit_text": "Wikidata / Wikimedia"}), "Wikidata / Wikimedia")
        self.assertEqual(clean_credit({"page_url": "https://www.inah.gob.mx/fotos/1"}), "inah.gob.mx")
        self.assertEqual(photo_caption({"title": "ExpediaExpedia tours", "credit_text": "Archivo Casasola"}),
                         {"photo_credit": "Archivo Casasola"})
        # Re-sanitizing an already clean asset (saved project) keeps its credit.
        clean = {"caption_title": "Alfredo Chavero", "photo_credit": "Wikidata / Wikimedia", "source": "Локальный файл"}
        self.assertEqual(photo_caption(clean), {"caption_title": "Alfredo Chavero", "photo_credit": "Wikidata / Wikimedia"})


class StillTreatmentTests(unittest.TestCase):
    def photo(self, start, width=2400, height=1600, **params):
        return {"start": start, "params": params, "media_meta": {"width": width, "height": height,
                "orientation": "landscape" if width > height * 1.1 else "portrait" if width < height * .9 else "square"}}

    def test_rotation_is_deterministic_varied_and_respects_orientation(self):
        picks = [choose_real_photo(self.photo(i * 7.3), 11) for i in range(40)]
        self.assertEqual(picks, [choose_real_photo(self.photo(i * 7.3), 11) for i in range(40)])
        self.assertGreaterEqual(len(set(picks)), 3)
        self.assertLess(picks.count("archive_card"), len(picks) / 3)
        portraits = {choose_real_photo(self.photo(i, 900, 1300), 3) for i in range(40)}
        self.assertNotIn("full_bleed", portraits)
        self.assertNotEqual(choose_real_photo(self.photo(5), 1, previous="dark_mat"), "dark_mat")
        self.assertNotEqual(choose_real_photo(self.photo(5), 1, archive_used_recently=True), "archive_card")
        self.assertEqual(choose_real_photo(self.photo(5, still_treatment="editorial_frame"), 1), "editorial_frame")
        with self.assertRaises(ValueError):
            choose_real_photo(self.photo(5, still_treatment="paper"), 1)

    def test_ai_still_camera_and_entrances_vary(self):
        self.assertTrue(has_default_camera({"preset": "PHOTO_STATIC", "params": {"zoom_start": 0, "zoom_end": 0}}))
        presets = {ai_still_camera({"start": i * 3.1}, 9)[0] for i in range(30)}
        self.assertEqual(presets, {"PHOTO_SLOW_ZOOM", "PHOTO_SLOW_ZOOM_OUT", "PHOTO_PAN"})
        self.assertGreater(len({archive_entrance({"start": i, "params": {}}, 4) for i in range(30)}), 4)


class EpisodeTests(unittest.TestCase):
    def test_episode_defaults_and_validation(self):
        pick = lambda e: {k: e[k] for k in ("theme", "seed")}
        self.assertEqual(pick(normalize_episode(None)), {"theme": "neutral", "seed": 0})
        self.assertEqual(pick(normalize_episode({"theme": "horror"}, {"seed": 7})), {"theme": "horror", "seed": 7})
        with self.assertRaises(ValueError):
            normalize_episode({"theme": "neon"})
        with self.assertRaises(ValueError):
            normalize_episode({"seed": -1})

    def test_renders_receive_theme_and_seed_only_inside_a_build(self):
        self.assertEqual(episode_props({"a": 1}), {"a": 1})
        with active_episode({"theme": "paleo", "seed": 5}):
            self.assertEqual(episode_props({"a": 1}), {"theme": "paleo", "episodeSeed": 5, "motionProfile": "editorial_crisp", "a": 1})
            self.assertEqual(episode_props({"theme": "horror"})["theme"], "horror")

    def test_render_mjs_prefers_explicit_browser(self):
        if not subprocess.run(["which", "node"], capture_output=True).returncode == 0:
            self.skipTest("node missing")
        render = ROOT / "assets/remotion/paper_card/render.mjs"
        result = subprocess.run(["node", str(render), "--print-browser"], capture_output=True, text=True,
                                env={**os.environ, "REMOTION_BROWSER_EXECUTABLE": "/bin/sh"})
        self.assertEqual(result.stdout.strip(), "/bin/sh")
        missing = subprocess.run(["node", str(render), "--print-browser"], capture_output=True, text=True,
                                 env={**os.environ, "REMOTION_BROWSER_EXECUTABLE": "/nonexistent/chrome"})
        self.assertNotEqual(missing.returncode, 0)


class WindowAndClassificationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "project"
        (self.root / "vid_img").mkdir(parents=True)
        (self.root / "generated").mkdir()
        (self.root / "vid_img" / "001.mp4").touch()
        Image.new("RGB", (2048, 1152)).save(self.root / "vid_img" / "002.webp")
        Image.new("RGB", (680, 1024)).save(self.root / "generated" / "003.jpg")
        (self.root / "vid_img" / "004.mp4").touch()
        (self.root / "voice.wav").touch()
        clips = [{"id": 1, "file": "1.mp4", "startTime": 0, "endTime": 3},
                 {"id": 2, "file": "2.mp4", "startTime": 3, "endTime": 6},
                 {"id": 3, "file": "3.mp4", "startTime": 6, "endTime": 9, "source": "real_photo",
                  "real_meta": {"title": "Tours - Book Now | ExpediaExpedia", "credit_text": "Google Images (Bright Data)"}},
                 {"id": 4, "file": "4.mp4", "startTime": 9, "endTime": 12}]
        words = [{"text": f"w{i}", "start": i * .5 + .05, "end": i * .5 + .4} for i in range(24)]
        (self.root / "montage_plan.json").write_text(json.dumps({"audioDuration": 12, "clips": clips}))
        (self.root / "transcription.json").write_text(json.dumps({"language": "es", "words": words}))

    def test_media_is_classified_with_real_dimensions(self):
        chunks = inspect_project(str(self.root))["chunks"]
        self.assertEqual([c["media_kind"] for c in chunks], ["ai_video", "ai_still", "real_photo", "ai_video"])
        self.assertEqual(chunks[1]["media_meta"], {"width": 2048, "height": 1152, "orientation": "landscape"})
        self.assertEqual(chunks[2]["media_meta"]["orientation"], "portrait")
        self.assertNotIn("_photo_caption", chunks[2])  # Junk title and a search engine credit: nothing on screen.

    def test_time_window_trims_edge_scenes_and_rebases_words(self):
        info = inspect_project(str(self.root), 0, {"start_sec": 4.5, "duration_sec": 6})
        self.assertEqual([c["varagent_clip"] for c in info["chunks"]], [2, 3, 4])
        self.assertEqual([c["id"] for c in info["chunks"]], [0, 1, 2])
        self.assertAlmostEqual(info["chunks"][0]["end"], 1.5)
        self.assertAlmostEqual(info["chunks"][0]["varagent_source"]["head"], 1.5)
        self.assertAlmostEqual(info["duration"], 6)
        self.assertEqual(info["window"]["start"], 4.5)
        self.assertEqual(info["words"][0]["word"], "w9")
        self.assertAlmostEqual(info["words"][0]["start"], .05)
        self.assertTrue(all(0 <= w["start"] < 6 for w in info["words"]))

    def test_scene_window_uses_whole_scenes(self):
        info = inspect_project(str(self.root), 0, {"scene_from": 2, "scene_to": 3})
        self.assertEqual(info["window"]["start"], 3)
        self.assertEqual(info["duration"], 6)
        self.assertEqual(info["source_files"][0].rsplit("/", 1)[1], "002.webp")
        with self.assertRaisesRegex(ValueError, "сцен"):
            inspect_project(str(self.root), 0, {"scene_from": 3, "scene_to": 9})
        self.assertIsNone(parse_window({"start_sec": None}))

    def test_window_import_cuts_voice_at_offset(self):
        info = inspect_project(str(self.root), 0, {"scene_from": 2, "scene_to": 3})
        with patch("varagent_import._run") as run:
            imported = import_media(info, self.temp.name, lambda _: None)
        voice = run.call_args_list[-1].args[0]
        self.assertEqual(voice[voice.index("-ss") + 1], "3.000000")
        self.assertEqual(imported["varagent"]["window"]["first_scene"], 2)

    def session(self):
        info = inspect_project(str(self.root))
        folder = Path(self.temp.name) / "session"
        (folder / "downloads").mkdir(parents=True)
        for c in info["chunks"]:
            c["files"] = [f"varagent_{c['id']:04d}{'.jpg' if c['type'] == 'photo' else '.mp4'}"]
            (folder / "downloads" / c["files"][0]).touch()
        return {"scene_dir": str(folder), "audio_duration": 12, "chunks": copy.deepcopy(info["chunks"]), "assets": {},
                "varagent": {"base_chunks": info["chunks"], "words": info["words"], "theme": "t", "chapters": []},
                "language": "es", "cancel": threading.Event(), "episode": {"theme": "neutral", "seed": 4}}

    def test_old_plans_without_new_keys_still_apply_and_episode_travels(self):
        session = self.session()
        apply_motion_plan(session, {"scene_updates": [], "text_cues": [], "transitions": []})
        self.assertEqual({k: session["episode"][k] for k in ("theme", "seed")}, {"theme": "neutral", "seed": 4})
        apply_motion_plan(session, {"scene_updates": [], "text_cues": [], "transitions": [],
                                    "episode": {"theme": "paleo", "seed": 9},
                                    "still_treatments": [{"chunk_id": 2, "treatment": "archive_card",
                                                          "entrance": "top", "reason": ""}]})
        self.assertEqual({k: session["episode"][k] for k in ("theme", "seed")}, {"theme": "paleo", "seed": 9})
        self.assertEqual(session["chunks"][2]["params"]["still_treatment"], "archive_card")
        self.assertIn("episode", PLAN_SCHEMA["properties"])

    def test_ai_still_is_never_an_archive_print(self):
        session = self.session()
        with self.assertRaisesRegex(ValueError, "ИИ-стоп-кадр"):
            apply_motion_plan(session, {"scene_updates": [], "text_cues": [], "transitions": [],
                                        "still_treatments": [{"chunk_id": 1, "treatment": "archive_card", "entrance": "", "reason": ""}]})
        with self.assertRaisesRegex(ValueError, "ИИ-стоп-кадр"):
            apply_motion_plan(session, {"scene_updates": [{"chunk_id": 1, "template": "paper_card_bottom", "params_json": "{}",
                                                           "media_mode": "frame", "frame_offset": 0, "reason": ""}],
                                        "text_cues": [], "transitions": []})

    def test_build_chunks_carry_kind_and_sanitize_legacy_captions(self):
        session = self.session()
        session["varagent"].update(source_dir=str(self.root), source_files=[])
        name = session["chunks"][2]["files"][0]
        session["assets"] = {name: {"caption_title": "Tours - Book Now | ExpediaExpedia", "generated_by_varagent": True,
                                    "caption_text": "Wikidata / Wikimedia"}}
        for chunk in session["chunks"]:
            chunk.pop("media_kind")  # A project imported before classification.
        session["chunks"][1].update(energy="impact", anchor_word=3)  # Stage 2: the scene role must reach the builder
        built = web._prepare_build_chunks(session)
        self.assertEqual([c["media_kind"] for c in built], ["ai_video", "ai_still", "real_photo", "ai_video"])
        self.assertEqual((built[1]["energy"], built[1]["anchor_word"]), ("impact", 3))
        self.assertEqual(built[2]["_photo_captions"][name], {"photo_credit": "Wikidata / Wikimedia"})


class ArchiveGuardTests(unittest.TestCase):
    def test_builder_refuses_archive_for_ai_still(self):
        from ffmpeg_builder import _render_preset
        with self.assertRaisesRegex(ValueError, "ИИ-стоп-кадр"):
            _render_preset(["x.webp"], "out.mp4", 2, {"type": "photo", "media_kind": "ai_still"},
                           archive={"background": "paper", "fade": 0, "exit": 0})


if __name__ == "__main__":
    unittest.main()
