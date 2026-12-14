"""Offline-first TTS cascade, Preston Blair lip-sync analyzer, and semantic caption builder."""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import wave
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Sequence

import numpy as np
from scipy.signal import butter, sosfilt

from ._utils import (
    DEFAULT_SAMPLE_RATE,
    ffmpeg_convert_to_wav,
    read_wav_mono,
    resample_audio,
    resolve_ffmpeg_bin,
    run_cmd,
    which_bin,
    write_wav_pcm16,
)
from .emotion_prosody import (
    apply_emotion_prosody,
    apply_prosody_eq,
    get_emotion_profile,
    prepare_phrased_text,
    synthesize_breath_in,
)
from .voices import (
    SpeakerCast,
    discover_piper_model,
    ensure_kokoro_models,
    ensure_piper_voice,
    parse_kokoro_blend,
    resolve_speaker_cast,
)

PRESTON_BLAIR_VISEMES: tuple[str, ...] = ("X", "A", "B", "C", "D", "E", "F", "G", "H")
TTS_CASCADE: tuple[str, ...] = ("kokoro", "piper", "say", "powershell", "espeak-ng", "synthetic")

_KOKORO_CACHE: dict[tuple[str, str], Any] = {}
_PIPER_CACHE: dict[str, Any] = {}
_SAY_VOICES_CACHE: dict[str, str] | None = None


@dataclass
class TTSResult:
    """Result metadata from synthesizing a single speech segment."""

    wav_path: str
    duration: float
    sample_rate: int
    backend: str
    voice: str
    speaker: str
    emotion: str
    text: str

    def to_dict(self) -> dict[str, Any]:
        """Convert result metadata to dictionary."""
        return asdict(self)


@dataclass
class NarrationTrackResult:
    """Result metadata from synthesizing and assembling a multi-cue narration track."""

    wav_path: str
    duration: float
    sample_rate: int
    cues: list[dict[str, Any]]

    def to_dict(self) -> dict[str, Any]:
        """Convert track metadata to dictionary."""
        return asdict(self)


def list_say_voices() -> dict[str, str]:
    """Return installed macOS `say` voices keyed by lowercase voice name."""
    global _SAY_VOICES_CACHE
    if _SAY_VOICES_CACHE is not None:
        return _SAY_VOICES_CACHE
    if sys.platform != "darwin" or not which_bin("say"):
        _SAY_VOICES_CACHE = {}
        return _SAY_VOICES_CACHE

    proc = subprocess.run(
        ["say", "-v", "?"],
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        check=False,
    )
    voices: dict[str, str] = {}
    if proc.returncode == 0:
        for line in proc.stdout.splitlines():
            m = re.match(r"^(.+?)\s+[a-z]{2,3}_[A-Z]{2}(?:_[A-Za-z0-9]+)?\s+#", line)
            if not m:
                continue
            raw_name = m.group(1).strip()
            short_name = re.sub(r"\s+\(.*\)$", "", raw_name).strip()
            voices.setdefault(raw_name.lower(), short_name or raw_name)
            voices.setdefault(short_name.lower(), short_name or raw_name)
    _SAY_VOICES_CACHE = voices
    return voices


def _resolve_say_voice(preferred: str | None) -> str | None:
    """Pick the best available macOS `say` voice."""
    available = list_say_voices()
    if not available:
        return None
    if preferred:
        key = preferred.strip().lower()
        if key in available:
            return available[key]
        for k, canonical in available.items():
            if k.startswith(key):
                return canonical
    for candidate in ("Samantha", "Daniel", "Karen", "Moira", "Tessa", "Alex", "Fred", "Albert"):
        if candidate.lower() in available:
            return available[candidate.lower()]
    return next(iter(available.values()), None)


def _synthesize_kokoro(
    text: str,
    cast: SpeakerCast,
    emotion: str,
    *,
    sample_rate: int,
    rate: float,
    kokoro_model: str | Path | None = None,
    kokoro_voices: str | Path | None = None,
    cache_dir: str | Path | None = None,
    auto_fetch: bool = False,
) -> tuple[np.ndarray, int, str]:
    """Synthesize speech with local Kokoro-ONNX model."""
    from kokoro_onnx import Kokoro  # noqa: PLC0415

    if kokoro_model and kokoro_voices:
        mp, vp = Path(kokoro_model).expanduser(), Path(kokoro_voices).expanduser()
        if not (mp.is_file() and vp.is_file()):
            raise FileNotFoundError(f"Kokoro model files not found: {mp}, {vp}")
    else:
        pair = ensure_kokoro_models(cache_dir=cache_dir, auto_fetch=auto_fetch)
        if pair is None:
            raise FileNotFoundError("Kokoro ONNX models are not cached locally.")
        mp, vp = pair

    cache_key = (str(mp.resolve()), str(vp.resolve()))
    kokoro = _KOKORO_CACHE.get(cache_key)
    if kokoro is None:
        kokoro = Kokoro(str(mp), str(vp))
        _KOKORO_CACHE[cache_key] = kokoro

    available = set(kokoro.get_voices()) if hasattr(kokoro, "get_voices") else set()
    blend = parse_kokoro_blend(cast.kokoro_voice)

    valid_parts: list[tuple[str, float]] = []
    for name, weight in blend:
        if not available or name in available:
            valid_parts.append((name, weight))
    if not valid_parts:
        fallback_name = "af_heart" if (not available or "af_heart" in available) else sorted(available)[0]
        valid_parts = [(fallback_name, 1.0)]

    if len(valid_parts) == 1:
        voice_arg: Any = valid_parts[0][0]
    else:
        style_vec = None
        w_sum = sum(w for _, w in valid_parts) or 1.0
        for name, weight in valid_parts:
            vec = kokoro.get_voice_style(name)
            weighted = vec * (weight / w_sum)
            style_vec = weighted if style_vec is None else (style_vec + weighted)
        voice_arg = style_vec

    profile = get_emotion_profile(emotion)
    speed = float(np.clip(profile.kokoro_speed * rate, 0.55, 1.8))
    audio, sr = kokoro.create(
        text,
        voice=voice_arg,
        speed=speed,
        lang=cast.lang,
        sentence_pause=profile.sentence_pause,
        clause_pause=profile.clause_pause,
    )
    arr = np.asarray(audio, dtype=np.float64)
    if sr != sample_rate:
        arr = resample_audio(arr, sr, sample_rate)
    return arr, sample_rate, cast.kokoro_voice


