"""Stage 3: honest air (clean photos vs motion graphics), density unloading, map skins and camera presets, offline map
tiles, the two full-screen documentary modules, one single upscale of VarAgent clips and the template catalogue."""
import copy
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import unittest
from unittest import mock

import ffmpeg_builder
from episode_style import HOOK_STYLES, MODULES, THEMES, active_episode, active_scene, next_passport, normalize_episode
from fullscreen_documentary import dissection_params, split_group_params
from geographic_maps import CAMERA_PRESETS, MAP_SKINS, choose_camera_preset, geographic_params
from motion_timing import resolve_scene_timing
from plan_rules import DENSITY_TOLERANCE, check_plan, fix_plan
from presets import REMOTION_TEMPLATES, graph_for_scene, validate_scene
from reference_templates import comparison_groups
from varagent_import import MOTION_INSTRUCTIONS, NATIVE_SIZE, apply_motion_plan, import_media
from editorial_planning import CONTRACTS

ROOT = Path(__file__).parent
SRC = ROOT / "assets/remotion/paper_card/src"
HAS_NODE = shutil.which("node") is not None


def scene(i, start, end, kind="ai_video", template=None, **extra):
    chunk = {"id": i, "start": start, "end": end, "duration": end - start, "type": "photo" if kind != "ai_video" else "video",
             "media_kind": kind, "params": {}, "scene_id": "c1", "files": [f"f{i}.mp4"]}
    if template:
        chunk["template"] = template
    chunk.update(extra)
    return chunk


def cue(i, start, end, energy="context", template="marker_highlight"):
    return {"template": template, "text": "dos palabras", "start": start, "end": end, "chunk_index": i,
            "params": {"energy": energy}}


class AirTests(unittest.TestCase):
    def test_clean_photos_are_a_switch_of_plane_not_graphics(self):
        chunks = [scene(0, 0, 4, "real_photo", params={"still_treatment": "dark_mat"}),
                  scene(1, 4, 8, "real_photo", params={"still_treatment": "full_bleed"}),
                  scene(2, 8, 12, "real_photo", params={"still_treatment": "full_bleed"}),
                  scene(3, 12, 16)]
        report = check_plan(chunks, [], {"seed": 1})
        self.assertTrue(report["ok"], report["violations"])
        self.assertEqual((report["air_percent"], report["motion_graphics_percent"]), (100.0, 0))
        self.assertEqual(report["clean_photo_percent"], 75.0)
        self.assertEqual(report["clean_footage_percent"], 25.0)
        self.assertEqual(report["planes"][:3], ["switch"] * 3)

    def test_overlays_cards_and_modules_are_motion_graphics(self):
        chunks = [scene(0, 0, 4, "real_photo", params={"still_treatment": "dark_mat"}),
                  scene(1, 4, 8, "real_photo", params={"still_treatment": "archive_card"}),
                  scene(2, 8, 12, "real_photo", template="photo_dissection", params={"tag": "detalle"}),
                  scene(3, 12, 16)]
        report = check_plan(chunks, [cue(0, 1, 3)], {"seed": 1})
        # Text over the mat (2 s) + archive print (4 s) + dissection (4 s) = 10 of 16 s; the rest of the mat is a clean photo.
        self.assertEqual(report["motion_graphics_percent"], 62.5)
        self.assertEqual(report["clean_photo_percent"], 12.5)
        self.assertEqual(report["graphics_percent"], report["motion_graphics_percent"])
        self.assertEqual(report["air_percent"], 37.5)
        self.assertNotIn("air", [v["rule"] for v in report["violations"]])
        # Before Stage 3 the clean mat counted as graphics too: 14 of 16 s, 12.5 % air, an air violation.

    def test_auto_fix_unloads_a_plan_far_above_the_density_target(self):
        chunks = [scene(i, i * 3, i * 3 + 3) for i in range(9)]
        base = copy.deepcopy(chunks)
        # Overlay, air, overlay, air … : every rule passes, but 5 of 9 scenes carry text against a 35 % target.
        cues = [cue(0, .05, 2.95, "context"), cue(2, 6.05, 8.95, "emphasis", "question_panel_top"),
                cue(4, 12.05, 14.95, "context", "impact_typewriter"), cue(6, 18.05, 20.95, "breather", "title_card"),
                cue(8, 24.05, 26.95, "impact", "fracture_words")]
        episode = {"seed": 3, "density_target": 35}
        strict = check_plan(chunks, cues, episode)
        self.assertTrue(strict["ok"], strict["violations"])
        self.assertGreater(strict["density_gap"], DENSITY_TOLERANCE)
        self.assertTrue(any("авто-исправление" in w for w in strict["warnings"]))
        _, kept, fixes, report = fix_plan(chunks, cues, base, episode)
        self.assertLessEqual(report["density_gap"], DENSITY_TOLERANCE)
        self.assertTrue(fixes and all(f["why"] == "density" for f in fixes))
        energies = [c["params"]["energy"] for c in kept]
        self.assertIn("emphasis", energies)
        self.assertIn("impact", energies)
        self.assertNotIn("breather", energies)  # the quietest goes first
        # A plan near its target is left alone.
        _, untouched, none, _ = fix_plan(chunks, cues[:2], base, {"seed": 3, "density_target": 35})
        self.assertEqual((len(untouched), none), (2, []))


