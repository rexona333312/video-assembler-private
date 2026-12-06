"""Render a short window of a VarAgent project without the web UI, through the same import and build path.

Examples:
  .venv/bin/python render_varagent_window.py /path/to/project --start 137 --duration 20 --theme horror
  .venv/bin/python render_varagent_window.py /path/to/project --scenes 25-28 --plan motion_plan.json --preview
The project folder is only read. Results go to output/<name>/ (or --out).
"""
import argparse
import json
from pathlib import Path
import sys
import threading
import time

import app as web
from episode_style import THEMES, normalize_episode, seed_from_text
from ffmpeg_builder import build_video
from varagent_import import apply_motion_plan, import_media, inspect_project


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder")
    where = parser.add_mutually_exclusive_group(required=True)
    where.add_argument("--start", type=float, help="начало окна, секунды озвучки")
    where.add_argument("--scenes", help="диапазон сцен VarAgent, например 25-28 (с 1, включительно)")
    parser.add_argument("--duration", type=float, help="длительность окна, секунды (с --start)")
    parser.add_argument("--theme", choices=sorted(THEMES), default=None)
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--plan", help="план моушна VarAgent (scene_updates/text_cues/transitions)")
    parser.add_argument("--out", help="папка результата; по умолчанию output/<имя>")
    parser.add_argument("--name", default=None)
    parser.add_argument("--preview", action="store_true", help="960×540 вместо 1920×1080")
    args = parser.parse_args(argv)
    if args.start is not None:
        if args.duration is None:
            parser.error("--start требует --duration")
        window = {"start_sec": args.start, "duration_sec": args.duration}
    else:
        first, _, last = args.scenes.partition("-")
        window = {"scene_from": int(first), "scene_to": int(last or first)}

    info = inspect_project(args.folder, 0, window)
    episode = normalize_episode({"theme": args.theme, "seed": args.seed}, {"seed": seed_from_text(info["root"])})
    name = args.name or "window_{:07.2f}_{:06.2f}_{}".format(info["window"]["start"], info["duration"], episode["theme"])
    scene_dir = Path(args.out) if args.out else Path(web.OUTPUT_DIR) / name
    (scene_dir / "downloads").mkdir(parents=True, exist_ok=True)
    progress = lambda message: print(message, flush=True)
    session = {"scene_name": name, "scene_dir": str(scene_dir), "chunks": [], "assets": {}, "busy": False,
               "cancel": threading.Event(), "video_mode": "faceless", "avatar_workflow": "library",
               "transitions": [], "text_cues": [], "audio_tracks": [], "episode": episode}
    started = time.monotonic()
    session.update(import_media(info, str(scene_dir), progress, session["cancel"]))
    if args.plan:
        apply_motion_plan(session, json.loads(Path(args.plan).read_text(encoding="utf-8")), session["cancel"])
    chunks = web._prepare_build_chunks(session)
    output, _ = build_video(chunks, str(scene_dir), name, progress_callback=progress,
                            audio_path=session["audio_path"], audio_duration=session["audio_duration"],
                            transitions=session.get("transitions", []), audio_tracks=session.get("audio_tracks", []),
                            text_cues=session.get("text_cues", []), preview=args.preview, photo_cards=True,
                            episode=normalize_episode(session.get("episode")))
    summary = {"output": output, "window": info["window"], "episode": session.get("episode"),
               "seconds": round(time.monotonic() - started, 1),
               "scenes": [{"id": c["id"], "varagent_clip": c.get("varagent_clip"), "media_kind": c.get("media_kind"),
                           "media_meta": c.get("media_meta"), "start": round(c["start"], 3), "end": round(c["end"], 3)}
                          for c in session["chunks"]]}
    (scene_dir / "window_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
