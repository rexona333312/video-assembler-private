"""Visual catalogue of the template pool: one key frame per module, laid out on labelled contact sheets.

Every frame goes through the builder's own Remotion path (`_render_remotion_template`, `render_text_scene`) with real
parameters, themes and motion profiles; only the last step is swapped for a single-frame render, so a sheet shows
what an episode would get. Use it to weed out weak templates and ban their modules in the channel passport.

    python template_catalog.py --preview --media /path/to/varagent_project --out output/template_catalog

`--media` needs a VarAgent project: generated/*.jpg (real photos), generated/*.webp (AI stills), vid_img/*.mp4.
"""
import argparse
import contextlib
import json
import os
from pathlib import Path
import shutil
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
FPS = 30


class _Captured(Exception):
    """Raised after the key frame is written: stops the clip render the builder would continue with."""


def _patched_render(still_frame, output_png):
    from remotion_renderer import render_remotion_still

    def render(composition, output, frames, width, height, props, media):
        render_remotion_still(composition, output_png, min(frames - 1, still_frame(frames)), frames, width, height,
                              props, media)
        raise _Captured()
    return render


def catalogue(media_root):
    """(name, label, kind, spec) for every entry; spec feeds `_render_entry`."""
    m = Path(media_root)
    real = sorted(str(p) for p in (m / "generated").glob("*.jp*g"))
    ai_still = sorted(str(p) for p in (m / "generated").glob("*.webp"))
    clips = sorted(str(p) for p in (m / "vid_img").glob("*.mp4"))
    if len(real) < 4 or not ai_still or not clips:
        raise ValueError("Каталогу нужны generated/*.jpg (≥4 реальных фото), generated/*.webp и vid_img/*.mp4")
    photo = lambda i: real[i % len(real)]
    route = {"mode": "terrain", "title": "Coatlinchan → Ciudad de México", "date": "1964",
             "markers": [{"position": [-98.873, 19.448], "label": "Coatlinchan", "start_frame": 10}],
             "routes": [{"points": [[-98.873, 19.448], [-99.04, 19.43], [-99.186, 19.426]], "label": "Museo Nacional",
                         "start_frame": 20, "draw_frames": 40}]}
    point = {"mode": "terrain", "title": "Valle de México", "highlights": [{"country": "MEX", "start_frame": 10}],
             "markers": [{"position": [-98.873, 19.448], "label": "Coatlinchan", "start_frame": 20}]}
    E = lambda **kw: kw
    return [
        ("archive_card", "paper_card · archive_card", "scene", E(template="paper_card_bottom_left", file=photo(4), archive=True,
                                                              params={"tape": "none", "entrance": "spring-in"}, theme="neutral", at=.8)),
        ("dark_mat", "photo_still · dark_mat", "scene", E(template="photo_still", file=photo(2), treatment="dark_mat", theme="horror")),
        ("editorial_frame", "photo_still · editorial_frame", "scene", E(template="photo_still", file=photo(1),
                                                                        treatment="editorial_frame", theme="celebrity")),
        ("photo_dissection_neutral", "photo_dissection · neutral", "scene", E(template="photo_dissection", file=photo(3), theme="neutral",
            params={"focus_box": [.35, .3, .3, .4], "tag": "Monolito de Coatlinchan", "mark": "frame"}, at=.85)),
        ("photo_dissection_paleo", "photo_dissection · paleo", "scene", E(template="photo_dissection", file=photo(5), theme="paleo",
            params={"focus_box": [.25, .2, .5, .35], "tag": "Piedra de los Tecomates", "mark": "circle"}, at=.85)),
        ("split_compare", "split_compare · 50/50 · horror", "split", E(files=[photo(6), ai_still[0]], kinds=["real_photo", "ai_still"],
            labels=["Alfredo Chavero", "reconstrucción"], params={"layout": "50/50", "mode": "pair"}, theme="horror")),
        ("split_compare_ba", "split_compare · 60/40 · before_after", "split", E(files=[photo(0), photo(3)], kinds=["real_photo"] * 2,
            labels=["1964", "hoy"], params={"layout": "60/40", "mode": "before_after", "archival": True}, theme="paleo",
            profile="hard_cut_punch")),
        ("paired_evidence", "paired_evidence", "pair", E(files=[photo(1), photo(2)], labels=["museo", "pueblo"], theme="neutral")),
        ("photo_carousel", "photo_carousel_editorial", "carousel", E(files=[photo(0), photo(1), photo(2)], theme="celebrity")),
        ("stat_callout", "stat_callout · overlay", "scene", E(template="stat_callout", file=clips[3], kind="video",
            params={"value": "168", "label": "toneladas", "layout": "overlay", "start_frame": 10, "arrival_frames": 18}, theme="neutral")),
        ("data_comparison", "data_comparison", "scene", E(template="data_comparison", file=None, theme="paleo",
            params={"title": "PESO", "unit": "t", "items": [
                {"label": "Monolito", "value": 168, "display": "168 t", "start_frame": 10},
                {"label": "Camión", "value": 40, "display": "40 t", "start_frame": 40}], "arrival_frames": 18})),
        ("document_focus", "document_focus", "scene", E(template="document_focus", file=photo(0), theme="neutral",
            params={"focus_rect": [.2, .3, .6, .2], "mark": "highlight", "start_frame": 0, "arrival_frames": 18,
                    "zoom_start_frame": 25, "highlight_start_frame": 60}, at=.9)),
        ("portrait_profile", "portrait_profile", "scene", E(template="portrait_profile", file=photo(6), theme="horror",
            params={"name": "Alfredo Chavero", "description": "historiador", "start_frame": 0, "arrival_frames": 18})),
        ("history_timeline", "history_timeline", "scene", E(template="history_timeline", file=photo(3), theme="neutral",
            params={"year": 1964, "from_year": 1958, "label": "el traslado"}, at=.9)),
        ("chapter_heading", "chapter_heading", "scene", E(template="chapter_heading", file=clips[5], kind="video",
            params={"text": "el traslado"}, theme="celebrity")),
        ("date_countback", "date_countback", "scene", E(template="date_countback", file=clips[8], kind="video",
            params={"year": 1964, "from_year": 1958}, theme="horror", at=.9)),
        ("editorial_statement", "editorial_statement", "scene", E(template="editorial_statement", file=clips[12], kind="video",
            params={"text": "nadie lo esperaba", "highlight": "nadie"}, theme="neutral", at=.9)),
        ("marker_highlight", "text · marker_highlight", "text", E(template="marker_highlight", file=clips[15], text="el monolito",
                                                                  theme="neutral")),
        ("question_panel", "text · question_panel_top", "text", E(template="question_panel_top", file=clips[20], text="¿quién es?",
                                                                  theme="celebrity")),
        ("impact_typewriter", "text · impact_typewriter", "text", E(template="impact_typewriter", file=clips[25], text="168 toneladas",
                                                                    theme="horror")),
        ("map_neutral", "map · neutral · tactical_topdown", "map", E(geo={**route, "camera_preset": "tactical_topdown"}, theme="neutral")),
        ("map_horror", "map · horror · regional_zoom", "map", E(geo={**point, "camera_preset": "regional_zoom"}, theme="horror", at=.35)),
        ("map_paleo", "map · paleo · low_terrain_flyover", "map", E(geo={**route, "camera_preset": "low_terrain_flyover"}, theme="paleo")),
        ("map_celebrity", "map · celebrity · slow_orbit", "map", E(geo={**point, "camera_preset": "slow_orbit"}, theme="celebrity")),
    ]