class MapTests(unittest.TestCase):
    GEO = {"mode": "terrain", "title": "Coatlinchan",
           "markers": [{"position": [-98.873, 19.448], "label": "Coatlinchan", "start_frame": 10}],
           "routes": [{"points": [[-98.873, 19.448], [-99.186, 19.426]], "label": "Museo", "start_frame": 20}]}

    def cameras(self, preset, frames=150):
        return geographic_params({"geo": {**self.GEO, "camera_preset": preset}}, frames)["camera"]

    def test_four_camera_behaviours(self):
        self.assertEqual(set(CAMERA_PRESETS), {"tactical_topdown", "low_terrain_flyover", "regional_zoom", "slow_orbit"})
        top = self.cameras("tactical_topdown")
        self.assertTrue(all(c["pitch"] <= 10 for c in top))
        fly = self.cameras("low_terrain_flyover")
        self.assertTrue(all(55 <= c["pitch"] <= 68 for c in fly))
        self.assertNotEqual(fly[0]["center"], fly[-1]["center"])
        dive = self.cameras("regional_zoom")
        self.assertGreaterEqual(dive[-1]["zoom"] - dive[0]["zoom"], 2.5)
        orbit = self.cameras("slow_orbit")
        self.assertGreaterEqual(abs(orbit[-1]["bearing"] - orbit[0]["bearing"]), 20)
        self.assertLessEqual(orbit[-1]["zoom"] - orbit[0]["zoom"], .5)
        for preset in CAMERA_PRESETS:
            cams = self.cameras(preset)
            self.assertEqual((cams[0]["frame"], cams[-1]["frame"]), (0, 149))

    def test_presets_follow_the_scene_role_and_the_episode_seed(self):
        point = {k: v for k, v in self.GEO.items() if k != "routes"}
        self.assertEqual(choose_camera_preset(self.GEO, "context", 1), "tactical_topdown")  # a route reads best from above
        picks = {choose_camera_preset(point, "impact", seed) for seed in range(30)}
        self.assertEqual(picks, {"regional_zoom", "low_terrain_flyover"})
        flat = {choose_camera_preset({**point, "mode": "flat"}, "emphasis", seed) for seed in range(30)}
        self.assertFalse(flat & {"low_terrain_flyover", "slow_orbit"})
        # Old plans keep their keyframes; both at once is refused.
        old = {**self.GEO, "camera": [{"frame": 0, "center": [8, 46], "zoom": 6, "pitch": 35},
                                      {"frame": 149, "center": [8, 46], "zoom": 7, "pitch": 55}]}
        self.assertEqual(geographic_params({"geo": old}, 150)["camera"], old["camera"])
        with self.assertRaises(ValueError):
            geographic_params({"geo": {**old, "camera_preset": "slow_orbit"}}, 150)
        with self.assertRaises(ValueError):
            geographic_params({"geo": {**self.GEO, "camera_preset": "spin"}}, 150)
        with self.assertRaises(ValueError):
            geographic_params({"geo": {"title": "nothing to show"}}, 150)

    def test_the_builder_passes_role_and_seed_to_the_map(self):
        calls = []
        with mock.patch.object(ffmpeg_builder, "render_remotion", lambda *a: calls.append(a)), \
                mock.patch.object(ffmpeg_builder, "_render_preset"), active_episode({"theme": "horror", "seed": 4}), \
                active_scene("impact"), tempfile.TemporaryDirectory() as folder:
            s = {"type": "photo", "template": "map_geographic", "start": 0, "end": 5, "params": {"geo": {
                k: v for k, v in self.GEO.items() if k != "routes"}}}
            ffmpeg_builder._render_remotion_template(str(ROOT / "assets/remotion/paper_card/public/vintage11.png"),
                                                     str(Path(folder) / "m.mp4"), 5, s, 960, 540, [], None, None)
        geo = calls[0][5]["geo"]
        self.assertIn(geo["camera_preset"], ("regional_zoom", "low_terrain_flyover"))

    def test_four_skins_one_per_theme(self):
        jsx = (SRC / "GeographicMap.jsx").read_text()
        block = jsx[jsx.index("export const MAP_SKINS"):jsx.index("};", jsx.index("export const MAP_SKINS"))]
        skins = re.findall(r"^  (\w+):\{ground:'(#\w+)'", block, re.M)
        self.assertEqual({name for name, _ in skins}, set(THEMES))
        self.assertEqual(set(MAP_SKINS), set(THEMES))
        self.assertEqual(len({ground for _, ground in skins}), 4)
        for key in ("route:", "pin:", "vignette:", "label:", "title:", "relief:", "raster:"):
            self.assertEqual(block.count(key), 4, key)
        self.assertEqual(len(set(re.findall(r"place:'([\w-]+)'", block))), 4)
        # One camera move is no longer baked in.
        self.assertNotIn("'pitch':35", (ROOT / "editorial_planning.py").read_text())
        self.assertIn("camera_preset", CONTRACTS["map_geographic"]["params"]["geo"])

    @unittest.skipUnless(HAS_NODE, "node не установлен")
    def test_offline_tiles_fall_back_instead_of_an_empty_map(self):
        script = """
import {startMapTiles} from %s;
const tiles = await startMapTiles(%s, {offline: true});
const sat = await fetch(tiles.url + 'satellite/3/1/2'), dem = await fetch(tiles.url + 'terrain/3/1/2');
const satBytes = Buffer.from(await sat.arrayBuffer()), demBytes = Buffer.from(await dem.arrayBuffer());
console.log(JSON.stringify({status: tiles.status, sat: [sat.status, sat.headers.get('content-type'), satBytes.length],
  dem: [dem.status, demBytes.subarray(1, 4).toString()], fallbacks: tiles.fallbacks}));
await tiles.close();
"""
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder) / "a" / "b"
            root.mkdir(parents=True)
            module = json.dumps((ROOT / "assets/remotion/paper_card/map-tiles.mjs").as_uri())
            path = Path(folder) / "probe.mjs"
            path.write_text(script % (module, json.dumps(str(root))))
            result = json.loads(subprocess.run(["node", str(path)], capture_output=True, text=True, timeout=60,
                                               check=True).stdout.strip().splitlines()[-1])
        self.assertEqual(result["status"], {"satellite": False, "terrain": False})
        self.assertEqual(result["sat"][:2], [200, "image/png"])
        self.assertEqual(result["dem"], [200, "PNG"])
        self.assertEqual(result["fallbacks"], {"satellite": 1, "terrain": 1})
        jsx = (SRC / "GeographicMap.jsx").read_text()
        for layer in ("'land'", "'hillshade'", "'grid'", "status?.satellite!==false"):
            self.assertIn(layer, jsx)
        self.assertIn("props.tileStatus=mapTiles.status", (ROOT / "assets/remotion/paper_card/render.mjs").read_text())


