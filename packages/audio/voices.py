"""Voice registry, speaker casting presets, and offline model auto-fetcher."""

from __future__ import annotations

import os
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_CACHE_DIR = Path.home() / ".cache" / "emotion" / "voices"

KOKORO_MODEL_URLS: dict[str, str] = {
    "kokoro-v1.0.onnx": (
        "https://github.com/thewh1teagle/kokoro-onnx/releases/download/"
        "model-files-v1.0/kokoro-v1.0.onnx"
    ),
    "voices-v1.0.bin": (
        "https://github.com/thewh1teagle/kokoro-onnx/releases/download/"
        "model-files-v1.0/voices-v1.0.bin"
    ),
}

KOKORO_VOICES: tuple[str, ...] = (
    "af_heart",
    "af_bella",
    "af_nicole",
    "am_michael",
    "am_adam",
    "bf_emma",
    "bm_george",
)

PIPER_VOICES: dict[str, dict[str, str]] = {
    "en_US-lessac-medium": {
        "model_url": (
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
            "en/en_US/lessac/medium/en_US-lessac-medium.onnx"
        ),
        "config_url": (
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
            "en/en_US/lessac/medium/en_US-lessac-medium.onnx.json"
        ),
        "filename": "en_US-lessac-medium.onnx",
        "lang": "en-us",
    },
    "en_US-ryan-high": {
        "model_url": (
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
            "en/en_US/ryan/high/en_US-ryan-high.onnx"
        ),
        "config_url": (
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
            "en/en_US/ryan/high/en_US-ryan-high.onnx.json"
        ),
        "filename": "en_US-ryan-high.onnx",
        "lang": "en-us",
    },
    "en_US-amy-medium": {
        "model_url": (
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
            "en/en_US/amy/medium/en_US-amy-medium.onnx"
        ),
        "config_url": (
            "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
            "en/en_US/amy/medium/en_US-amy-medium.onnx.json"
        ),
        "filename": "en_US-amy-medium.onnx",
        "lang": "en-us",
    },
}


@dataclass(frozen=True)
class SpeakerCast:
    """Multi-backend casting profile for a named speaker or character."""

    name: str
    kokoro_voice: str
    piper_voice: str
    say_voice: str
    espeak_voice: str
    base_pitch_hz: float
    lang: str = "en-us"
    description: str = ""


SPEAKER_CASTS: dict[str, SpeakerCast] = {
    "nova": SpeakerCast(
        name="nova",
        kokoro_voice="af_heart:0.70,af_bella:0.30",
        piper_voice="en_US-amy-medium",
        say_voice="Samantha",
        espeak_voice="en-us+f3",
        base_pitch_hz=215.0,
        lang="en-us",
        description="Warm, expressive energetic lead voice",
    ),
    "atlas": SpeakerCast(
        name="atlas",
        kokoro_voice="am_michael:0.75,am_adam:0.25",
        piper_voice="en_US-ryan-high",
        say_voice="Daniel",
        espeak_voice="en-us+m3",
        base_pitch_hz=120.0,
        lang="en-us",
        description="Grounded, resonant masculine voice",
    ),
    "narrator": SpeakerCast(
        name="narrator",
        kokoro_voice="af_bella:0.60,af_nicole:0.40",
        piper_voice="en_US-lessac-medium",
        say_voice="Samantha",
        espeak_voice="en-us+f2",
        base_pitch_hz=195.0,
        lang="en-us",
        description="Clear, intimate documentary storyteller",
    ),
    "sage": SpeakerCast(
        name="sage",
        kokoro_voice="bm_george:0.80,am_michael:0.20",
        piper_voice="en_US-ryan-high",
        say_voice="Daniel",
        espeak_voice="en-gb+m2",
        base_pitch_hz=130.0,
        lang="en-gb",
        description="Thoughtful British mentor voice",
    ),
    "spark": SpeakerCast(
        name="spark",
        kokoro_voice="bf_emma:0.75,af_heart:0.25",
        piper_voice="en_US-amy-medium",
        say_voice="Karen",
        espeak_voice="en-gb+f3",
        base_pitch_hz=228.0,
        lang="en-gb",
        description="Bright, curious co-host voice",
    ),
}


def get_voices_cache_dir(cache_dir: str | Path | None = None) -> Path:
    """Return the local voice model cache directory."""
    if cache_dir is not None:
        return Path(cache_dir).expanduser()
    env_dir = os.environ.get("EMOTION_VOICES_DIR")
    if env_dir:
        return Path(env_dir).expanduser()
    return DEFAULT_CACHE_DIR