def typography(media_root):
    """The type check of the channel fonts: display / ui / mono with every Spanish sign (á é í ó ú ñ ü ¿ ¡)."""
    m = Path(media_root)
    real = sorted(str(p) for p in (m / "generated").glob("*.jp*g"))
    clips = sorted(str(p) for p in (m / "vid_img").glob("*.mp4"))
    photo = lambda i: real[i % len(real)]
    E = lambda **kw: kw
    route = {"mode": "terrain", "title": "Coatlinchan → Ciudad de México", "date": "1964",
             "markers": [{"position": [-98.873, 19.448], "label": "Coatlinchan", "start_frame": 10},
                         {"position": [-98.99, 19.51], "label": "Texcoco", "start_frame": 14}],
             "routes": [{"points": [[-98.873, 19.448], [-99.04, 19.43], [-99.186, 19.426]],
                         "label": "Museo Nacional de Antropología", "start_frame": 20, "draw_frames": 40}],
             "camera_preset": "tactical_topdown"}
    return [
        ("type_chapter_heading", "display · chapter_heading «Tláloc — 1964»", "scene",
         E(template="chapter_heading", file=clips[5], kind="video", params={"text": "Tláloc — 1964"}, theme="neutral")),
        ("type_photo_dissection", "ui · photo_dissection «Tláloc — 1964» + mono credit", "scene",
         E(template="photo_dissection", file=photo(3), theme="neutral",
           params={"focus_box": [.35, .3, .3, .4], "tag": "Tláloc — 1964", "mark": "frame"},
           credit="Museo Nacional de Antropología", at=.85)),
        ("type_split_compare", "ui · split_compare «¿Quién es?»", "split",
         E(files=[photo(6), photo(1)], kinds=["real_photo"] * 2, labels=["¿Quién es?", "Chalchiuhtlicue"],
           params={"layout": "50/50", "mode": "pair"}, theme="horror")),
        ("type_map", "ui + mono · map labels, 1964", "map", E(geo=route, theme="paleo")),
        ("type_question_panel", "display · question_panel_bottom «¿Quién es?»", "text",
         E(template="question_panel_bottom", file=clips[20], text="¿Quién es?", theme="celebrity")),
        ("type_lower_third", "display + ui · lower_third «¡nadie lo esperaba!»", "scene",
         E(template="lower_third_contrast", file=clips[12], kind="video", theme="neutral", at=.92,
           params={"heading": "¡nadie lo esperaba!", "segments": [
               {"text": "Tláloc — 1964", "start_frame": 20, "reveal_frames": 10},
               {"text": "el único pequeño pueblo", "start_frame": 34, "reveal_frames": 10, "highlight": True},
               {"text": "su antigüedad", "start_frame": 48, "reveal_frames": 10}]})),
    ]