class FullscreenModuleTests(unittest.TestCase):
    def test_registered_in_catalogue_passport_and_prompts(self):
        for name in ("photo_dissection", "split_compare"):
            self.assertIn(name, REMOTION_TEMPLATES)
            self.assertTrue(MODULES[name]["fullscreen"])
            self.assertIn(name, MOTION_INSTRUCTIONS)
            self.assertIn(name, CONTRACTS)
        self.assertIn("photo_dissection", HOOK_STYLES["dossier_zoom"]["modules"])
        self.assertIn("split_compare", HOOK_STYLES["contrast_cut"]["modules"])
        pools = [set(next_passport(None, seed)["allowed_modules"]) for seed in range(60)]
        self.assertTrue(any("photo_dissection" in p for p in pools) and any("split_compare" in p for p in pools))
        index = (SRC / "index.jsx").read_text()
        self.assertIn('id="DissectionScene"', index)
        self.assertIn('id="SplitCompare"', index)
        render = (ROOT / "assets/remotion/paper_card/render.mjs").read_text()
        self.assertIn("'DissectionScene', 'SplitCompare'", render)
        self.assertNotIn("panels", (SRC / "SplitCompare.jsx").read_text())

    def test_photo_dissection_contract(self):
        ok = scene(0, 0, 5, "real_photo", template="photo_dissection", params={"tag": "Monolito de Coatlinchan"})
        validate_scene(ok)
        # VarAgent scenes carry the photo preset's zoom_start/zoom_end: they must not collide with the module's timing.
        validate_scene({**ok, "params": {"fit": "cover", "zoom_start": 0, "zoom_end": 0, **ok["params"]}})
        p = dissection_params("photo_dissection", ok["params"], 150)
        self.assertTrue(p["push_start"] < p["mark_start"] <= p["tag_start"] < 140)
        for bad in ({"tag": "una frase demasiado larga para un tag"}, {"tag": "x", "focus_box": [.9, .1, .3, .3]},
                    {"tag": "x", "mark": "glow"}, {}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_scene({**ok, "params": bad})
        with self.assertRaisesRegex(ValueError, "ИИ-стоп-кадр"):
            validate_scene({**ok, "media_kind": "ai_still"})
        with self.assertRaises(ValueError):
            validate_scene({**ok, "type": "video"})
        # The anchor word moves the push-in, the mark and the tag together; the photo is on screen from frame 0.
        spoken = [{"word": w, "start": .4 * i, "end": .4 * i + .3} for i, w in enumerate("a b c d e f g h".split())]
        resolved, note = resolve_scene_timing(ok, spoken, {"motion_profile": "editorial_crisp"}, "emphasis", anchor_word=6)
        self.assertEqual(note["anchor_frame"], 72)
        self.assertEqual(resolved["push_start"], 72 - 4)
        self.assertNotIn("start_frame", resolved)

    def test_split_compare_is_one_group_of_two_neighbours(self):
        first = scene(0, 0, 2.5, "real_photo", template="split_compare",
                      params={"comparison_group": "g", "label": "1964", "layout": "60/40", "mode": "before_after"})
        second = scene(1, 2.5, 5, "ai_still", template="split_compare", params={"comparison_group": "g", "label": "hoy"})
        self.assertEqual(comparison_groups([first, second]), [[0, 1]])
        p = split_group_params(first, second)
        self.assertEqual((p["split_frame"], p["layout"]), (75, "60/40"))
        with self.assertRaisesRegex(ValueError, "архивное"):
            comparison_groups([{**first, "params": {**first["params"], "archival": True}}, second])
        with self.assertRaises(ValueError):
            validate_scene({**second, "params": {"comparison_group": "g", "label": "cinco palabras son demasiadas aquí"}})
        with self.assertRaises(ValueError):
            comparison_groups([first, scene(1, 2.5, 5, template="chapter_heading"), {**second, "start": 5, "end": 7}])
        report = check_plan([first, second, scene(2, 5, 8)], [], {"seed": 1})
        self.assertEqual(report["planes"][:2], ["switch", "switch"])
        self.assertEqual(report["motion_graphics_percent"], 62.5)

    def render_calls(self, s, comparison=None, files=("a.jpg",)):
        calls = []
        with mock.patch.object(ffmpeg_builder, "render_remotion", lambda *a: calls.append(a)), \
                mock.patch.object(ffmpeg_builder, "_render_preset") as post, tempfile.TemporaryDirectory() as folder:
            ffmpeg_builder._render_remotion_template(files[0], str(Path(folder) / "x.mp4"), 5, s, 960, 540, [], None,
                                                     "bg.png", None, None, comparison)
        return calls[0], post.call_args.args[3]

    def test_builder_renders_both_compositions_with_clean_credits(self):
        s = scene(0, 0, 5, "real_photo", template="photo_dissection", params={"tag": "detalle clave"},
                  _photo_captions={"a.jpg": {"photo_credit": "INAH"}}, credits={"a.jpg": "INAH"})
        (name, _, frames, *_rest), card = self.render_calls(s)
        props, media = _rest[2], _rest[3]
        self.assertEqual((name, frames), ("DissectionScene", 150))
        self.assertEqual(props["motionParams"]["credit"], "INAH")
        self.assertEqual(card["credits"], {})  # drawn inside, not twice
        noisy = {**s, "_photo_captions": {}, "credits": {"a.jpg": "Tours - Book Now | Expedia"}}
        (_, _, _, *_rest), _ = self.render_calls(noisy)
        self.assertEqual(_rest[2]["motionParams"]["credit"], "")
        first = scene(0, 0, 2.5, "real_photo", template="split_compare", params={"comparison_group": "g", "label": "antes"})
        second = scene(1, 2.5, 5, "ai_still", template="split_compare", params={"comparison_group": "g", "label": "después"})
        comparison = {"files": ["l.jpg", "r.webp"], "frameOffset": 75, "groupFrames": 150, "labels": ["antes", "después"],
                      "credits": ["", ""], "motionParams": split_group_params(first, second), "kinds": ["real_photo", "ai_still"]}
        (name, _, _, _, _, props, media), _ = self.render_calls(second, comparison, ("r.webp",))
        self.assertEqual(name, "SplitCompare")
        self.assertEqual((media["left"], media["right"]), ("l.jpg", "r.webp"))
        self.assertEqual((props["frameOffset"], props["kinds"]), (75, ["real_photo", "ai_still"]))

    def test_codex_plan_with_both_modules_applies(self):
        chunks = [scene(0, 0, 4, "real_photo", files=["p0.jpg"]), scene(1, 4, 6.5, "real_photo", files=["p1.jpg"]),
                  scene(2, 6.5, 9, "ai_still", files=["p2.webp"]), scene(3, 9, 24)]
        spoken = [{"word": f"w{i}", "start": i * .5, "end": i * .5 + .4} for i in range(26)]
        session = {"scene_dir": tempfile.mkdtemp(), "audio_duration": 24, "chunks": copy.deepcopy(chunks), "assets": {},
                   # A window after the 25-second cold open (Stage 4), so the modules are not on protected scenes.
                   "varagent": {"base_chunks": chunks, "words": spoken, "theme": "", "chapters": [], "window": {"start": 100}},
                   "language": "es", "cancel": threading.Event(), "episode": normalize_episode({"seed": 2})}
        row = lambda i, t, p, e: {"chunk_id": i, "template": t, "params_json": json.dumps(p), "media_mode": "frame",
                                  "frame_offset": 0, "energy": e, "anchor_word": -1, "reason": ""}
        plan = {"scene_updates": [row(0, "photo_dissection", {"tag": "el monolito", "focus_box": [.3, .3, .3, .3]}, "emphasis"),
                                  row(1, "split_compare", {"comparison_group": "g", "label": "1964", "layout": "50/50"}, "context"),
                                  row(2, "split_compare", {"comparison_group": "g", "label": "hoy"}, "context")],
                "text_cues": [], "transitions": []}
        applied, _, _ = apply_motion_plan(session, plan, dry_run=True)  # strict mode: it would raise on a violation
        self.assertEqual([c.get("template") for c in applied][:3], ["photo_dissection", "split_compare", "split_compare"])
        self.assertEqual(applied[0]["media_kind"], "real_photo")
        bad = copy.deepcopy(plan)
        bad["scene_updates"][1]["params_json"] = json.dumps({"comparison_group": "g", "label": "1964", "archival": True})
        with self.assertRaisesRegex(ValueError, "архивн"):
            apply_motion_plan({**session, "chunks": copy.deepcopy(chunks)}, bad, dry_run=True)


class SingleUpscaleTests(unittest.TestCase):
    def test_import_keeps_each_clips_own_size(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            sources = []
            for name, size in (("big.mp4", "1920x1080"), ("small.mp4", "1280x720")):
                path = folder / name
                subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"testsrc=size={size}:rate=24:duration=1",
                                "-pix_fmt", "yuv420p", str(path)], check=True)
                sources.append(str(path))
            audio = folder / "voice.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "2",
                            str(audio)], check=True)
            info = {"root": str(folder), "source_files": sources, "audio": str(audio), "duration": 2.0, "full_duration": 2.0,
                    "language": "es", "words": [], "theme": "", "chapters": [], "window": None,
                    "chunks": [{"id": 0, "start": 0, "end": 1, "duration": 1, "type": "video", "params": {}},
                               {"id": 1, "start": 1, "end": 2, "duration": 1, "type": "video", "params": {}}]}
            scene_dir = folder / "scene"
            scene_dir.mkdir()
            import_media(info, scene_dir, lambda _: None)
            sizes = [subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                     "stream=width,height,r_frame_rate", "-of", "csv=p=0",
                                     str(scene_dir / "downloads" / f"varagent_{i:04d}.mp4")],
                                    capture_output=True, text=True, check=True).stdout.strip() for i in (0, 1)]
        # Before: both were fitted to the first clip's size, a 1280×720 first clip shrank the 1080p one.
        self.assertEqual(sizes, ["1920,1080,30/1", "1280,720,30/1"])
        self.assertNotIn("pad=", NATIVE_SIZE)
        source = (ROOT / "varagent_import.py").read_text()
        self.assertNotIn("force_original_aspect_ratio=decrease,pad=", source)

    def test_the_builder_scales_a_720p_clip_once(self):
        with tempfile.TemporaryDirectory() as folder:
            clip = Path(folder) / "c.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30:duration=1",
                            "-pix_fmt", "yuv420p", str(clip)], check=True)
            s = {"type": "video", "preset": "PHOTO_STATIC", "params": {"fit": "cover", "zoom_start": 0, "zoom_end": 0}}
            _, graph, _ = graph_for_scene([str(clip)], s, 1, 1920, 1080, 30)
        self.assertEqual(len(re.findall(r"\bscale=", graph)), 1, graph)
        self.assertIn("scale=1920:1080", graph)


