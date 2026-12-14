"""Shared WAV, resampling, and FFmpeg helpers for packages.audio."""

from __future__ import annotations

import math
import os
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Sequence

import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly

DEFAULT_SAMPLE_RATE = 24000


def which_bin(name: str) -> str | None:
    """Return executable path on PATH if present, else None."""
    return shutil.which(name)


def resolve_ffmpeg_bin() -> str | None:
    """Resolve an ffmpeg executable via PATH, env overrides, or imageio-ffmpeg."""
    on_path = which_bin("ffmpeg")
    if on_path:
        return on_path

    for env_key in ("FFMPEG_PATH", "IMAGEIO_FFMPEG_EXE"):
        candidate = os.environ.get(env_key)
        if candidate:
            cand_path = Path(candidate).expanduser()
            if cand_path.is_file():
                return str(cand_path)

    try:
        import imageio_ffmpeg  # noqa: PLC0415

        bundled = imageio_ffmpeg.get_ffmpeg_exe()
        if bundled and Path(bundled).is_file():
            return str(bundled)
    except Exception:  # noqa: BLE001
        pass

    return None


def run_cmd(
    cmd: Sequence[str],
    *,
    input_text: str | None = None,
    timeout: float = 120.0,
    env: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    """Run a subprocess command and raise RuntimeError with diagnostics on failure."""
    proc = subprocess.run(
        [str(part) for part in cmd],
        input=input_text,
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        timeout=timeout,
        env=env,
        check=False,
    )
    if proc.returncode != 0:
        joined = " ".join(str(part) for part in cmd)
        stderr = (proc.stderr or "").strip()
        stdout = (proc.stdout or "").strip()
        detail = stderr or stdout or f"exit code {proc.returncode}"
        raise RuntimeError(f"Command failed ({joined}): {detail}")
    return proc


def read_wav_mono(path: str | Path) -> tuple[np.ndarray, int]:
    """Read a WAV file as mono float64 samples normalized to [-1.0, 1.0]."""
    wav_path = Path(path)
    sr, data = wavfile.read(str(wav_path))
    arr = np.asarray(data)

    if arr.dtype == np.uint8:
        samples = (arr.astype(np.float64) - 128.0) / 128.0
    elif np.issubdtype(arr.dtype, np.integer):
        info = np.iinfo(arr.dtype)
        scale = float(max(abs(info.min), info.max))
        samples = arr.astype(np.float64) / scale
    else:
        samples = arr.astype(np.float64)

    if samples.ndim > 1:
        samples = np.mean(samples, axis=1)

    return np.clip(samples, -1.0, 1.0), int(sr)


def write_wav_pcm16(path: str | Path, samples: np.ndarray, sample_rate: int = DEFAULT_SAMPLE_RATE) -> Path:
    """Write mono or multi-channel float samples to a 16-bit PCM WAV file."""
    out_path = Path(path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    arr = np.asarray(samples, dtype=np.float64)
    if arr.size == 0:
        arr = np.zeros(int(max(1, sample_rate * 0.05)), dtype=np.float64)
    arr = np.nan_to_num(arr, nan=0.0, posinf=1.0, neginf=-1.0)
    pcm = np.clip(np.round(arr * 32767.0), -32768, 32767).astype(np.int16)
    wavfile.write(str(out_path), int(sample_rate), pcm)
    return out_path


def resample_audio(samples: np.ndarray, src_sr: int, dst_sr: int) -> np.ndarray:
    """Resample 1D audio from src_sr to dst_sr using polyphase filtering."""
    arr = np.asarray(samples, dtype=np.float64)
    if src_sr == dst_sr or arr.size == 0:
        return arr
    divisor = math.gcd(int(src_sr), int(dst_sr))
    up = int(dst_sr) // divisor
    down = int(src_sr) // divisor
    return resample_poly(arr, up, down).astype(np.float64)


def db_to_linear(db: float) -> float:
    """Convert decibels to a linear amplitude multiplier."""
    return float(10.0 ** (db / 20.0))


def ffmpeg_convert_to_wav(
    src_path: str | Path,
    dst_wav: str | Path,
    *,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    channels: int = 1,
) -> Path:
    """Convert any audio input to PCM 16-bit WAV via FFmpeg."""
    ffmpeg_bin = resolve_ffmpeg_bin()
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg binary not found on PATH or via imageio-ffmpeg")
    src = Path(os.fspath(src_path))
    dst = Path(os.fspath(dst_wav))
    dst.parent.mkdir(parents=True, exist_ok=True)
    run_cmd(
        [
            ffmpeg_bin,
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-i",
            str(src),
            "-ac",
            str(channels),
            "-ar",
            str(sample_rate),
            "-c:a",
            "pcm_s16le",
            str(dst),
        ]
    )
    return dst


def probe_wav_info(path: str | Path) -> dict[str, int | float]:
    """Inspect duration, sample_rate, channels, and frame count of a WAV file."""
    wav_path = Path(path)
    with wave.open(str(wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sample_rate = wf.getframerate()
        frames = wf.getnframes()
        sampwidth = wf.getsampwidth()
    duration = frames / float(sample_rate) if sample_rate > 0 else 0.0
    return {
        "channels": channels,
        "sample_rate": sample_rate,
        "frames": frames,
        "sampwidth": sampwidth,
        "duration": duration,
    }