def _render_entry(name, kind, spec, out, width, height, scratch):
    import ffmpeg_builder as builder
    import text_overlays
    from episode_style import THEMES, active_episode, active_scene, theme_asset
    from reference_templates import motion_params
    from geographic_maps import graphic_placeholder

    png = Path(out) / f"{name}.png"
    duration = spec.get("duration", 5.0)
    frames = round(duration * FPS)
    at = spec.get("at", .75)
    episode = {"theme": spec["theme"], "seed": 11, "motion_profile": spec.get("profile", "editorial_crisp")}
    background = builder.ASSETS_ROOT / theme_asset(episode, "backdrop")
    still = lambda total: round(total * at)
    with active_episode(episode), active_scene(spec.get("energy", "emphasis")), \
            contextlib.ExitStack() as stack:
        import unittest.mock as mock
        stack.enter_context(mock.patch.object(builder, "render_remotion", _patched_render(still, png)))
        stack.enter_context(mock.patch.object(text_overlays, "render_remotion", _patched_render(still, png)))
        try:
            if kind == "text":
                cues = text_overlays.normalize_text_cues(
                    [{"id": "T001", "kind": "accent", "template": spec["template"], "text": spec["text"], "start": .3,
                      "end": duration - .3, "chunk_index": 0, "word_start": 0, "word_end": len(spec["text"].split())}],
                    duration, [{"start": 0, "end": duration, "type": "video"}],
                    [{"word": w, "start": .4 + i * .35, "end": .65 + i * .35} for i, w in enumerate(spec["text"].split())])
                text_overlays.render_text_scene(spec["file"], str(Path(scratch) / "t.mp4"), 0, duration, cues, width, height)
            elif kind == "map":
                scene = {"type": "photo", "template": "map_geographic", "start": 0, "end": duration, "params": {"geo": spec["geo"]}}
                builder._render_remotion_template(graphic_placeholder(scene, scratch), str(Path(scratch) / "m.mp4"), duration,
                                                  scene, width, height, [], None, background)
            elif kind in ("split", "pair", "carousel"):
                half = duration / len(spec["files"])
                template = {"split": "split_compare", "pair": "paired_evidence", "carousel": "photo_carousel_editorial"}[kind]
                chunks = [{"type": "photo", "template": template, "start": i * half, "end": (i + 1) * half,
                           "media_kind": (spec.get("kinds") or ["real_photo"] * 3)[i],
                           "params": {**(spec.get("params", {}) if i == 0 else {}), "label": (spec.get("labels") or [""] * 3)[i],
                                      ("carousel_group" if kind == "carousel" else "comparison_group"): "catalogue"}}
                          for i in range(len(spec["files"]))]
                last = len(chunks) - 1
                anchor, offset = 0, round(chunks[last]["start"] * FPS)
                comparison = carousel = None
                if kind == "carousel":
                    carousel = {"files": spec["files"], "starts": [round(c["start"] * FPS) for c in chunks], "frameOffset": offset,
                                "captions": [""] * len(chunks), "style": "editorial", "archival": False}
                else:
                    from fullscreen_documentary import split_group_params
                    comparison = {"files": spec["files"], "frameOffset": offset, "groupFrames": frames, "labels": spec["labels"],
                                  "credits": ["", ""], "motionParams": chunks[0]["params"]}
                    if kind == "split":
                        comparison.update(motionParams=split_group_params(chunks[0], chunks[1]), kinds=spec["kinds"])
                    else:
                        comparison["motionParams"] = {**chunks[0]["params"], **motion_params("paired_evidence", chunks[0]["params"], frames)}
                local = frames - offset
                still_local = lambda total: round(total * .7)
                builder.render_remotion = _patched_render(still_local, png)
                builder._render_remotion_template(spec["files"][last], str(Path(scratch) / "g.mp4"), local / FPS, chunks[last],
                                                  width, height, [], None, background, None, carousel, comparison)
            else:
                file = spec["file"]
                scene = {"type": spec.get("kind", "photo"), "template": spec["template"], "start": 0, "end": duration,
                         "media_kind": "real_photo" if spec.get("kind", "photo") == "photo" else "ai_video",
                         "params": dict(spec.get("params", {}))}
                if file is None:
                    file = graphic_placeholder(scene, scratch)
                if spec.get("credit"):
                    scene["credits"] = {Path(file).name: spec["credit"]}
                archive = None
                if spec.get("archive"):
                    archive = {"background": str(builder.asset_path(theme_asset(episode, "archive_paper"), {"paper"})),
                               "fade": 0, "exit": 0}
                    background = archive["background"]
                if spec.get("treatment"):
                    scene["params"]["still_treatment"] = spec["treatment"]
                builder._render_remotion_template(file, str(Path(scratch) / "s.mp4"), duration, scene, width, height, [], None,
                                                  background, archive=archive)
        except _Captured:
            pass
    if not png.is_file():
        raise RuntimeError(f"{name}: кадр не получен")
    return png