class CatalogueTests(unittest.TestCase):
    def test_catalogue_covers_the_pool_and_sheets_are_labelled(self):
        from template_catalog import catalogue, contact_sheets
        with tempfile.TemporaryDirectory() as folder:
            media = Path(folder)
            (media / "generated").mkdir()
            (media / "vid_img").mkdir()
            from PIL import Image
            for i in range(7):
                Image.new("RGB", (64, 36), (i * 30, 80, 120)).save(media / "generated" / f"{i:03d}.jpg")
            Image.new("RGB", (64, 36)).save(media / "generated" / "100.webp")
            for i in range(30):
                (media / "vid_img" / f"{i:03d}.mp4").write_bytes(b"")
            entries = catalogue(media)
            names = [name for name, *_ in entries]
            self.assertGreaterEqual(len(entries), 15)
            self.assertTrue({"photo_dissection_neutral", "split_compare", "map_neutral", "map_horror"} <= set(names))
            maps = [spec for _, _, kind, spec in entries if kind == "map"]
            self.assertEqual({s["theme"] for s in maps}, set(THEMES))
            self.assertEqual({s["geo"]["camera_preset"] for s in maps}, set(CAMERA_PRESETS))
            frames = []
            for i in range(14):
                path = media / f"f{i}.png"
                Image.new("RGB", (96, 54), (200, 10 * i, 0)).save(path)
                frames.append((f"template {i}", path))
            sheets = contact_sheets(frames, media, per_sheet=12, columns=3, thumb=(96, 54))
            self.assertEqual(len(sheets), 2)
            self.assertTrue(all(Path(s).is_file() for s in sheets))


if __name__ == "__main__":
    unittest.main()