def parse_kokoro_blend(voice_spec: str) -> list[tuple[str, float]]:
    """Parse Kokoro single voice or weighted blend string (e.g. 'af_heart:0.65,af_bella:0.35')."""
    parts = [p.strip() for p in voice_spec.split(",") if p.strip()]
    if not parts:
        return [("af_heart", 1.0)]

    weighted: list[tuple[str, float]] = []
    for part in parts:
        if ":" in part:
            name, weight_str = part.split(":", 1)
            weight = max(0.0, float(weight_str.strip()))
            weighted.append((name.strip(), weight))
        else:
            weighted.append((part, 1.0))

    total = sum(w for _, w in weighted)
    if total <= 0.0:
        equal = 1.0 / len(weighted)
        return [(name, equal) for name, _ in weighted]
    return [(name, w / total) for name, w in weighted]


def resolve_speaker_cast(
    speaker: str | None = None,
    voice: str | None = None,
) -> SpeakerCast:
    """Resolve a speaker preset name or explicit voice override into a SpeakerCast."""
    key = (speaker or "narrator").strip().lower()
    base = SPEAKER_CASTS.get(key)
    if base is None:
        base = SpeakerCast(
            name=key or "narrator",
            kokoro_voice=SPEAKER_CASTS["narrator"].kokoro_voice,
            piper_voice=SPEAKER_CASTS["narrator"].piper_voice,
            say_voice=SPEAKER_CASTS["narrator"].say_voice,
            espeak_voice=SPEAKER_CASTS["narrator"].espeak_voice,
            base_pitch_hz=185.0,
            lang="en-us",
            description="Custom speaker",
        )

    if not voice:
        return base

    v = voice.strip()
    if v.lower() in SPEAKER_CASTS:
        return SPEAKER_CASTS[v.lower()]

    if ":" in v or v.startswith(("af_", "am_", "bf_", "bm_")):
        lang = "en-gb" if v.startswith(("bf_", "bm_")) else base.lang
        pitch = 128.0 if any(v.startswith(p) for p in ("am_", "bm_")) else 210.0
        return SpeakerCast(
            name=base.name,
            kokoro_voice=v,
            piper_voice=base.piper_voice,
            say_voice=base.say_voice,
            espeak_voice=base.espeak_voice,
            base_pitch_hz=pitch,
            lang=lang,
            description=base.description,
        )

    if v in PIPER_VOICES or v.endswith(".onnx"):
        return SpeakerCast(
            name=base.name,
            kokoro_voice=base.kokoro_voice,
            piper_voice=v,
            say_voice=base.say_voice,
            espeak_voice=base.espeak_voice,
            base_pitch_hz=base.base_pitch_hz,
            lang=base.lang,
            description=base.description,
        )

    return SpeakerCast(
        name=base.name,
        kokoro_voice=base.kokoro_voice,
        piper_voice=base.piper_voice,
        say_voice=v,
        espeak_voice=v if "+" in v or v.startswith("en") else base.espeak_voice,
        base_pitch_hz=base.base_pitch_hz,
        lang=base.lang,
        description=base.description,
    )