def contact_sheets(entries, out, per_sheet=12, columns=3, thumb=(640, 360), prefix="template_catalog"):
    """Labelled grids of the key frames; returns the sheet paths."""
    try:
        font = ImageFont.truetype(str(ROOT / "assets/remotion/paper_card/node_modules/@fontsource/ibm-plex-sans/files/"
                                      "ibm-plex-sans-latin-500-normal.woff"), 24)
    except OSError:
        font = ImageFont.load_default()
    sheets = []
    pad, caption = 14, 44
    for number in range(0, len(entries), per_sheet):
        page = entries[number:number + per_sheet]
        rows = (len(page) + columns - 1) // columns
        sheet = Image.new("RGB", (columns * (thumb[0] + pad) + pad, rows * (thumb[1] + caption + pad) + pad), "#111")
        draw = ImageDraw.Draw(sheet)
        for i, (label, path) in enumerate(page):
            x = pad + (i % columns) * (thumb[0] + pad)
            y = pad + (i // columns) * (thumb[1] + caption + pad)
            image = Image.open(path).convert("RGB").resize(thumb, Image.LANCZOS)
            sheet.paste(image, (x, y + caption))
            draw.text((x + 4, y + 8), f"{number + i + 1:02d}  {label}", fill="#f2ead8", font=font)
        path = Path(out) / f"{prefix}_{len(sheets) + 1}.png"
        sheet.save(path)
        sheets.append(path)
    return sheets


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--media", required=True, help="папка VarAgent-проекта (generated/, vid_img/)")
    parser.add_argument("--out", default=str(ROOT / "output/template_catalog"))
    parser.add_argument("--preview", action="store_true", help="кадры 960×540 вместо 1920×1080")
    parser.add_argument("--only", nargs="*", help="только эти записи каталога")
    parser.add_argument("--typography", action="store_true",
                        help="лист проверки шрифтов канала (6 кадров с испанской диакритикой) вместо каталога")
    args = parser.parse_args()
    width, height = (960, 540) if args.preview else (1920, 1080)
    out = Path(args.out)
    (out / "frames").mkdir(parents=True, exist_ok=True)
    rendered, failures = [], {}
    for name, label, kind, spec in (typography if args.typography else catalogue)(args.media):
        frame = out / "frames" / f"{name}.png"
        if args.only and name not in args.only:
            if frame.is_file():  # a partial re-render keeps the other frames on the sheets
                rendered.append((label, frame))
            continue
        print(f"→ {name}", flush=True)
        with tempfile.TemporaryDirectory(dir=out) as scratch:
            try:
                rendered.append((label, _render_entry(name, kind, spec, out / "frames", width, height, scratch)))
            except Exception as exc:  # one broken template must not hide the rest of the catalogue
                failures[name] = str(exc)[-600:]
                print(f"   ошибка: {failures[name]}", flush=True)
    prefix = "typography" if args.typography else "template_catalog"
    for old in out.glob(f"{prefix}_*.png"):
        old.unlink()
    sheets = (contact_sheets(rendered, out, per_sheet=6, columns=2, thumb=(width, height), prefix=prefix)
              if args.typography else contact_sheets(rendered, out))
    (out / "catalog.json").write_text(json.dumps({"frames": [[l, str(p)] for l, p in rendered],
                                                  "sheets": [str(s) for s in sheets], "failures": failures},
                                                 ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n".join(str(s) for s in sheets))
    if failures:
        print(f"Не отрендерены: {', '.join(failures)}")


if __name__ == "__main__":
    main()
