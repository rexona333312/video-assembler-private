"""Render a short window of a VarAgent project without the web UI, through the same import and build path.

Examples:
  .venv/bin/python render_varagent_window.py /path/to/project --start 137 --duration 20 --theme horror
  .venv/bin/python render_varagent_window.py /path/to/project --scenes 25-28 --plan motion_plan.json --preview
  .venv/bin/python render_varagent_window.py /path/to/project --start 0 --duration 60 --passport-only --history h.json
Without --theme/--hook/--profile the passport comes from the channel history (no repeats of the last episodes).
The project folder is only read. Results go to output/<name>/ (or --out).
"""
import argparse
import json
from pathlib import Path
import sys
import threading
import time

import app as web
from episode_style import (HOOK_STYLES, MOTION_PROFILES, THEMES, load_history, next_passport, normalize_episode,
                           record_episode, seed_from_text)
from plan_rules import format_report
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
    parser.add_argument("--hook", choices=sorted(HOOK_STYLES), default=None)
    parser.add_argument("--profile", choices=sorted(MOTION_PROFILES), default=None)
    parser.add_argument("--history", help="файл памяти канала (по умолчанию output/channel_history.json)")
    parser.add_argument("--project-id", help="имя выпуска в памяти канала (по умолчанию папка проекта)")
    parser.add_argument("--check", choices=("strict", "fix", "report"), default="strict", help="проверка плана")
    parser.add_argument("--record", action="store_true", help="записать паспорт собранного выпуска в память канала")
    parser.add_argument("--passport-only", action="store_true", help="только показать паспорт, без рендера")
    args = parser.parse_args(argv)
    if args.start is not None:
        if args.duration is None:
            parser.error("--start требует --duration")
        window = {"start_sec": args.start, "duration_sec": args.duration}
    else:
        first, _, last = args.scenes.partition("-")
        window = {"scene_from": int(first), "scene_to": int(last or first)}

    info = inspect_project(args.folder, 0, window)
    project = args.project_id or info["root"]
    chosen = {"theme": args.theme, "seed": args.seed, "hook_style": args.hook, "motion_profile": args.profile}
    seed = args.seed if args.seed is not None else seed_from_text(project)
    episode = next_passport(load_history(args.history), seed, project=project, overrides=chosen)
    if args.passport_only:
        print(json.dumps(episode, ensure_ascii=False, indent=2))
        if args.record:
            print(json.dumps(record_episode(episode, project, path=args.history), ensure_ascii=False, indent=2))
        return 0
    name = args.name or "window_{:07.2f}_{:06.2f}_{}".format(info["window"]["start"], info["duration"], episode["theme"])
    scene_dir = Path(args.out) if args.out else Path(web.OUTPUT_DIR) / name
    (scene_dir / "downloads").mkdir(parents=True, exist_ok=True)
    progress = lambda message: print(message, flush=True)
    session = {"scene_name": name, "scene_dir": str(scene_dir), "chunks": [], "assets": {}, "busy": False,
               "cancel": threading.Event(), "video_mode": "faceless", "avatar_workflow": "library",
               "transitions": [], "text_cues": [], "audio_tracks": [], "episode": episode, "plan_check": args.check}
    started = time.monotonic()
    session.update(import_media(info, str(scene_dir), progress, session["cancel"]))
    if args.plan:
        apply_motion_plan(session, json.loads(Path(args.plan).read_text(encoding="utf-8")), session["cancel"])
        print(format_report(session["plan_report"]), flush=True)
        for fix in session["plan_report"]["fixes"]:
            print("  исправлено:", json.dumps(fix, ensure_ascii=False), flush=True)
    chunks = web._prepare_build_chunks(session)
    output, _ = build_video(chunks, str(scene_dir), name, progress_callback=progress,
                            audio_path=session["audio_path"], audio_duration=session["audio_duration"],
                            transitions=session.get("transitions", []), audio_tracks=session.get("audio_tracks", []),
                            text_cues=session.get("text_cues", []), preview=args.preview, photo_cards=True,
                            episode=normalize_episode(session.get("episode")),
                            window_start=(session.get("varagent", {}).get("window") or {}).get("start", 0))
    if args.record:
        record_episode(session["episode"], project, session["chunks"], session.get("text_cues", []), path=args.history, title=name)
    summary = {"output": output, "window": info["window"], "episode": session.get("episode"),
               "plan_report": session.get("plan_report"),
               "seconds": round(time.monotonic() - started, 1),
               "scenes": [{"id": c["id"], "varagent_clip": c.get("varagent_clip"), "media_kind": c.get("media_kind"),
                           "media_meta": c.get("media_meta"), "start": round(c["start"], 3), "end": round(c["end"], 3)}
                          for c in session["chunks"]]}
    (scene_dir / "window_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
