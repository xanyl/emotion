#!/usr/bin/env python3
"""Convert a natural-language video prompt into a validated eMotion manifest.json
using 100% free local Ollama (default: http://localhost:11434/v1, deepseek-r1)
or the OpenAI-compatible DeepSeek API (https://api.deepseek.com/v1).

Zero third-party Python dependencies (Python 3.10+ stdlib only).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

OLLAMA_DEFAULT_BASE_URL = "http://localhost:11434/v1"
DEEPSEEK_API_BASE_URL = "https://api.deepseek.com/v1"

VALID_RATIOS = ("16:9", "9:16")
VALID_FPS = (24, 30, 60)
VALID_ENGINES = ("drawn", "remotion", "motion-canvas", "manim", "rive", "hybrid")
VALID_CHARACTERS = ("nova", "chalk", "bit")
VALID_SPEAKERS = ("nova", "atlas", "narrator", "sage", "spark")
VALID_EMOTIONS = (
    "neutral",
    "happy",
    "excited",
    "warm",
    "curious",
    "sad",
    "angry",
    "dramatic",
    "surprised",
    "skeptical",
    "whisper",
    "thinking",
    "worried",
)
VALID_MOODS = ("auto", "ambient_pad", "curious_pluck", "upbeat_pulse", "calm_chords")
VALID_SFX = (
    "whoosh",
    "pop",
    "tap",
    "chalk",
    "paper",
    "footstep",
    "sparkle",
    "thud",
    "bell",
    "chime",
    "riser",
    "swoosh_hit",
    "type_tick",
    "boom_sub",
    "ui_click",
)
VALID_ARCHETYPES = (
    "hook_kinetic",
    "dialogue_stage",
    "data_chart",
    "vs_split",
    "code_terminal",
    "timeline_flow",
    "callout_stat",
    "broll_kenburns",
    "manim_math",
    "motion_diagram",
    "default",
)
VALID_TRANSITIONS = ("cut", "zoom_punch", "slide_left", "flash")

SYSTEM_PROMPT = """You are eMotion Video Studio's Director AI.
Convert the user's video idea into a SINGLE valid JSON object (`manifest.json`) with NO markdown commentary outside the JSON.
Never reference paid TTS, video, or image APIs.

Required schema:
{
  "title": "Short compelling title",
  "subtitle": "Concise subtitle",
  "ratio": "16:9" | "9:16",
  "fps": 30,
  "engine": "drawn" | "remotion" | "motion-canvas" | "manim" | "rive" | "hybrid",
  "speaker": "nova" | "atlas" | "narrator" | "sage" | "spark",
  "emotion": "excited" | "warm" | "curious" | "neutral" | "dramatic" | ...,
  "targetLufs": -16.0,
  "targetTp": -1.5,
  "music": {
    "mood": "auto" | "ambient_pad" | "curious_pluck" | "upbeat_pulse" | "calm_chords",
    "bpm": 110,
    "gainDb": -14,
    "duckDb": -10
  },
  "scenes": [
    {
      "id": "scene-1",
      "title": "Scene beat title",
      "engine": "drawn" | "remotion" | "motion-canvas" | "manim" | "rive",
      "character": "nova" | "chalk" | "bit",
      "speaker": "nova" | "atlas" | "narrator" | "sage" | "spark",
      "emotion": "curious",
      "text": "Spoken dialogue or narration line for this scene.",
      "pauseAfter": 0.25,
      "sfx": [
        { "name": "whoosh", "time": 0.0, "intensity": 0.85 }
      ]
    }
  ]
}

