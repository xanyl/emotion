"""
eMotion Manim Studio Runner
Renders Manim scenes in 16:9 or 9:16 and optionally muxes mix.wav + .srt via FFmpeg.
Usage:
  uv run --python 3.12 --with manim python packages/manim-studio/render_manim.py \
    --scene EmotionShowcaseScene --ratio 16:9 --quality l --out /tmp/manim-smoke/out.mp4
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


QUALITY_FLAG_MAP = {
    "l": "-ql",
    "low": "-ql",
    "m": "-qm",
    "medium": "-qm",
    "h": "-qh",
    "high": "-qh",
    "k": "-qk",
    "4k": "-qk",
}

RESOLUTION_MAP = {
    "16:9": {
        "l": "854,480",
        "m": "1280,720",
        "h": "1920,1080",
        "k": "3840,2160",
    },
    "9:16": {
        "l": "480,854",
        "m": "720,1280",
        "h": "1080,1920",
        "k": "2160,3840",
    },
}


def find_rendered_mp4(media_dir: Path, scene_name: str) -> Path:
    candidates = sorted(
        media_dir.rglob(f"{scene_name}.mp4"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if candidates:
        return candidates[0]
    all_mp4s = sorted(
        [p for p in media_dir.rglob("*.mp4") if "partial_movie_files" not in p.parts],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if all_mp4s:
        return all_mp4s[0]
    raise FileNotFoundError(f"Could not locate rendered MP4 for scene {scene_name} inside {media_dir}")


def mux_media(
    video_in: Path,
    video_out: Path,
    audio_path: Path | None = None,
    srt_path: Path | None = None,
    burn_subtitles: bool = False,
) -> None:
    video_out.parent.mkdir(parents=True, exist_ok=True)
    if not audio_path and not srt_path:
        shutil.copy2(video_in, video_out)
        return

    cmd: list[str] = ["ffmpeg", "-y", "-i", str(video_in)]
    if audio_path:
        cmd.extend(["-i", str(audio_path)])
    if srt_path and not burn_subtitles:
        cmd.extend(["-i", str(srt_path)])

    # Map streams explicitly
    cmd.extend(["-map", "0:v:0"])
    if audio_path:
        cmd.extend(["-map", "1:a:0"])
    if srt_path and not burn_subtitles:
        srt_input_idx = 2 if audio_path else 1
        cmd.extend(["-map", f"{srt_input_idx}:0", "-c:s", "mov_text"])

    if burn_subtitles and srt_path:
        escaped_srt = str(srt_path).replace("\\", "/").replace(":", "\\:")
        cmd.extend(["-vf", f"subtitles='{escaped_srt}'", "-c:v", "libx264", "-pix_fmt", "yuv420p"])
    else:
        cmd.extend(["-c:v", "copy"])

    if audio_path:
        cmd.extend(["-c:a", "aac", "-b:a", "192k", "-shortest"])

    cmd.append(str(video_out))
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg mux failed ({proc.returncode}): {proc.stderr}")


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Render eMotion Manim scenes cleanly to MP4.")
    parser.add_argument("--scene", default="EmotionShowcaseScene", help="Scene class name in scenes.py")
    parser.add_argument("--scenes-file", default=str(Path(__file__).with_name("scenes.py")), help="Path to Manim Python file")
    parser.add_argument("--ratio", default="16:9", choices=["16:9", "9:16"], help="Aspect ratio")
    parser.add_argument("--quality", "-q", default="l", choices=["l", "m", "h", "k", "low", "medium", "high", "4k"])
    parser.add_argument("--fps", type=int, default=30, help="Output frame rate")
    parser.add_argument("--out", required=True, help="Output MP4 file path (or directory)")
    parser.add_argument("--audio", default="", help="Optional WAV/MP3 audio track to mux (e.g. mix.wav)")
    parser.add_argument("--srt", default="", help="Optional SRT subtitle file to mux")
    parser.add_argument("--burn-subtitles", action="store_true", help="Hard-burn SRT subtitles onto video")
    parser.add_argument("--props", default="", help="Optional JSON string or path to props.json")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv if argv is not None else sys.argv[1:])

    q_key = args.quality[0].lower()
    if args.quality.lower() == "4k":
        q_key = "k"
    q_flag = QUALITY_FLAG_MAP[args.quality.lower()]
    resolution = RESOLUTION_MAP[args.ratio][q_key]

    out_target = Path(args.out).resolve()
    if out_target.suffix.lower() != ".mp4":
        out_target.mkdir(parents=True, exist_ok=True)
        out_mp4 = out_target / f"{args.scene}_{args.ratio.replace(':', 'x')}.mp4"
    else:
        out_target.parent.mkdir(parents=True, exist_ok=True)
        out_mp4 = out_target

    props_payload: dict[str, object] = {}
    if args.props:
        raw_props = args.props.strip()
        loaded_from_file = False
        if not raw_props.startswith(("{", "[")) and len(raw_props) < 1024:
            try:
                p = Path(raw_props)
                if p.exists() and p.is_file():
                    props_payload = json.loads(p.read_text(encoding="utf-8"))
                    loaded_from_file = True
            except OSError:
                pass
        if not loaded_from_file:
            props_payload = json.loads(raw_props)
    props_payload.setdefault("ratio", args.ratio)

    env = os.environ.copy()
    env["EMOTION_RATIO"] = args.ratio

    with tempfile.TemporaryDirectory(prefix="emotion-manim-") as tmp_dir:
        props_file = Path(tmp_dir) / "manim-props.json"
        props_file.write_text(json.dumps(props_payload), encoding="utf-8")
        env["EMOTION_MANIM_PROPS"] = str(props_file)
        media_dir = Path(tmp_dir) / "media"
        cmd = [
            sys.executable,
            "-m",
            "manim",
            q_flag,
            "--fps",
            str(args.fps),
            "--resolution",
            resolution,
            "--media_dir",
            str(media_dir),
            "--disable_caching",
            str(Path(args.scenes_file).resolve()),
            args.scene,
        ]
        proc = subprocess.run(cmd, env=env, capture_output=True, text=True)
        if proc.returncode != 0:
            sys.stderr.write(proc.stdout + "\n" + proc.stderr + "\n")
            return proc.returncode

        rendered_mp4 = find_rendered_mp4(media_dir, args.scene)
        audio_path = Path(args.audio).resolve() if args.audio else None
        srt_path = Path(args.srt).resolve() if args.srt else None
        if audio_path and not audio_path.exists():
            raise FileNotFoundError(f"Audio file not found: {audio_path}")
        if srt_path and not srt_path.exists():
            raise FileNotFoundError(f"SRT file not found: {srt_path}")

        mux_media(
            video_in=rendered_mp4,
            video_out=out_mp4,
            audio_path=audio_path,
            srt_path=srt_path,
            burn_subtitles=args.burn_subtitles,
        )

    print(
        json.dumps(
            {
                "ok": True,
                "engine": "manim",
                "scene": args.scene,
                "ratio": args.ratio,
                "resolution": resolution,
                "fps": args.fps,
                "output": str(out_mp4),
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