def _synthesize_piper(
    text: str,
    cast: SpeakerCast,
    emotion: str,
    *,
    sample_rate: int,
    rate: float,
    piper_model: str | Path | None = None,
    cache_dir: str | Path | None = None,
    auto_fetch: bool = False,
) -> tuple[np.ndarray, int, str]:
    """Synthesize speech with local Piper ONNX model via piper-tts or piper CLI."""
    model_path = discover_piper_model(
        cast.piper_voice,
        explicit_path=piper_model,
        cache_dir=cache_dir,
    )
    if model_path is None and auto_fetch:
        model_path = ensure_piper_voice(cast.piper_voice, cache_dir=cache_dir, auto_fetch=True)
    if model_path is None:
        raise FileNotFoundError("No local Piper .onnx model found.")

    profile = get_emotion_profile(emotion)
    length_scale = float(np.clip(profile.piper_length_scale / max(0.4, rate), 0.5, 2.0))

    try:
        from piper import PiperVoice  # noqa: PLC0415
        from piper.config import SynthesisConfig  # noqa: PLC0415

        key = str(model_path.resolve())
        voice_obj = _PIPER_CACHE.get(key)
        if voice_obj is None:
            cfg = Path(f"{model_path}.json")
            voice_obj = PiperVoice.load(
                str(model_path),
                config_path=str(cfg) if cfg.is_file() else None,
            )
            _PIPER_CACHE[key] = voice_obj

        syn_cfg = SynthesisConfig(
            length_scale=length_scale,
            noise_scale=profile.piper_noise_scale,
            noise_w_scale=profile.piper_noise_w_scale,
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_wav = Path(tmpdir) / "piper.wav"
            with wave.open(str(tmp_wav), "wb") as wf:
                voice_obj.synthesize_wav(text, wf, syn_config=syn_cfg)
            arr, sr = read_wav_mono(tmp_wav)
    except ImportError:
        piper_bin = which_bin("piper")
        if not piper_bin:
            raise
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_wav = Path(tmpdir) / "piper_cli.wav"
            run_cmd(
                [
                    piper_bin,
                    "--model",
                    str(model_path),
                    "--length_scale",
                    f"{length_scale:.3f}",
                    "--noise_scale",
                    f"{profile.piper_noise_scale:.3f}",
                    "--noise_w",
                    f"{profile.piper_noise_w_scale:.3f}",
                    "--output_file",
                    str(tmp_wav),
                ],
                input_text=text,
            )
            arr, sr = read_wav_mono(tmp_wav)

    if sr != sample_rate:
        arr = resample_audio(arr, sr, sample_rate)
    return arr, sample_rate, model_path.stem


def _synthesize_say(
    text: str,
    cast: SpeakerCast,
    emotion: str,
    *,
    sample_rate: int,
    rate: float,
) -> tuple[np.ndarray, int, str]:
    """Synthesize speech using macOS offline `say` and FFmpeg conversion."""
    if sys.platform != "darwin":
        raise RuntimeError("macOS `say` is only supported on Darwin.")
    if not which_bin("say"):
        raise RuntimeError("`say` binary not found.")
    if not resolve_ffmpeg_bin():
        raise RuntimeError("`ffmpeg` binary required to convert `say` AIFF output.")

    profile = get_emotion_profile(emotion)
    voice_name = _resolve_say_voice(cast.say_voice)
    wpm = int(round(np.clip(175.0 * profile.say_rate_mult * rate, 95, 310)))

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        txt_file = tmp / "line.txt"
        aiff_file = tmp / "line.aiff"
        wav_file = tmp / "line.wav"
        txt_file.write_text(text, encoding="utf-8")

        cmd = ["say"]
        if voice_name:
            cmd.extend(["-v", voice_name])
        cmd.extend(["-r", str(wpm), "-f", str(txt_file), "-o", str(aiff_file)])
        run_cmd(cmd)
        ffmpeg_convert_to_wav(aiff_file, wav_file, sample_rate=sample_rate, channels=1)
        arr, _ = read_wav_mono(wav_file)

    return arr, sample_rate, voice_name or "system-default"


def _sapi_voice_hints(cast: SpeakerCast) -> str:
    """Build comma-separated Windows SAPI voice substring preferences for a speaker."""
    hints: list[str] = []
    if cast.say_voice:
        hints.append(cast.say_voice)
    if cast.name in {"atlas", "sage"} or cast.base_pitch_hz < 165.0:
        hints.extend(["David", "Mark", "George", "Daniel"])
    else:
        hints.extend(["Zira", "Hazel", "Susan", "Eva", "Samantha"])
    seen: list[str] = []
    for h in hints:
        clean = h.strip()
        if clean and clean not in seen:
            seen.append(clean)
    return ",".join(seen)


def _synthesize_powershell(
    text: str,
    cast: SpeakerCast,
    emotion: str,
    *,
    sample_rate: int,
    rate: float,
) -> tuple[np.ndarray, int, str]:
    """Synthesize speech on Windows via PowerShell System.Speech.Synthesis.SpeechSynthesizer."""
    if sys.platform != "win32":
        raise RuntimeError("Windows SAPI TTS via PowerShell is only supported on Windows.")
    ps_bin = which_bin("powershell") or which_bin("powershell.exe") or which_bin("pwsh")
    if not ps_bin:
        raise RuntimeError("`powershell` binary not found.")

    profile = get_emotion_profile(emotion)
    rate_mult = profile.say_rate_mult * rate
    sapi_rate = int(round(np.clip((rate_mult - 1.0) * 6.0, -8, 8)))
    voice_hints = _sapi_voice_hints(cast)

    ps_script = (
        "$ErrorActionPreference = 'Stop'\n"
        "Add-Type -AssemblyName System.Speech\n"
        "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer\n"
        "try {\n"
        "  $synth.Rate = [int]$env:EMOTION_SAPI_RATE\n"
        "  $hints = @($env:EMOTION_SAPI_VOICES -split ',') | Where-Object { $_ -ne '' }\n"
        "  $voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled })\n"
        "  $picked = $false\n"
        "  foreach ($h in $hints) {\n"
        "    foreach ($v in $voices) {\n"
        "      if ($v.VoiceInfo.Name -like \"*$h*\") {\n"
        "        $synth.SelectVoice($v.VoiceInfo.Name)\n"
        "        $picked = $true\n"
        "        break\n"
        "      }\n"
        "    }\n"
        "    if ($picked) { break }\n"
        "  }\n"
        "  $synth.SetOutputToWaveFile($env:EMOTION_SAPI_WAV)\n"
        "  $txt = [System.IO.File]::ReadAllText($env:EMOTION_SAPI_TXT, [System.Text.Encoding]::UTF8)\n"
        "  $synth.Speak($txt)\n"
        "  Write-Output $synth.Voice.Name\n"
        "} finally {\n"
        "  try { $synth.SetOutputToNull() } catch {}\n"
        "  $synth.Dispose()\n"
        "}\n"
    )

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        txt_file = tmp / "line.txt"
        wav_file = tmp / "line.wav"
        txt_file.write_text(text, encoding="utf-8")

        env = os.environ.copy()
        env["EMOTION_SAPI_TXT"] = str(txt_file)
        env["EMOTION_SAPI_WAV"] = str(wav_file)
        env["EMOTION_SAPI_RATE"] = str(sapi_rate)
        env["EMOTION_SAPI_VOICES"] = voice_hints

        proc = run_cmd(
            [
                ps_bin,
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                ps_script,
            ],
            env=env,
        )
        if not wav_file.is_file() or wav_file.stat().st_size <= 44:
            raise RuntimeError("Windows SAPI TTS produced an empty WAV file.")
        arr, sr = read_wav_mono(wav_file)

    if sr != sample_rate:
        arr = resample_audio(arr, sr, sample_rate)
    lines = [ln.strip() for ln in (proc.stdout or "").splitlines() if ln.strip()]
    chosen_voice = lines[-1] if lines else "windows-sapi"
    return arr, sample_rate, chosen_voice


def _synthesize_espeak(
    text: str,
    cast: SpeakerCast,
    emotion: str,
    *,
    sample_rate: int,
    rate: float,
) -> tuple[np.ndarray, int, str]:
    """Synthesize speech using offline `espeak-ng`."""
    espeak_bin = which_bin("espeak-ng") or which_bin("espeak")
    if not espeak_bin:
        raise RuntimeError("`espeak-ng` binary not found.")

    profile = get_emotion_profile(emotion)
    wpm = int(round(np.clip(165.0 * profile.say_rate_mult * rate, 90, 290)))
    pitch = int(round(np.clip(50.0 + profile.pitch_semitones * 6.0, 15, 88)))

    with tempfile.TemporaryDirectory() as tmpdir:
        raw_wav = Path(tmpdir) / "espeak.wav"
        run_cmd(
            [
                espeak_bin,
                "-v",
                cast.espeak_voice,
                "-s",
                str(wpm),
                "-p",
                str(pitch),
                "-w",
                str(raw_wav),
                "--stdin",
            ],
            input_text=text,
        )
        arr, sr = read_wav_mono(raw_wav)

    if sr != sample_rate:
        arr = resample_audio(arr, sr, sample_rate)
    return arr, sample_rate, cast.espeak_voice


def _synthesize_formant_fallback(
    text: str,
    cast: SpeakerCast,
    emotion: str,
    *,
    sample_rate: int,
    rate: float,
    seed: int | None = None,
) -> tuple[np.ndarray, int, str]:
    """Deterministic formant-based synthetic speech fallback for offline CI."""
    profile = get_emotion_profile(emotion)
    digest = hashlib.sha256(f"{cast.name}|{emotion}|{text}".encode("utf-8")).digest()
    rng_seed = seed if seed is not None else int.from_bytes(digest[:4], "little")
    rng = np.random.default_rng(rng_seed)

    speed = max(0.55, profile.kokoro_speed * rate)
    base_f0 = cast.base_pitch_hz * (2.0 ** (profile.pitch_semitones / 12.0))

    # Formant triples (F1, F2, F3) in Hz for synthetic vowel/consonant diversity.
    vowel_formants = {
        "a": (730.0, 1180.0, 2550.0),
        "e": (480.0, 1980.0, 2650.0),
        "i": (320.0, 2240.0, 2950.0),
        "o": (510.0, 880.0, 2450.0),
        "u": (340.0, 740.0, 2300.0),
    }
    fricatives = set("sfzxchv")
    plosives = set("ptkbdg")
    nasals = set("mn")

    tokens = re.findall(r"[A-Za-z0-9']+|[,.!?;:]+", text or "hello")
    chunks: list[np.ndarray] = [np.zeros(int(round(sample_rate * 0.08)), dtype=np.float64)]

    token_count = max(1, len(tokens))
    for idx, tok in enumerate(tokens):
        if re.fullmatch(r"[,.!?;:]+", tok):
            pause_dur = profile.sentence_pause if any(c in ".!?" for c in tok) else profile.clause_pause
            chunks.append(np.zeros(int(round(sample_rate * pause_dur / speed)), dtype=np.float64))
            continue

        # Split word into phoneme-like units to vary formants and consonant bursts naturally.
        units = re.findall(r"[aeiouy]+|[^aeiouy]", tok.lower()) or ["a"]
        progress = idx / max(1.0, float(token_count - 1))
        contour_semi = profile.pitch_contour_semitones * (math.sin(progress * math.pi * 0.5) ** 1.3)
        word_f0 = base_f0 * (2.0 ** (contour_semi / 12.0))

        for u_idx, unit in enumerate(units):
            is_vowel = any(ch in "aeiouy" for ch in unit)
            if is_vowel:
                vkey = next((ch for ch in unit if ch in vowel_formants), "e")
                f1, f2, f3 = vowel_formants[vkey]
                dur = (0.095 + 0.025 * min(2, len(unit))) / speed
                n = max(64, int(round(dur * sample_rate)))
                t = np.arange(n, dtype=np.float64) / float(sample_rate)
                f0_curve = word_f0 * (1.0 + 0.04 * math.sin(u_idx * 1.3) - 0.03 * (t / max(dur, 1e-6)))
                phase = 2.0 * math.pi * np.cumsum(f0_curve) / float(sample_rate)
                # Band-limited glottal harmonic pulse train
                glottal = np.zeros(n, dtype=np.float64)
                for h in range(1, 14):
                    glottal += np.sin(h * phase) / (h ** 1.15)
                voiced = _apply_formants(glottal, sample_rate, (f1, f2, f3))
                env = np.sin(math.pi * np.linspace(0.0, 1.0, n, endpoint=False)) ** 0.55
                chunks.append(voiced * env * 0.65)
            elif any(ch in fricatives for ch in unit):
                dur = 0.055 / speed
                n = max(32, int(round(dur * sample_rate)))
                noise = rng.standard_normal(n)
                lo = min(2100.0, sample_rate * 0.25)
                hi = min(6800.0, sample_rate * 0.46)
                sos = butter(2, [lo, hi], btype="bandpass", fs=sample_rate, output="sos")
                fric = sosfilt(sos, noise)
                env = np.hanning(n)
                chunks.append(fric * env * 0.24)
            elif any(ch in plosives for ch in unit):
                dur = 0.045 / speed
                n = max(24, int(round(dur * sample_rate)))
                stop_len = max(8, n // 2)
                burst_len = n - stop_len
                burst_noise = rng.standard_normal(burst_len)
                sos = butter(2, [900.0, min(4500.0, sample_rate * 0.44)], btype="bandpass", fs=sample_rate, output="sos")
                burst = sosfilt(sos, burst_noise) * np.linspace(1.0, 0.1, burst_len) * 0.35
                chunks.append(np.concatenate([np.zeros(stop_len), burst]))
            elif any(ch in nasals for ch in unit):
                dur = 0.055 / speed
                n = max(32, int(round(dur * sample_rate)))
                t = np.arange(n, dtype=np.float64) / float(sample_rate)
                murmur = np.sin(2.0 * math.pi * word_f0 * t) + 0.4 * np.sin(2.0 * math.pi * 2.0 * word_f0 * t)
                chunks.append(murmur * np.hanning(n) * 0.22)

        chunks.append(np.zeros(int(round(sample_rate * (0.042 / speed))), dtype=np.float64))

    chunks.append(np.zeros(int(round(sample_rate * 0.09)), dtype=np.float64))
    audio = np.concatenate(chunks)
    peak = float(np.max(np.abs(audio))) + 1e-9
    audio = (audio / peak) * 0.65
    return audio.astype(np.float64), sample_rate, f"synthetic-{cast.name}"


def _apply_formants(signal: np.ndarray, sample_rate: int, formants: tuple[float, float, float]) -> np.ndarray:
    """Filter excitation signal through three parallel vocal-tract bandpass resonances."""
    out = np.zeros_like(signal, dtype=np.float64)
    weights = (0.62, 0.30, 0.12)
    bws = (110.0, 150.0, 220.0)
    nyq = sample_rate * 0.48
    for freq, bw, w in zip(formants, bws, weights):
        lo = max(60.0, freq - bw)
        hi = min(nyq, freq + bw)
        if lo >= hi:
            continue
        sos = butter(2, [lo, hi], btype="bandpass", fs=sample_rate, output="sos")
        out += w * sosfilt(sos, signal)
    return out


def synthesize_speech(
    text: str,
    out_wav: str | Path,
    *,
    speaker: str | None = None,
    voice: str | None = None,
    emotion: str = "neutral",
    backend: str = "auto",
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    rate: float = 1.0,
    apply_prosody: bool = True,
    add_breath: bool = True,
    auto_fetch: bool = False,
    piper_model: str | Path | None = None,
    kokoro_model: str | Path | None = None,
    kokoro_voices: str | Path | None = None,
    cache_dir: str | Path | None = None,
    seed: int = 0,
) -> TTSResult:
    """Synthesize offline speech WAV via Kokoro -> Piper -> macOS say / Windows SAPI -> espeak-ng -> synthetic."""
    clean_text = (text or "").strip()
    if not clean_text:
        raise ValueError("Cannot synthesize empty text.")

    cast = resolve_speaker_cast(speaker=speaker, voice=voice)
    profile = get_emotion_profile(emotion)
    phrased = prepare_phrased_text(clean_text, profile.name)
    requested = (backend or "auto").strip().lower()
    if requested == "sapi":
        requested = "powershell"

    if requested == "auto":
        candidates = TTS_CASCADE
    elif requested in TTS_CASCADE:
        candidates = (requested,)
    else:
        raise ValueError(f"Unsupported TTS backend '{backend}'. Choose from auto or {TTS_CASCADE}.")

    errors: list[str] = []
    chosen_backend = ""
    chosen_voice = ""
    samples: np.ndarray | None = None
    sr = sample_rate

    for cand in candidates:
        try:
            if cand == "kokoro":
                samples, sr, chosen_voice = _synthesize_kokoro(
                    phrased,
                    cast,
                    profile.name,
                    sample_rate=sample_rate,
                    rate=rate,
                    kokoro_model=kokoro_model,
                    kokoro_voices=kokoro_voices,
                    cache_dir=cache_dir,
                    auto_fetch=auto_fetch,
                )
            elif cand == "piper":
                samples, sr, chosen_voice = _synthesize_piper(
                    phrased,
                    cast,
                    profile.name,
                    sample_rate=sample_rate,
                    rate=rate,
                    piper_model=piper_model,
                    cache_dir=cache_dir,
                    auto_fetch=auto_fetch,
                )
            elif cand == "say":
                samples, sr, chosen_voice = _synthesize_say(
                    phrased,
                    cast,
                    profile.name,
                    sample_rate=sample_rate,
                    rate=rate,
                )
            elif cand == "powershell":
                samples, sr, chosen_voice = _synthesize_powershell(
                    phrased,
                    cast,
                    profile.name,
                    sample_rate=sample_rate,
                    rate=rate,
                )
            elif cand == "espeak-ng":
                samples, sr, chosen_voice = _synthesize_espeak(
                    phrased,
                    cast,
                    profile.name,
                    sample_rate=sample_rate,
                    rate=rate,
                )
            else:
                samples, sr, chosen_voice = _synthesize_formant_fallback(
                    phrased,
                    cast,
                    profile.name,
                    sample_rate=sample_rate,
                    rate=rate,
                    seed=seed,
                )
            chosen_backend = cand
            break
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{cand}: {exc}")
            if requested != "auto":
                raise RuntimeError(f"Requested TTS backend '{requested}' failed: {exc}") from exc

    if samples is None:
        raise RuntimeError("All TTS backends failed: " + "; ".join(errors))

    if apply_prosody:
        # Skip double pitch-shifting on formant fallback when prosody already encoded pitch,
        # but always apply EQ, breath-in, and phrasing texture.
        if chosen_backend == "synthetic":
            samples = apply_prosody_eq(samples, sr, profile, seed=seed)
            if add_breath and profile.breath_level >= 0.05:
                breath = synthesize_breath_in(
                    duration=0.11,
                    sample_rate=sr,
                    level=min(0.14, profile.breath_level * 0.55),
                    seed=seed + 101,
                )
                n_b = min(len(breath), len(samples))
                samples[:n_b] += breath[:n_b]
        else:
            samples = apply_emotion_prosody(
                samples,
                sr,
                profile.name,
                add_breath=add_breath,
                seed=seed,
            )

    wav_out = write_wav_pcm16(out_wav, samples, sr)
    duration = round(len(samples) / float(sr), 6)
    return TTSResult(
        wav_path=str(wav_out),
        duration=duration,
        sample_rate=sr,
        backend=chosen_backend,
        voice=chosen_voice,
        speaker=cast.name,
        emotion=profile.name,
        text=clean_text,
    )


def build_narration_track(
    cues: Sequence[dict[str, Any] | str],
    out_wav: str | Path,
    *,
    default_speaker: str = "narrator",
    default_emotion: str = "neutral",
    default_voice: str | None = None,
    default_gap: float = 0.24,
    backend: str = "auto",
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    rate: float = 1.0,
    apply_prosody: bool = True,
    auto_fetch: bool = False,
    piper_model: str | Path | None = None,
    kokoro_model: str | Path | None = None,
    kokoro_voices: str | Path | None = None,
    cache_dir: str | Path | None = None,
) -> NarrationTrackResult:
    """Synthesize multi-speaker, multi-emotion cues and assemble one continuous WAV."""
    if not cues:
        raise ValueError("At least one cue is required to build a narration track.")

    timeline_segments: list[tuple[int, np.ndarray]] = []
    built_cues: list[dict[str, Any]] = []
    cursor_s = 0.08  # brief initial silence for clean X viseme lead-in
    prev_speaker: str | None = None

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        for idx, raw_cue in enumerate(cues):
            cue_obj = {"text": raw_cue} if isinstance(raw_cue, str) else dict(raw_cue)
            text = str(cue_obj.get("text") or "").strip()
            if not text:
                continue

            speaker = str(cue_obj.get("speaker") or default_speaker)
            emotion = get_emotion_profile(str(cue_obj.get("emotion") or default_emotion)).name
            voice = cue_obj.get("voice", default_voice)
            cue_backend = str(cue_obj.get("backend") or backend)
            cue_rate = float(cue_obj.get("rate") or rate)

            # Turn-taking breathes more naturally when speaker changes.
            turn_gap = max(default_gap, 0.30) if (prev_speaker and prev_speaker != speaker) else default_gap
            if idx == 0:
                turn_gap = 0.0

            requested_start = cue_obj.get("start")
            if requested_start is not None:
                start_s = max(cursor_s, float(requested_start))
            else:
                start_s = cursor_s + turn_gap

            cue_wav = tmp / f"cue_{idx:03d}.wav"
            res = synthesize_speech(
                text,
                cue_wav,
                speaker=speaker,
                voice=voice,
                emotion=emotion,
                backend=cue_backend,
                sample_rate=sample_rate,
                rate=cue_rate,
                apply_prosody=apply_prosody,
                add_breath=True,
                auto_fetch=auto_fetch,
                piper_model=piper_model,
                kokoro_model=kokoro_model,
                kokoro_voices=kokoro_voices,
                cache_dir=cache_dir,
                seed=idx * 37 + 11,
            )
            seg_samples, _ = read_wav_mono(cue_wav)
            start_sample = int(round(start_s * sample_rate))
            timeline_segments.append((start_sample, seg_samples))

            end_s = start_s + (len(seg_samples) / float(sample_rate))
            pause_after = float(cue_obj.get("pause_after", cue_obj.get("pauseAfter", 0.0)))
            cursor_s = end_s + max(0.0, pause_after)
            prev_speaker = res.speaker

            built_cues.append(
                {
                    "index": len(built_cues),
                    "start": round(start_s, 4),
                    "end": round(end_s, 4),
                    "duration": round(end_s - start_s, 4),
                    "text": text,
                    "emotion": res.emotion,
                    "speaker": res.speaker,
                    "voice": res.voice,
                    "backend": res.backend,
                }
            )

    if not timeline_segments:
        raise ValueError("No non-empty text cues provided.")

    tail_samples = int(round(sample_rate * 0.14))
    total_samples = max(s + len(arr) for s, arr in timeline_segments) + tail_samples
    master = np.zeros(total_samples, dtype=np.float64)
    for start_sample, arr in timeline_segments:
        end_sample = start_sample + len(arr)
        master[start_sample:end_sample] += arr

    master = np.clip(master, -0.98, 0.98)
    wav_path = write_wav_pcm16(out_wav, master, sample_rate)
    total_duration = round(total_samples / float(sample_rate), 6)
    return NarrationTrackResult(
        wav_path=str(wav_path),
        duration=total_duration,
        sample_rate=sample_rate,
        cues=built_cues,
    )


def _compute_rms_envelope(wav_path: str | Path, hop_hz: float = 100.0) -> tuple[np.ndarray, float]:
    """Compute a fine-grained RMS energy envelope from a WAV file."""
    samples, sr = read_wav_mono(Path(os.fspath(wav_path)))
    if len(samples) == 0 or sr <= 0:
        return np.zeros(0, dtype=np.float64), hop_hz
    hop = max(1, int(round(sr / float(hop_hz))))
    win = max(hop, int(round(sr * 0.025)))
    half = win // 2
    padded = np.pad(samples, (half, half), mode="constant")
    n_frames = max(1, int(math.ceil(len(samples) / float(hop))))
    rms = np.zeros(n_frames, dtype=np.float64)
    for idx in range(n_frames):
        center = min(len(samples) - 1, idx * hop + hop // 2) + half
        seg = padded[max(0, center - half) : center - half + win]
        if len(seg) > 0:
            rms[idx] = float(np.sqrt(np.mean(seg * seg)))
    actual_hz = float(sr) / float(hop)
    return rms, actual_hz


def _normalize_word_timings(
    raw_words: Sequence[dict[str, Any]],
    cue_start: float,
    cue_end: float,
) -> list[dict[str, Any]]:
    """Clamp and enforce monotonic word timings within [cue_start, cue_end]."""
    q_start = round(float(cue_start), 4)
    q_end = round(float(cue_end), 4)
    cleaned: list[dict[str, Any]] = []
    prev_end = q_start
    for idx, entry in enumerate(raw_words):
        word_str = str(entry.get("word") or "").strip()
        if not word_str:
            continue
        w_s = max(prev_end, min(q_end, round(float(entry.get("start", prev_end)), 4)))
        w_e = max(w_s, min(q_end, round(float(entry.get("end", w_s)), 4)))
        if idx == len(raw_words) - 1 and w_e < q_end:
            w_e = q_end
        cleaned.append({"word": word_str, "start": w_s, "end": w_e})
        prev_end = w_e
    return cleaned


def _estimate_word_timings(
    cue: dict[str, Any],
    rms_values: np.ndarray | Sequence[float] | None = None,
    fps: float = 30.0,
    *,
    include_peak_energy: bool = True,
) -> list[dict[str, Any]]:
    """Estimate monotonic word timings weighted by character/syllable duration and speech energy."""
    text = str(cue.get("text") or "").strip()
    start = float(cue.get("start", 0.0))
    end = float(cue.get("end", start))
    if not text or end <= start:
        return []

    words = re.findall(r"\S+", text)
    if not words:
        return []

    weights: list[float] = []
    for w in words:
        alpha = re.sub(r"[^a-zA-Z0-9]", "", w)
        letters = re.sub(r"[^a-zA-Z]", "", w)
        syllables = (
            max(1, len(re.findall(r"[aeiouy]+", letters.lower())))
            if letters
            else max(1, (len(alpha) + 1) // 2)
        )
        char_len = max(1, len(alpha) if alpha else len(w))
        punct_pad = 0.55 if w.endswith((",", ";", ":")) else (0.95 if w.endswith((".", "!", "?")) else 0.0)
        weights.append(float(syllables) + 0.18 * float(char_len) + punct_pad)

    total_w = sum(weights) or float(len(words))
    cum_frac = np.zeros(len(words) + 1, dtype=np.float64)
    cum_frac[1:] = np.cumsum(weights) / total_w
    cum_frac[-1] = 1.0

    rms_arr = np.asarray(rms_values, dtype=np.float64) if rms_values is not None else np.zeros(0, dtype=np.float64)
    if len(rms_arr) > 0 and fps > 0:
        rms_times = (np.arange(len(rms_arr), dtype=np.float64) + 0.5) / float(fps)
        m_bins = max(32, min(512, int(round((end - start) * max(float(fps), 100.0)))))
        t_grid = np.linspace(start, end, m_bins + 1)
        t_mid = 0.5 * (t_grid[:-1] + t_grid[1:])
        env = np.interp(t_mid, rms_times, rms_arr)
        max_e = float(np.max(env))
        if max_e > 1e-4:
            norm_e = np.clip(env / max_e, 0.0, 1.0)
            if len(norm_e) >= 3:
                norm_e = np.convolve(np.pad(norm_e, (1, 1), mode="edge"), [0.25, 0.5, 0.25], mode="valid")
            activity = 0.25 + 0.75 * norm_e
            cdf = np.concatenate(([0.0], np.cumsum(activity)))
            cdf /= cdf[-1]
            raw_bounds = np.interp(cum_frac, cdf, t_grid)
        else:
            raw_bounds = start + cum_frac * (end - start)
    else:
        raw_bounds = start + cum_frac * (end - start)

    q_start = round(start, 4)
    q_end = round(end, 4)
    n_words = len(words)
    bounds = [round(float(x), 4) for x in raw_bounds]
    bounds[0] = q_start
    bounds[-1] = q_end

    min_step = 0.0001 if (q_end - q_start) >= n_words * 0.0001 else 0.0
    for k in range(1, n_words):
        lo = round(bounds[k - 1] + min_step, 4)
        hi = round(q_end - (n_words - k) * min_step, 4)
        if hi < lo:
            hi = lo
        bounds[k] = min(hi, max(lo, bounds[k]))

    aligned: list[dict[str, Any]] = []
    for idx, w in enumerate(words):
        w_start = bounds[idx]
        w_end = bounds[idx + 1]
        entry: dict[str, Any] = {
            "word": w,
            "start": w_start,
            "end": w_end,
        }
        if include_peak_energy:
            peak_open = 0.0
            if len(rms_arr) > 0 and fps > 0:
                f0 = max(0, min(len(rms_arr) - 1, int(math.floor(w_start * fps))))
                f1 = max(f0 + 1, min(len(rms_arr), int(math.ceil(w_end * fps))))
                peak_open = float(np.max(rms_arr[f0:f1]))
            entry["peakEnergy"] = round(peak_open, 4)
        aligned.append(entry)
    return aligned


def _classify_viseme(
    *,
    rms: float,
    silence_thresh: float,
    mouth_open: float,
    zcr: float,
    low_ratio: float,
    mid_ratio: float,
    high_ratio: float,
    prev_rms: float,
) -> str:
    """Classify acoustic frame features into a Preston Blair viseme (X, A-H)."""
    if rms < silence_thresh:
        return "X"

    # Bilabial onset / dip (M, B, P): brief low mouth opening or rapid closure dip.
    if mouth_open < 0.20 or (mouth_open < 0.28 and prev_rms < silence_thresh * 1.1):
        return "A"

    # High-frequency fricatives / sibilants: G (F/V) vs B (S/T/K/Z).
    if high_ratio > 0.42 or zcr > 0.28:
        if high_ratio > 0.54 and mouth_open < 0.44:
            return "G"
        return "B"

    # Wide open vowel (AA, AH): high RMS energy and strong low/mid resonance.
    if mouth_open >= 0.68 and zcr < 0.18:
        return "D" if mid_ratio >= low_ratio * 0.62 else "E"

    # Low-band dominated rounded vowels (OO/W -> F, OH/ER -> E).
    if low_ratio > 0.55 and zcr < 0.15:
        return "F" if mouth_open < 0.44 else "E"

    # Mid-band bright vowels (EE, EH, AE -> C).
    if mid_ratio > 0.35 and zcr < 0.21:
        return "C"

    # Consonants vs voiced liquids.
    if zcr >= 0.16 or high_ratio > 0.24:
        return "B"
    if mouth_open >= 0.32:
        return "H"
    return "F"


def analyze_wav_visemes(
    wav_path: str | Path,
    *,
    fps: int | float = 30,
    cues: Sequence[dict[str, Any]] | None = None,
    out_json: str | Path | None = None,
) -> dict[str, Any]:
    """Analyze WAV audio frame-by-frame into Preston Blair visemes (X, A-H) and mouthOpen."""
    if fps <= 0:
        raise ValueError(f"fps must be positive, got {fps}")

    samples, sr = read_wav_mono(wav_path)
    duration = len(samples) / float(sr)
    frame_count = max(1, int(math.ceil(duration * float(fps) - 1e-9)))

    # Use >=40ms analysis window centered on each video frame for crisp spectral bands.
    win_len = max(64, int(round(max(0.040, 1.0 / float(fps)) * sr)))
    if win_len % 2 == 1:
        win_len += 1
    half_win = win_len // 2
    n_fft = max(512, 1 << (win_len - 1).bit_length())
    hann = np.hanning(win_len)
    freqs = np.fft.rfftfreq(n_fft, d=1.0 / float(sr))

    low_mask = (freqs >= 80.0) & (freqs < 650.0)
    mid_mask = (freqs >= 650.0) & (freqs < 2200.0)
    high_mask = (freqs >= 2200.0) & (freqs <= min(8000.0, sr * 0.49))

    padded = np.pad(samples, (half_win, half_win), mode="constant")
    raw_frames: list[dict[str, Any]] = []
    rms_list = np.zeros(frame_count, dtype=np.float64)

    for idx in range(frame_count):
        center = int(round(((idx + 0.5) / float(fps)) * sr)) + half_win
        start_i = max(0, center - half_win)
        end_i = start_i + win_len
        if end_i > len(padded):
            segment = np.pad(padded[start_i:], (0, end_i - len(padded)), mode="constant")
        else:
            segment = padded[start_i:end_i]

        rms = float(np.sqrt(np.mean(segment * segment)))
        rms_list[idx] = rms

        if rms > 0.005:
            signs = segment >= 0.0
            zcr = float(np.sum(signs[:-1] != signs[1:]) / max(1, len(segment) - 1))
            spec = np.abs(np.fft.rfft(segment * hann, n=n_fft)) ** 2
            e_low = float(np.sum(spec[low_mask]))
            e_mid = float(np.sum(spec[mid_mask]))
            e_high = float(np.sum(spec[high_mask]))
            e_total = e_low + e_mid + e_high + 1e-12
            low_ratio = e_low / e_total
            mid_ratio = e_mid / e_total
            high_ratio = e_high / e_total
        else:
            zcr = 0.0
            low_ratio = 0.0
            mid_ratio = 0.0
            high_ratio = 0.0

        raw_frames.append(
            {
                "frame": idx,
                "time": round(idx / float(fps), 6),
                "rms": rms,
                "zcr": zcr,
                "low": low_ratio,
                "mid": mid_ratio,
                "high": high_ratio,
            }
        )

    active = rms_list[rms_list > 0.006]
    ref_rms = float(np.percentile(active, 92)) if len(active) > 0 else 0.1
    ref_rms = max(ref_rms, 0.025)
    silence_thresh = max(0.006, ref_rms * 0.065)

    norm_cues = [dict(c) for c in (cues or [])]
    frames_out: list[dict[str, Any]] = []
    for idx, feat in enumerate(raw_frames):
        rms = feat["rms"]
        t = feat["time"]
        prev_rms = raw_frames[idx - 1]["rms"] if idx > 0 else 0.0

        active_cue_idx: int | None = None
        active_emotion = "neutral"
        active_speaker: str | None = None
        for c_i, cue in enumerate(norm_cues):
            c_start = float(cue.get("start", 0.0))
            c_end = float(cue.get("end", 0.0))
            if c_start - 0.01 <= t <= c_end + 0.01:
                active_cue_idx = c_i
                active_emotion = str(cue.get("emotion") or "neutral")
                active_speaker = cue.get("speaker")
                break

        # Gate tiny room noise outside cue windows cleanly to X.
        effective_thresh = silence_thresh * (1.45 if (norm_cues and active_cue_idx is None) else 1.0)
        if rms < effective_thresh:
            mouth_open = 0.0
            viseme = "X"
        else:
            norm_e = min(1.0, max(0.0, (rms - effective_thresh) / (ref_rms - effective_thresh + 1e-9)))
            mouth_open = round(max(0.08, min(1.0, norm_e ** 0.72)), 4)
            viseme = _classify_viseme(
                rms=rms,
                silence_thresh=effective_thresh,
                mouth_open=mouth_open,
                zcr=feat["zcr"],
                low_ratio=feat["low"],
                mid_ratio=feat["mid"],
                high_ratio=feat["high"],
                prev_rms=prev_rms,
            )

        frame_entry: dict[str, Any] = {
            "frame": idx,
            "time": t,
            "viseme": viseme,
            "mouthOpen": mouth_open,
            "rms": round(rms, 6),
            "zcr": round(feat["zcr"], 5),
            "bands": {
                "low": round(feat["low"], 4),
                "mid": round(feat["mid"], 4),
                "high": round(feat["high"], 4),
            },
            "cueIndex": active_cue_idx,
            "emotion": active_emotion,
        }
        if active_speaker is not None:
            frame_entry["speaker"] = active_speaker
        frames_out.append(frame_entry)

    aligned_cues: list[dict[str, Any]] = []
    for c_i, cue in enumerate(norm_cues):
        entry = {
            "index": c_i,
            "start": round(float(cue.get("start", 0.0)), 4),
            "end": round(float(cue.get("end", 0.0)), 4),
            "text": str(cue.get("text") or ""),
            "emotion": str(cue.get("emotion") or "neutral"),
            "words": _estimate_word_timings(cue, rms_values=rms_list, fps=float(fps)),
        }
        if cue.get("speaker") is not None:
            entry["speaker"] = cue["speaker"]
        aligned_cues.append(entry)

    payload = {
        "version": "1.0",
        "fps": fps,
        "duration": round(duration, 6),
        "sampleRate": sr,
        "frameCount": len(frames_out),
        "visemeSet": list(PRESTON_BLAIR_VISEMES),
        "frames": frames_out,
        "cues": aligned_cues,
    }

    if out_json is not None:
        out_path = Path(out_json)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    return payload


def build_captions(
    cues: Sequence[dict[str, Any]],
    duration: float,
    *,
    fps: int | float = 30,
    wav_path: str | Path | None = None,
    rms_values: Sequence[float] | np.ndarray | None = None,
    envelope_fps: float | None = None,
) -> dict[str, Any]:
    """Build normalized semantic captions JSON `{ duration, fps, cues }` with word timestamps."""
    env_arr: np.ndarray | None = None
    env_rate = float(envelope_fps or fps)
    if rms_values is not None:
        env_arr = np.asarray(rms_values, dtype=np.float64)
    elif wav_path is not None:
        wp = Path(os.fspath(wav_path))
        if wp.is_file():
            env_arr, env_rate = _compute_rms_envelope(wp)

    clean_cues: list[dict[str, Any]] = []
    prev_end = 0.0
    for raw in cues:
        text = str(raw.get("text") or "").strip()
        if not text:
            continue
        start = max(prev_end, float(raw.get("start", prev_end)))
        end = float(raw.get("end", start + 0.5))
        if end <= start:
            end = start + 0.2
        if duration > 0:
            end = min(float(duration), end)
            if end <= start:
                start = max(0.0, end - 0.1)
        q_start = round(start, 3)
        q_end = round(end, 3)
        item: dict[str, Any] = {
            "start": q_start,
            "end": q_end,
            "text": text,
            "emotion": str(raw.get("emotion") or "neutral"),
        }
        if raw.get("speaker"):
            item["speaker"] = str(raw["speaker"])

        if env_arr is not None and len(env_arr) > 0:
            item["words"] = _estimate_word_timings(
                item,
                rms_values=env_arr,
                fps=env_rate,
                include_peak_energy=False,
            )
        elif isinstance(raw.get("words"), list) and raw["words"]:
            item["words"] = _normalize_word_timings(raw["words"], q_start, q_end)
        else:
            item["words"] = _estimate_word_timings(
                item,
                rms_values=None,
                fps=float(fps),
                include_peak_energy=False,
            )

        clean_cues.append(item)
        prev_end = end

    total_dur = max(float(duration), prev_end)
    return {
        "duration": round(total_dur, 3),
        "fps": fps,
        "cues": clean_cues,
    }


def _format_srt_time(seconds: float) -> str:
    """Format seconds as SRT timestamp `HH:MM:SS,mmm`."""
    ms_total = max(0, int(round(seconds * 1000.0)))
    ms = ms_total % 1000
    s_total = ms_total // 1000
    sec = s_total % 60
    m_total = s_total // 60
    minutes = m_total % 60
    hours = m_total // 60
    return f"{hours:02d}:{minutes:02d}:{sec:02d},{ms:03d}"


def _format_vtt_time(seconds: float) -> str:
    """Format seconds as WebVTT timestamp `HH:MM:SS.mmm`."""
    ms_total = max(0, int(round(seconds * 1000.0)))
    ms = ms_total % 1000
    s_total = ms_total // 1000
    sec = s_total % 60
    m_total = s_total // 60
    minutes = m_total % 60
    hours = m_total // 60
    return f"{hours:02d}:{minutes:02d}:{sec:02d}.{ms:03d}"


def _wrap_caption_lines(text: str, width: int = 42) -> str:
    """Wrap caption text cleanly into at most 2-3 balanced lines."""
    words = text.split()
    if not words:
        return ""
    lines: list[str] = []
    cur = words[0]
    for w in words[1:]:
        if len(cur) + 1 + len(w) <= width:
            cur = f"{cur} {w}"
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return "\n".join(lines)


def write_captions(
    captions_data: dict[str, Any],
    *,
    json_path: str | Path | None = None,
    srt_path: str | Path | None = None,
    vtt_path: str | Path | None = None,
) -> dict[str, str]:
    """Write captions.json, .srt, and .vtt files and return their paths."""
    written: dict[str, str] = {}
    cues = captions_data.get("cues", [])

    if json_path is not None:
        jp = Path(json_path)
        jp.parent.mkdir(parents=True, exist_ok=True)
        jp.write_text(json.dumps(captions_data, indent=2), encoding="utf-8")
        written["json"] = str(jp)

    if srt_path is not None:
        sp = Path(srt_path)
        sp.parent.mkdir(parents=True, exist_ok=True)
        blocks: list[str] = []
        for idx, cue in enumerate(cues, start=1):
            start_s = _format_srt_time(float(cue["start"]))
            end_s = _format_srt_time(float(cue["end"]))
            body = _wrap_caption_lines(str(cue["text"]))
            blocks.append(f"{idx}\n{start_s} --> {end_s}\n{body}")
        content = ("\n\n".join(blocks) + "\n") if blocks else ""
        sp.write_text(content, encoding="utf-8")
        written["srt"] = str(sp)

    if vtt_path is not None:
        vp = Path(vtt_path)
        vp.parent.mkdir(parents=True, exist_ok=True)
        blocks = ["WEBVTT"]
        for cue in cues:
            start_v = _format_vtt_time(float(cue["start"]))
            end_v = _format_vtt_time(float(cue["end"]))
            body = _wrap_caption_lines(str(cue["text"]))
            blocks.append(f"{start_v} --> {end_v}\n{body}")
        vp.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")
        written["vtt"] = str(vp)

    return written