Allowed characters: nova, chalk, bit
Allowed speakers: nova, atlas, narrator, sage, spark
Allowed emotions: neutral, happy, excited, warm, curious, sad, angry, dramatic, surprised, skeptical, whisper, thinking, worried
Allowed archetypes: hook_kinetic, dialogue_stage, data_chart, vs_split, code_terminal, timeline_flow, callout_stat, broll_kenburns, manim_math, motion_diagram
Allowed transitions: cut, zoom_punch, slide_left, flash
Allowed sfx names: whoosh, pop, tap, chalk, paper, footstep, sparkle, thud, bell, chime, riser, swoosh_hit, type_tick, boom_sub, ui_click
Keep 2-5 concise, vivid scenes unless the prompt specifies otherwise. Output valid JSON only."""


def strip_reasoning_and_fences(raw_text: str) -> str:
    """Strip DeepSeek-R1 <think>...</think> blocks and markdown code fences."""
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw_text, flags=re.IGNORECASE).strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, flags=re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


def validate_manifest(data: Any, default_ratio: str = "16:9", default_engine: str = "hybrid") -> dict[str, Any]:
    """Validate and normalize a manifest dictionary for eMotion CLI compatibility."""
    if not isinstance(data, dict):
        raise ValueError("Manifest root must be a JSON object.")

    ratio = str(data.get("ratio") or default_ratio)
    if ratio not in VALID_RATIOS:
        raise ValueError(f"Invalid ratio '{ratio}'. Expected one of: {VALID_RATIOS}")

    fps = int(data.get("fps") or 30)
    if fps not in VALID_FPS:
        raise ValueError(f"Invalid fps '{fps}'. Expected one of: {VALID_FPS}")

    engine = str(data.get("engine") or default_engine).lower()
    if engine not in VALID_ENGINES:
        raise ValueError(f"Invalid engine '{engine}'. Expected one of: {VALID_ENGINES}")

    default_speaker = str(data.get("speaker") or "nova").lower()
    if default_speaker not in VALID_SPEAKERS:
        default_speaker = "nova"

    default_emotion = str(data.get("emotion") or "curious").lower()
    if default_emotion not in VALID_EMOTIONS:
        default_emotion = "neutral"

    raw_scenes = data.get("scenes")
    if not isinstance(raw_scenes, list) or not raw_scenes:
        raise ValueError("Manifest must contain a non-empty 'scenes' array.")

    normalized_scenes: list[dict[str, Any]] = []
    for idx, scene in enumerate(raw_scenes, start=1):
        if not isinstance(scene, dict):
            raise ValueError(f"Scene #{idx} must be a JSON object.")

        text = str(scene.get("text") or scene.get("narration") or "").strip()
        if not text:
            raise ValueError(f"Scene #{idx} is missing non-empty 'text'.")

        sc_id = re.sub(r"[^a-z0-9-]+", "-", str(scene.get("id") or f"scene-{idx}").lower()).strip("-")
        if not sc_id:
            sc_id = f"scene-{idx}"

        sc_engine = str(scene.get("engine") or (engine if engine != "hybrid" else "remotion")).lower()
        if sc_engine not in VALID_ENGINES:
            raise ValueError(f"Scene '{sc_id}' has invalid engine '{sc_engine}'.")

        character = str(scene.get("character") or "nova").lower()
        if character not in VALID_CHARACTERS:
            character = "nova"

        speaker = str(scene.get("speaker") or default_speaker).lower()
        if speaker not in VALID_SPEAKERS:
            speaker = default_speaker

        emotion = str(scene.get("emotion") or default_emotion).lower()
        if emotion not in VALID_EMOTIONS:
            raise ValueError(f"Scene '{sc_id}' has invalid emotion '{emotion}'.")

        norm_sfx: list[dict[str, Any]] = []
        for sfx in scene.get("sfx") or []:
            if not isinstance(sfx, dict):
                continue
            sfx_name = str(sfx.get("name") or "").lower()
            if sfx_name not in VALID_SFX:
                raise ValueError(f"Scene '{sc_id}' has invalid SFX '{sfx_name}'. Allowed: {VALID_SFX}")
            norm_sfx.append(
                {
                    "name": sfx_name,
                    "time": max(0.0, float(sfx.get("time", 0.0))),
                    "intensity": min(1.2, max(0.1, float(sfx.get("intensity", 0.85)))),
                }
            )

        scene_obj: dict[str, Any] = {
            "id": sc_id,
            "title": str(scene.get("title") or f"Scene {idx}").strip(),
            "engine": sc_engine,
            "character": character,
            "speaker": speaker,
            "emotion": emotion,
            "text": text,
            "pauseAfter": max(0.0, float(scene.get("pauseAfter", scene.get("pause_after", 0.25)))),
            "sfx": norm_sfx,
        }
        if scene.get("archetype") in VALID_ARCHETYPES:
            scene_obj["archetype"] = scene["archetype"]
        if scene.get("transition") in VALID_TRANSITIONS:
            scene_obj["transition"] = scene["transition"]
        for extra_key in (
            "chartData",
            "vsData",
            "codeSnippet",
            "timelineSteps",
            "statValue",
            "statLabel",
            "brollImage",
            "brollQuery",
            "formula",
            "secondaryCharacter",
            "secondarySpeaker",
            "badge",
            "accentColor",
        ):
            if extra_key in scene and scene[extra_key] is not None:
                scene_obj[extra_key] = scene[extra_key]
        normalized_scenes.append(scene_obj)

    music_raw = data.get("music") if isinstance(data.get("music"), dict) else {}
    mood = str(music_raw.get("mood") or "auto").lower()
    if mood not in VALID_MOODS:
        mood = "auto"

    return {
        "title": str(data.get("title") or "eMotion Studio Video").strip(),
        "subtitle": str(data.get("subtitle") or "Generated with eMotion Open-Source Studio").strip(),
        "ratio": ratio,
        "fps": fps,
        "engine": engine,
        "speaker": default_speaker,
        "emotion": default_emotion,
        "targetLufs": float(data.get("targetLufs", -16.0)),
        "targetTp": float(data.get("targetTp", -1.5)),
        "music": {
            "mood": mood,
            "bpm": float(music_raw.get("bpm", 110)),
            "gainDb": float(music_raw.get("gainDb", -14.0)),
            "duckDb": float(music_raw.get("duckDb", -10.0)),
        },
        "scenes": normalized_scenes,
    }


def resolve_endpoint(provider: str, base_url: str | None, model: str | None) -> tuple[str, str, str | None]:
    """Resolve OpenAI-compatible base URL, model name, and optional API key."""
    env_base = os.environ.get("DEEPSEEK_BASE_URL", "").strip()
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip() or None

    if base_url:
        resolved_url = base_url.rstrip("/")
    elif env_base:
        resolved_url = env_base.rstrip("/")
    elif provider == "api":
        resolved_url = DEEPSEEK_API_BASE_URL
    else:
        resolved_url = OLLAMA_DEFAULT_BASE_URL

    if model:
        resolved_model = model
    elif os.environ.get("DEEPSEEK_MODEL", "").strip():
        resolved_model = os.environ["DEEPSEEK_MODEL"].strip()
    elif "api.deepseek.com" in resolved_url:
        resolved_model = "deepseek-chat"
    else:
        resolved_model = "deepseek-r1"

    if "api.deepseek.com" in resolved_url and not api_key:
        raise RuntimeError(
            "DEEPSEEK_API_KEY is required when targeting https://api.deepseek.com/v1 "
            "(or omit --provider api to use 100% free local Ollama at http://localhost:11434/v1)."
        )

    return resolved_url, resolved_model, api_key


def request_manifest(
    prompt: str,
    *,
    base_url: str,
    model: str,
    api_key: str | None,
    ratio: str,
    engine: str,
    temperature: float,
    timeout: int,
) -> dict[str, Any]:
    """Call an OpenAI-compatible chat completions endpoint and parse the manifest."""
    user_message = (
        f"Create an eMotion manifest JSON for this video brief.\n"
        f"Preferred aspect ratio: {ratio}\n"
        f"Preferred primary engine: {engine}\n\n"
        f"Topic / Brief:\n{prompt.strip()}"
    )

    payload = {
        "model": model,
        "temperature": temperature,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_message},
        ],
    }

    url = f"{base_url}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Endpoint HTTP {err.code} from {url}: {detail}") from err
    except urllib.error.URLError as err:
        raise RuntimeError(
            f"Could not reach DeepSeek/Ollama endpoint at {url}: {err.reason}. "
            "Start local Ollama (`ollama serve && ollama pull deepseek-r1`) or pass --base-url."
        ) from err

    choices = body.get("choices") or []
    if not choices:
        raise RuntimeError(f"No choices returned by {url}: {body}")

    raw_content = str(choices[0].get("message", {}).get("content") or "")
    json_text = strip_reasoning_and_fences(raw_content)
    parsed = json.loads(json_text)
    return validate_manifest(parsed, default_ratio=ratio, default_engine=engine)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate and validate an eMotion manifest.json using free local Ollama DeepSeek or DeepSeek API."
    )
    parser.add_argument("--prompt", "-p", default="", help="Topic or script prompt for the video.")
    parser.add_argument("--out", "-o", default="manifest.json", help="Output manifest JSON path.")
    parser.add_argument(
        "--provider",
        choices=("ollama", "api"),
        default="ollama",
        help="Endpoint preset: local free Ollama (default) or DeepSeek API.",
    )
    parser.add_argument(
        "--base-url",
        default=None,
        help="Override OpenAI-compatible base URL (default: http://localhost:11434/v1).",
    )
    parser.add_argument(
        "--model",
        default=None,
        help="Model name (default: deepseek-r1 for Ollama, deepseek-chat for API).",
    )
    parser.add_argument("--ratio", choices=VALID_RATIOS, default="16:9", help="Preferred aspect ratio.")
    parser.add_argument("--engine", choices=VALID_ENGINES, default="hybrid", help="Preferred primary engine.")
    parser.add_argument("--temperature", type=float, default=0.4, help="Sampling temperature.")
    parser.add_argument("--timeout", type=int, default=120, help="HTTP request timeout in seconds.")
    parser.add_argument(
        "--validate",
        default=None,
        help="Validate and normalize an existing manifest JSON file without calling any LLM.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print resolved endpoint/model/payload config without making a network request.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if args.validate:
        src = Path(args.validate)
        raw = strip_reasoning_and_fences(src.read_text(encoding="utf-8"))
        manifest = validate_manifest(
            json.loads(raw),
            default_ratio=args.ratio,
            default_engine=args.engine,
        )
        out_path = Path(args.out) if args.out != "manifest.json" else src
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        print(f"Validated manifest -> {out_path} ({len(manifest['scenes'])} scenes)")
        return 0

    if not args.prompt.strip():
        print("Error: --prompt is required unless --validate is supplied.", file=sys.stderr)
        return 2

    base_url, model, api_key = resolve_endpoint(args.provider, args.base_url, args.model)

    if args.dry_run:
        print(
            json.dumps(
                {
                    "dryRun": True,
                    "endpoint": f"{base_url}/chat/completions",
                    "model": model,
                    "hasApiKey": bool(api_key),
                    "ratio": args.ratio,
                    "engine": args.engine,
                    "out": str(Path(args.out)),
                },
                indent=2,
            )
        )
        return 0

    manifest = request_manifest(
        args.prompt,
        base_url=base_url,
        model=model,
        api_key=api_key,
        ratio=args.ratio,
        engine=args.engine,
        temperature=args.temperature,
        timeout=args.timeout,
    )

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Generated validated manifest -> {out_path} ({len(manifest['scenes'])} scenes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