def _download_file(url: str, dst: Path, *, timeout: float = 120.0) -> Path:
    """Download URL atomically via a temporary .part file."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.is_file() and dst.stat().st_size > 0:
        return dst

    tmp = dst.with_suffix(dst.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "emotion-audio/0.1"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp, open(tmp, "wb") as fh:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                fh.write(chunk)
        tmp.replace(dst)
    except Exception:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        raise
    return dst


def _kokoro_search_dirs(cache_dir: str | Path | None = None) -> list[Path]:
    """Return candidate directories for cached Kokoro ONNX & voices files."""
    base = get_voices_cache_dir(cache_dir)
    dirs = [
        base / "kokoro",
        base,
        Path.home() / ".cache" / "kokoro",
        Path.home() / ".local" / "share" / "kokoro",
        Path.cwd() / ".emotion-cache" / "kokoro",
    ]
    seen: list[Path] = []
    for d in dirs:
        if d not in seen:
            seen.append(d)
    return seen


def ensure_kokoro_models(
    cache_dir: str | Path | None = None,
    *,
    auto_fetch: bool = True,
) -> tuple[Path, Path] | None:
    """Locate cached Kokoro v1.0 ONNX & voices files, optionally downloading them."""
    env_model = os.environ.get("KOKORO_MODEL_PATH")
    env_voices = os.environ.get("KOKORO_VOICES_PATH")
    if env_model and env_voices:
        mp, vp = Path(env_model).expanduser(), Path(env_voices).expanduser()
        if mp.is_file() and vp.is_file():
            return mp, vp

    for folder in _kokoro_search_dirs(cache_dir):
        mp = folder / "kokoro-v1.0.onnx"
        vp = folder / "voices-v1.0.bin"
        if mp.is_file() and vp.is_file():
            return mp, vp

    if not auto_fetch:
        return None

    root = get_voices_cache_dir(cache_dir) / "kokoro"
    model_path = root / "kokoro-v1.0.onnx"
    voices_path = root / "voices-v1.0.bin"
    _download_file(KOKORO_MODEL_URLS["kokoro-v1.0.onnx"], model_path, timeout=300.0)
    _download_file(KOKORO_MODEL_URLS["voices-v1.0.bin"], voices_path, timeout=180.0)
    return model_path, voices_path


def _piper_search_dirs(cache_dir: str | Path | None = None) -> list[Path]:
    """Return candidate directories for cached Piper ONNX voice models."""
    dirs = [
        get_voices_cache_dir(cache_dir) / "piper",
        get_voices_cache_dir(cache_dir),
        Path.home() / ".local" / "share" / "piper",
        Path.home() / ".cache" / "piper",
        Path.cwd() / ".emotion-cache" / "piper",
    ]
    seen: list[Path] = []
    for d in dirs:
        if d not in seen:
            seen.append(d)
    return seen


def discover_piper_model(
    voice_hint: str | None = None,
    *,
    explicit_path: str | Path | None = None,
    cache_dir: str | Path | None = None,
) -> Path | None:
    """Find a locally cached Piper .onnx model without performing network access."""
    candidates: list[Path] = []
    if explicit_path:
        candidates.append(Path(explicit_path).expanduser())
    env_model = os.environ.get("PIPER_MODEL_PATH")
    if env_model:
        candidates.append(Path(env_model).expanduser())

    for c in candidates:
        if c.is_file():
            return c

    hint = (voice_hint or "").strip().lower()
    found: list[Path] = []
    for folder in _piper_search_dirs(cache_dir):
        if not folder.is_dir():
            continue
        for onnx_file in sorted(folder.rglob("*.onnx")):
            if onnx_file.name.startswith("kokoro"):
                continue
            if hint and hint in onnx_file.stem.lower():
                return onnx_file
            found.append(onnx_file)
    return found[0] if found else None


def ensure_piper_voice(
    voice_name: str = "en_US-lessac-medium",
    cache_dir: str | Path | None = None,
    *,
    auto_fetch: bool = True,
) -> Path | None:
    """Locate or download an official Piper ONNX voice + JSON config."""
    existing = discover_piper_model(voice_name, cache_dir=cache_dir)
    if existing is not None:
        return existing
    if not auto_fetch:
        return None

    spec = PIPER_VOICES.get(voice_name)
    if spec is None:
        raise ValueError(
            f"Unknown Piper voice '{voice_name}'. Available: {sorted(PIPER_VOICES.keys())}"
        )

    root = get_voices_cache_dir(cache_dir) / "piper"
    model_path = root / spec["filename"]
    config_path = root / f"{spec['filename']}.json"
    _download_file(spec["model_url"], model_path, timeout=240.0)
    _download_file(spec["config_url"], config_path, timeout=60.0)
    return model_path


def fetch_voices(
    provider: str = "all",
    *,
    cache_dir: str | Path | None = None,
    piper_voices: list[str] | None = None,
) -> dict[str, Any]:
    """Download free open-source voice models for kokoro, piper, or both."""
    target = provider.strip().lower()
    if target not in {"kokoro", "piper", "all"}:
        raise ValueError(f"Unsupported provider '{provider}'. Expected kokoro, piper, or all.")

    results: dict[str, Any] = {
        "cache_dir": str(get_voices_cache_dir(cache_dir)),
        "kokoro": None,
        "piper": {},
    }

    if target in {"kokoro", "all"}:
        pair = ensure_kokoro_models(cache_dir=cache_dir, auto_fetch=True)
        if pair is not None:
            results["kokoro"] = {
                "model": str(pair[0]),
                "voices": str(pair[1]),
            }

    if target in {"piper", "all"}:
        to_fetch = piper_voices or list(PIPER_VOICES.keys())
        for name in to_fetch:
            path = ensure_piper_voice(name, cache_dir=cache_dir, auto_fetch=True)
            results["piper"][name] = str(path) if path else None

    return results


def list_voice_inventory(cache_dir: str | Path | None = None) -> dict[str, Any]:
    """Return available presets, registry entries, and currently cached local models."""
    kokoro = ensure_kokoro_models(cache_dir=cache_dir, auto_fetch=False)
    cached_piper: dict[str, str] = {}
    for name in PIPER_VOICES:
        path = discover_piper_model(name, cache_dir=cache_dir)
        if path is not None:
            cached_piper[name] = str(path)

    return {
        "cache_dir": str(get_voices_cache_dir(cache_dir)),
        "presets": {
            k: {
                "kokoro_voice": v.kokoro_voice,
                "piper_voice": v.piper_voice,
                "say_voice": v.say_voice,
                "espeak_voice": v.espeak_voice,
                "base_pitch_hz": v.base_pitch_hz,
                "lang": v.lang,
                "description": v.description,
            }
            for k, v in SPEAKER_CASTS.items()
        },
        "kokoro_voices": list(KOKORO_VOICES),
        "piper_voices": list(PIPER_VOICES.keys()),
        "cached": {
            "kokoro": {"model": str(kokoro[0]), "voices": str(kokoro[1])} if kokoro else None,
            "piper": cached_piper,
        },
    }
