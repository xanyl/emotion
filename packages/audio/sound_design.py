"""Procedural Foley SFX, mood-aware music bed generator, auto-ducking mixer, and FFmpeg mastering."""

from __future__ import annotations

import json
import math
import os
import re
from pathlib import Path
from typing import Any, Sequence

import numpy as np
from scipy.signal import butter, sosfilt

from ._utils import (
    DEFAULT_SAMPLE_RATE,
    db_to_linear,
    probe_wav_info,
    read_wav_mono,
    resample_audio,
    resolve_ffmpeg_bin,
    run_cmd,
    write_wav_pcm16,
)

SFX_NAMES: tuple[str, ...] = (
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

MUSIC_MOODS: tuple[str, ...] = (
    "ambient_pad",
    "curious_pluck",
    "upbeat_pulse",
    "calm_chords",
)

_SFX_DEFAULT_DURATIONS: dict[str, float] = {
    "whoosh": 0.55,
    "pop": 0.14,
    "tap": 0.12,
    "chalk": 0.45,
    "paper": 0.50,
    "footstep": 0.25,
    "sparkle": 0.65,
    "thud": 0.35,
    "bell": 1.20,
    "chime": 1.10,
    "riser": 1.40,
    "swoosh_hit": 0.62,
    "type_tick": 0.05,
    "boom_sub": 1.10,
    "ui_click": 0.06,
}


def _time_axis(duration: float, sample_rate: int) -> np.ndarray:
    """Create a 1D time array in seconds."""
    n = max(16, int(round(max(0.02, duration) * sample_rate)))
    return np.arange(n, dtype=np.float64) / float(sample_rate)


def _pinkish_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    """Generate approximate pink noise via 1/f spectral shaping."""
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0)
    scale = 1.0 / np.sqrt(np.maximum(freqs, 1.0 / max(n, 2)))
    scale[0] = 0.0
    pink = np.fft.irfft(spec * scale, n=n)
    peak = float(np.max(np.abs(pink))) + 1e-9
    return pink / peak


def _synth_whoosh(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a swept bandpass whoosh."""
    t = _time_axis(duration, sr)
    n = len(t)
    noise = _pinkish_noise(n, rng)
    win_len = min(512, max(64, n // 4))
    hop = max(16, win_len // 4)
    win = np.hanning(win_len)
    freqs = np.fft.rfftfreq(win_len, d=1.0 / float(sr))

    out = np.zeros(n, dtype=np.float64)
    norm = np.zeros(n, dtype=np.float64)
    for pos in range(0, max(1, n - win_len + 1), hop):
        prog = pos / max(1.0, float(n - win_len))
        center_hz = 220.0 + 2100.0 * math.sin(math.pi * prog) ** 1.2
        bw = 260.0 + 900.0 * math.sin(math.pi * prog)
        bp = np.exp(-0.5 * ((freqs - center_hz) / max(40.0, bw)) ** 2)
        frame = noise[pos : pos + win_len] * win
        filtered = np.fft.irfft(np.fft.rfft(frame) * bp, n=win_len) * win
        out[pos : pos + win_len] += filtered
        norm[pos : pos + win_len] += win * win

    mask = norm > 1e-8
    out[mask] /= norm[mask]
    env = np.sin(math.pi * np.linspace(0.0, 1.0, n, endpoint=False)) ** 1.15
    sub_swell = np.sin(2.0 * math.pi * (85.0 + 45.0 * np.sin(math.pi * t / duration)) * t) * 0.15
    return (out + sub_swell) * env


def _synth_pop(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a crisp bubbly UI/cartoon pop."""
    t = _time_axis(duration, sr)
    freq = 135.0 + 580.0 * np.exp(-t / 0.016)
    phase = 2.0 * math.pi * np.cumsum(freq) / float(sr)
    body = np.sin(phase) + 0.25 * np.sin(2.0 * phase)
    env = (1.0 - np.exp(-t / 0.0025)) * np.exp(-t / max(0.022, duration * 0.24))
    click_len = min(len(t), max(8, int(round(sr * 0.005))))
    click = np.zeros_like(t)
    click[:click_len] = rng.standard_normal(click_len) * np.linspace(0.35, 0.0, click_len)
    return body * env + click


def _synth_tap(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a short damped wood/surface tap."""
    t = _time_axis(duration, sr)
    modes = ((540.0, 1.0, 0.022), (1280.0, 0.55, 0.015), (2420.0, 0.28, 0.010))
    sig = np.zeros_like(t)
    for freq, amp, decay in modes:
        if freq < sr * 0.45:
            sig += amp * np.sin(2.0 * math.pi * freq * t) * np.exp(-t / decay)
    imp_n = min(len(t), max(8, int(round(sr * 0.006))))
    sig[:imp_n] += rng.standard_normal(imp_n) * np.linspace(0.45, 0.0, imp_n)
    return sig


def _synth_chalk(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize granular chalk-on-chalkboard friction strokes."""
    t = _time_axis(duration, sr)
    noise = rng.standard_normal(len(t))
    lo = min(1900.0, sr * 0.22)
    hi = min(5400.0, sr * 0.46)
    sos = butter(3, [lo, hi], btype="bandpass", fs=sr, output="sos")
    scrape = sosfilt(sos, noise)
    grain_mod = 0.55 + 0.45 * np.sin(2.0 * math.pi * 115.0 * t + 0.3 * np.sin(2.0 * math.pi * 19.0 * t))
    stroke_env = np.sin(math.pi * np.linspace(0.0, 1.0, len(t), endpoint=False)) ** 0.7
    stroke_env *= 0.65 + 0.35 * np.abs(np.sin(2.0 * math.pi * (2.5 / max(duration, 0.1)) * t))
    return scrape * grain_mod * stroke_env


def _synth_paper(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize crisp paper rustle / page turn."""
    t = _time_axis(duration, sr)
    noise = rng.standard_normal(len(t))
    lo = min(1500.0, sr * 0.20)
    hi = min(6800.0, sr * 0.47)
    sos = butter(2, [lo, hi], btype="bandpass", fs=sr, output="sos")
    crisp = sosfilt(sos, noise)
    crinkle = np.zeros_like(t)
    for center in np.linspace(0.15, 0.82, 5) * duration:
        width = max(0.025, duration * 0.08)
        crinkle += np.exp(-0.5 * ((t - center) / width) ** 2) * rng.uniform(0.5, 1.0)
    fade = np.sin(math.pi * np.linspace(0.0, 1.0, len(t), endpoint=False)) ** 0.5
    return crisp * crinkle * fade


def _synth_footstep(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a grounded footstep impact + floor scuff."""
    t = _time_axis(duration, sr)
    freq = 40.0 + 75.0 * np.exp(-t / 0.022)
    phase = 2.0 * math.pi * np.cumsum(freq) / float(sr)
    heel = np.sin(phase) * np.exp(-t / 0.048)
    noise = rng.standard_normal(len(t))
    sos = butter(2, [min(380.0, sr * 0.12), min(2200.0, sr * 0.42)], btype="bandpass", fs=sr, output="sos")
    scuff = sosfilt(sos, noise) * np.exp(-np.maximum(0.0, t - 0.012) / 0.035) * 0.45
    return heel + scuff


def _synth_sparkle(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize shimmering harmonic sparkle chimes."""
    t = _time_axis(duration, sr)
    notes = (1567.98, 2093.0, 2637.02, 3135.96, 4186.01, 5274.04)
    sig = np.zeros_like(t)
    step = (duration * 0.55) / len(notes)
    for idx, freq in enumerate(notes):
        if freq >= sr * 0.46:
            continue
        onset = idx * step
        dt = np.maximum(0.0, t - onset)
        active = (t >= onset).astype(np.float64)
        shimmer = 1.0 + 0.012 * np.sin(2.0 * math.pi * 11.0 * dt)
        env = active * (1.0 - np.exp(-dt / 0.004)) * np.exp(-dt / max(0.08, duration * 0.35))
        tone = np.sin(2.0 * math.pi * freq * shimmer * dt) + 0.25 * np.sin(2.0 * math.pi * freq * 1.5 * dt)
        sig += tone * env * rng.uniform(0.75, 1.0)
    return sig


def _synth_thud(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a weighty low-end impact thud."""
    t = _time_axis(duration, sr)
    freq = 36.0 + 86.0 * np.exp(-t / 0.03)
    phase = 2.0 * math.pi * np.cumsum(freq) / float(sr)
    sub = np.sin(phase) * np.exp(-t / max(0.055, duration * 0.25))
    noise = rng.standard_normal(len(t))
    sos = butter(2, min(420.0, sr * 0.2), btype="lowpass", fs=sr, output="sos")
    body = sosfilt(sos, noise) * np.exp(-t / 0.04) * 0.5
    return sub + body


def _synth_bell(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a resonant metallic bell with inharmonic partials."""
    t = _time_axis(duration, sr)
    f0 = 660.0
    partials = ((1.0, 1.0, 0.42), (2.0, 0.62, 0.32), (2.756, 0.45, 0.24), (3.88, 0.25, 0.16), (5.404, 0.14, 0.10))
    sig = np.zeros_like(t)
    for ratio, amp, decay_frac in partials:
        freq = f0 * ratio
        if freq >= sr * 0.47:
            continue
        decay = max(0.05, duration * decay_frac)
        env = (1.0 - np.exp(-t / 0.002)) * np.exp(-t / decay)
        sig += amp * np.sin(2.0 * math.pi * freq * t) * env
    strike_n = min(len(t), max(8, int(round(sr * 0.008))))
    sig[:strike_n] += rng.standard_normal(strike_n) * np.linspace(0.25, 0.0, strike_n)
    return sig


def _synth_chime(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a gentle harmonic major-9 wind chime."""
    t = _time_axis(duration, sr)
    freqs = (523.25, 659.25, 783.99, 1174.66)
    sig = np.zeros_like(t)
    for idx, freq in enumerate(freqs):
        if freq >= sr * 0.47:
            continue
        onset = idx * 0.055
        dt = np.maximum(0.0, t - onset)
        active = (t >= onset).astype(np.float64)
        env = active * (1.0 - np.exp(-dt / 0.006)) * np.exp(-dt / max(0.12, duration * 0.42))
        sig += (np.sin(2.0 * math.pi * freq * dt) + 0.18 * np.sin(2.0 * math.pi * freq * 2.0 * dt)) * env
    _ = rng
    return sig


def _synth_riser(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a cinematic tension-building pitch & filtered noise riser."""
    t = _time_axis(duration, sr)
    n = len(t)
    prog = np.linspace(0.0, 1.0, n, endpoint=False)

    # Exponential pitch glide across octaves + accelerating tension pulse.
    base_freq = 92.0 * (12.0 ** (prog ** 1.35))
    phase = 2.0 * math.pi * np.cumsum(base_freq) / float(sr)
    tone = (
        0.58 * np.sin(phase)
        + 0.30 * np.sin(2.0 * phase)
        + 0.14 * np.sin(3.0 * phase)
    )
    trem_rate = 4.0 + 16.0 * (prog ** 1.6)
    trem_phase = 2.0 * math.pi * np.cumsum(trem_rate) / float(sr)
    tone *= 0.72 + 0.28 * np.sin(trem_phase)

    # Swept bandpass pink noise layer for airy cinema lift.
    noise = _pinkish_noise(n, rng)
    win_len = min(512, max(64, n // 6))
    hop = max(16, win_len // 4)
    win = np.hanning(win_len)
    freqs = np.fft.rfftfreq(win_len, d=1.0 / float(sr))
    air = np.zeros(n, dtype=np.float64)
    norm = np.zeros(n, dtype=np.float64)
    for pos in range(0, max(1, n - win_len + 1), hop):
        p = pos / max(1.0, float(n - win_len))
        center_hz = 280.0 * (14.0 ** (p ** 1.2))
        bw = 180.0 + 1100.0 * p
        bp = np.exp(-0.5 * ((freqs - center_hz) / max(50.0, bw)) ** 2)
        frame = noise[pos : pos + win_len] * win
        air[pos : pos + win_len] += np.fft.irfft(np.fft.rfft(frame) * bp, n=win_len) * win
        norm[pos : pos + win_len] += win * win
    mask = norm > 1e-8
    air[mask] /= norm[mask]

    build_env = (prog ** 1.75) * (1.0 - np.exp(-t / 0.06))
    peak_cut = max(4, int(round(sr * 0.025)))
    if peak_cut < n:
        build_env[-peak_cut:] *= np.linspace(1.0, 0.05, peak_cut)
    return (0.65 * tone + 0.55 * air) * build_env


def _synth_swoosh_hit(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a rapid transition whoosh leading into a punchy sub impact."""
    t = _time_axis(duration, sr)
    n = len(t)
    hit_t = min(duration * 0.42, 0.26)

    # Pre-hit accelerating whoosh sweep.
    noise = _pinkish_noise(n, rng)
    win_len = min(384, max(64, n // 5))
    hop = max(16, win_len // 4)
    win = np.hanning(win_len)
    freqs = np.fft.rfftfreq(win_len, d=1.0 / float(sr))
    whoosh = np.zeros(n, dtype=np.float64)
    norm = np.zeros(n, dtype=np.float64)
    for pos in range(0, max(1, n - win_len + 1), hop):
        t_pos = pos / float(sr)
        p = min(1.0, t_pos / max(hit_t, 0.05))
        center_hz = 240.0 + 2500.0 * (p ** 1.4)
        bw = 240.0 + 950.0 * p
        bp = np.exp(-0.5 * ((freqs - center_hz) / max(50.0, bw)) ** 2)
        frame = noise[pos : pos + win_len] * win
        whoosh[pos : pos + win_len] += np.fft.irfft(np.fft.rfft(frame) * bp, n=win_len) * win
        norm[pos : pos + win_len] += win * win
    mask = norm > 1e-8
    whoosh[mask] /= norm[mask]

    whoosh_env = np.where(
        t <= hit_t,
        (t / max(hit_t, 1e-4)) ** 1.4,
        np.exp(-(t - hit_t) / 0.055),
    )

    # Sub-bass punch + transient snap at hit_t.
    dt_hit = np.maximum(0.0, t - hit_t)
    active_hit = (t >= hit_t).astype(np.float64)
    sub_freq = 38.0 + 95.0 * np.exp(-dt_hit / 0.028)
    sub_phase = 2.0 * math.pi * np.cumsum(sub_freq) / float(sr)
    sub_punch = active_hit * np.sin(sub_phase) * np.exp(-dt_hit / max(0.09, duration * 0.28))

    snap_sos = butter(2, [min(700.0, sr * 0.18), min(4200.0, sr * 0.45)], btype="bandpass", fs=sr, output="sos")
    snap = sosfilt(snap_sos, rng.standard_normal(n)) * active_hit * np.exp(-dt_hit / 0.018) * 0.45

    return 0.55 * whoosh * whoosh_env + 0.90 * sub_punch + snap


def _synth_type_tick(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a crisp mechanical keyboard / code typing click."""
    t = _time_axis(duration, sr)
    n = len(t)

    # High-passed mechanical switch transient.
    noise = rng.standard_normal(n)
    hp_hz = min(2200.0, sr * 0.30)
    hp_sos = butter(2, hp_hz, btype="highpass", fs=sr, output="sos")
    click_burst = sosfilt(hp_sos, noise) * np.exp(-t / 0.0045)

    # Keycap body resonances.
    body = (
        0.70 * np.sin(2.0 * math.pi * min(1150.0, sr * 0.42) * t) * np.exp(-t / 0.009)
        + 0.45 * np.sin(2.0 * math.pi * min(2650.0, sr * 0.45) * t) * np.exp(-t / 0.006)
    )
    return 0.75 * click_burst + 0.55 * body


def _synth_boom_sub(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a deep cinema bass impact for giant stats and hooks."""
    t = _time_axis(duration, sr)
    n = len(t)

    freq = 31.0 + 78.0 * np.exp(-t / 0.045)
    phase = 2.0 * math.pi * np.cumsum(freq) / float(sr)
    # Include soft harmonic saturation so sub impact reads clearly on laptop speakers.
    sub_core = np.sin(phase) + 0.28 * np.sin(2.0 * phase) * np.exp(-t / 0.14)
    sub_sat = np.tanh(sub_core * 1.45) / math.tanh(1.45)
    sub_env = (1.0 - np.exp(-t / 0.003)) * np.exp(-t / max(0.24, duration * 0.36))

    noise = rng.standard_normal(n)
    lp_sos = butter(2, min(320.0, sr * 0.18), btype="lowpass", fs=sr, output="sos")
    impact_body = sosfilt(lp_sos, noise) * np.exp(-t / 0.035) * 0.42
    return sub_sat * sub_env + impact_body


def _synth_ui_click(duration: float, sr: int, rng: np.random.Generator) -> np.ndarray:
    """Synthesize a clean modern UI pop/click."""
    t = _time_axis(duration, sr)
    freq = 540.0 + 760.0 * np.exp(-t / 0.008)
    phase = 2.0 * math.pi * np.cumsum(freq) / float(sr)
    tone = np.sin(phase) + 0.22 * np.sin(2.0 * phase)
    env = (1.0 - np.exp(-t / 0.0015)) * np.exp(-t / max(0.014, duration * 0.28))

    imp_n = min(len(t), max(6, int(round(sr * 0.003))))
    tick = np.zeros_like(t)
    tick[:imp_n] = rng.standard_normal(imp_n) * np.linspace(0.30, 0.0, imp_n)
    return tone * env + tick


_SFX_SYNTHS = {
    "whoosh": _synth_whoosh,
    "pop": _synth_pop,
    "tap": _synth_tap,
    "chalk": _synth_chalk,
    "paper": _synth_paper,
    "footstep": _synth_footstep,
    "sparkle": _synth_sparkle,
    "thud": _synth_thud,
    "bell": _synth_bell,
    "chime": _synth_chime,
    "riser": _synth_riser,
    "swoosh_hit": _synth_swoosh_hit,
    "type_tick": _synth_type_tick,
    "boom_sub": _synth_boom_sub,
    "ui_click": _synth_ui_click,
}


def synthesize_sfx(
    name: str,
    *,
    duration: float | None = None,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    intensity: float = 1.0,
    seed: int = 0,
) -> np.ndarray:
    """Synthesize a named procedural Foley/SFX clip purely with NumPy/SciPy."""
    key = (name or "").strip().lower()
    fn = _SFX_SYNTHS.get(key)
    if fn is None:
        raise ValueError(f"Unknown SFX '{name}'. Available: {SFX_NAMES}")

    dur = float(duration) if duration is not None else _SFX_DEFAULT_DURATIONS[key]
    rng = np.random.default_rng(seed)
    raw = fn(dur, sample_rate, rng)

    # Smooth micro-fade at tail to guarantee click-free termination.
    fade_n = min(len(raw) // 6, max(8, int(round(sample_rate * 0.015))))
    if fade_n > 0:
        raw[-fade_n:] *= np.linspace(1.0, 0.0, fade_n)

    peak = float(np.max(np.abs(raw))) + 1e-9
    gain = float(np.clip(0.82 * intensity, 0.05, 0.98))
    return ((raw / peak) * gain).astype(np.float64)


def save_sfx(
    name: str,
    out_wav: str | Path,
    *,
    duration: float | None = None,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    intensity: float = 1.0,
    seed: int = 0,
) -> Path:
    """Synthesize a procedural SFX clip and write it as a PCM16 WAV file."""
    samples = synthesize_sfx(
        name,
        duration=duration,
        sample_rate=sample_rate,
        intensity=intensity,
        seed=seed,
    )
    return write_wav_pcm16(out_wav, samples, sample_rate)


def mood_for_emotion(emotion: str | None = None) -> str:
    """Map a narration emotion to an appropriate procedural music bed mood."""
    key = (emotion or "neutral").strip().lower()
    mapping = {
        "happy": "upbeat_pulse",
        "excited": "upbeat_pulse",
        "angry": "upbeat_pulse",
        "curious": "curious_pluck",
        "surprised": "curious_pluck",
        "thinking": "curious_pluck",
        "skeptical": "curious_pluck",
        "sad": "ambient_pad",
        "worried": "ambient_pad",
        "dramatic": "ambient_pad",
        "whisper": "ambient_pad",
        "warm": "calm_chords",
        "neutral": "calm_chords",
    }
    return mapping.get(key, "calm_chords")


def compute_beat_grid(
    duration: float,
    *,
    bpm: float = 110.0,
    scene_beats: Sequence[float] | None = None,
) -> dict[str, Any]:
    """Compute beat and bar/scene-change timestamps over a track duration."""
    dur = max(0.25, float(duration))
    safe_bpm = float(np.clip(bpm, 45.0, 200.0))
    beat_dt = 60.0 / safe_bpm

    beat_times: list[float] = []
    t = 0.0
    while t < dur - 1e-4:
        beat_times.append(round(t, 4))
        t += beat_dt

    if scene_beats:
        cleaned = sorted({round(max(0.0, min(dur, float(b))), 4) for b in scene_beats if float(b) < dur})
        bar_times = cleaned if cleaned and cleaned[0] == 0.0 else [0.0, *cleaned]
    else:
        bar_times = [beat_times[i] for i in range(0, len(beat_times), 4)] or [0.0]

    return {
        "duration": round(dur, 4),
        "bpm": safe_bpm,
        "beat_interval": round(beat_dt, 4),
        "beat_times": beat_times,
        "bar_times": bar_times,
    }


def _chord_segments(bar_times: Sequence[float], duration: float) -> list[tuple[float, float, int]]:
    """Build contiguous (start, end, chord_index) intervals aligned to bar/scene boundaries."""
    bounds = sorted({max(0.0, min(duration, float(b))) for b in bar_times if float(b) < duration})
    if not bounds or bounds[0] > 0.0:
        bounds.insert(0, 0.0)
    bounds.append(duration)
    return [(bounds[i], bounds[i + 1], i) for i in range(len(bounds) - 1) if bounds[i + 1] > bounds[i]]


def _render_pad_tone(freqs: Sequence[float], t: np.ndarray, lfo_rate: float = 0.25) -> np.ndarray:
    """Render warm detuned chord pad over local time array t."""
    sig = np.zeros_like(t)
    for freq in freqs:
        for detune in (-0.003, 0.0, 0.003):
            f = freq * (1.0 + detune)
            sig += np.sin(2.0 * math.pi * f * t) + 0.28 * np.sin(2.0 * math.pi * 2.0 * f * t)
    lfo = 0.78 + 0.22 * np.sin(2.0 * math.pi * lfo_rate * t)
    return (sig / max(1.0, len(freqs) * 2.5)) * lfo


def _render_pluck_note(freq: float, dur: float, sr: int) -> np.ndarray:
    """Render a damped harmonic plucked string/marimba note."""
    n = max(16, int(round(dur * sr)))
    t = np.arange(n, dtype=np.float64) / float(sr)
    sig = (
        np.sin(2.0 * math.pi * freq * t)
        + 0.42 * np.sin(2.0 * math.pi * 2.0 * freq * t) * np.exp(-t / 0.09)
        + 0.16 * np.sin(2.0 * math.pi * 3.0 * freq * t) * np.exp(-t / 0.045)
    )
    env = (1.0 - np.exp(-t / 0.004)) * np.exp(-t / max(0.07, dur * 0.42))
    return sig * env


def synthesize_music_bed(
    mood: str = "ambient_pad",
    *,
    duration: float = 10.0,
    bpm: float = 110.0,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    scene_beats: Sequence[float] | None = None,
    seed: int = 0,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Synthesize a procedural mood-aware music bed synced to beat/scene intervals."""
    key = (mood or "ambient_pad").strip().lower()
    if key not in MUSIC_MOODS:
        raise ValueError(f"Unknown music mood '{mood}'. Available: {MUSIC_MOODS}")

    grid = compute_beat_grid(duration, bpm=bpm, scene_beats=scene_beats)
    n_total = max(16, int(round(grid["duration"] * sample_rate)))
    audio = np.zeros(n_total, dtype=np.float64)
    rng = np.random.default_rng(seed)
    segments = _chord_segments(grid["bar_times"], grid["duration"])

    if key == "ambient_pad":
        chords = (
            (174.61, 220.00, 261.63, 329.63),  # Fmaj7
            (164.81, 196.00, 246.94, 293.66),  # Em7
            (146.83, 174.61, 220.00, 261.63),  # Dm7
            (130.81, 164.81, 196.00, 246.94),  # Cmaj7
        )
        for s_t, e_t, c_idx in segments:
            s_i = int(round(s_t * sample_rate))
            e_i = min(n_total, int(round(e_t * sample_rate)))
            if e_i <= s_i:
                continue
            t_loc = np.arange(e_i - s_i, dtype=np.float64) / float(sample_rate)
            pad = _render_pad_tone(chords[c_idx % len(chords)], t_loc, lfo_rate=0.22)
            xfade = min(len(t_loc) // 3, max(16, int(round(sample_rate * 0.18))))
            env = np.ones_like(t_loc)
            env[:xfade] = np.sin(np.linspace(0.0, math.pi * 0.5, xfade))
            env[-xfade:] = np.sin(np.linspace(math.pi * 0.5, 0.0, xfade))
            audio[s_i:e_i] += pad * env

        sos = butter(2, min(1450.0, sample_rate * 0.42), btype="lowpass", fs=sample_rate, output="sos")
        audio = sosfilt(sos, audio)

    elif key == "curious_pluck":
        scales = (
            (261.63, 293.66, 329.63, 369.99, 392.00, 440.00, 493.88, 587.33),
            (293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25, 739.99),
        )
        beat_dt = grid["beat_interval"]
        sub_dt = beat_dt * 0.5
        t_cur = 0.0
        step_idx = 0
        while t_cur < grid["duration"] - 0.02:
            seg_idx = next((idx for s_t, e_t, idx in segments if s_t <= t_cur < e_t), 0)
            scale = scales[seg_idx % len(scales)]
            note_hz = scale[(step_idx * 2 + seg_idx) % len(scale)]
            accent = 1.0 if step_idx % 2 == 0 else 0.72
            pluck = _render_pluck_note(note_hz, min(0.45, beat_dt * 1.1), sample_rate) * accent * 0.48
            s_i = int(round(t_cur * sample_rate))
            e_i = min(n_total, s_i + len(pluck))
            if e_i > s_i:
                audio[s_i:e_i] += pluck[: e_i - s_i]
            if step_idx % 2 == 0:
                bass = _render_pluck_note(scale[0] * 0.5, min(0.5, beat_dt * 1.2), sample_rate) * 0.36
                eb_i = min(n_total, s_i + len(bass))
                audio[s_i:eb_i] += bass[: eb_i - s_i]
            t_cur += sub_dt
            step_idx += 1

    elif key == "upbeat_pulse":
        bass_roots = (130.81, 196.00, 220.00, 174.61)  # C3, G3, A3, F3
        beat_dt = grid["beat_interval"]
        t_all = np.arange(n_total, dtype=np.float64) / float(sample_rate)
        # Sidechain-pumped bass & bright chord stabs locked to beat_times.
        for b_idx, bt in enumerate(grid["beat_times"]):
            seg_idx = next((idx for s_t, e_t, idx in segments if s_t <= bt < e_t), 0)
            root = bass_roots[seg_idx % len(bass_roots)] * 0.5
            s_i = int(round(bt * sample_rate))
            kick_note = _render_pluck_note(root, min(0.35, beat_dt * 0.9), sample_rate) * 0.60
            e_i = min(n_total, s_i + len(kick_note))
            if e_i > s_i:
                audio[s_i:e_i] += kick_note[: e_i - s_i]

            # Warm stab on beat 1 & 3, crisp hat tick on off-beat.
            if b_idx % 2 == 0:
                for ratio in (2.0, 2.5, 3.0):
                    stab = _render_pluck_note(root * ratio, min(0.28, beat_dt * 0.75), sample_rate) * 0.22
                    es_i = min(n_total, s_i + len(stab))
                    audio[s_i:es_i] += stab[: es_i - s_i]

            hat_t = bt + beat_dt * 0.5
            if hat_t < grid["duration"] - 0.02:
                hs_i = int(round(hat_t * sample_rate))
                hat_n = min(n_total - hs_i, max(16, int(round(sample_rate * 0.045))))
                if hat_n > 8:
                    hat = rng.standard_normal(hat_n)
                    hp = butter(2, min(4200.0, sample_rate * 0.35), btype="highpass", fs=sample_rate, output="sos")
                    hat = sosfilt(hp, hat) * np.exp(-np.arange(hat_n) / (sample_rate * 0.012)) * 0.14
                    audio[hs_i : hs_i + hat_n] += hat
        _ = t_all

    else:  # calm_chords
        chords = (
            (130.81, 164.81, 196.00, 246.94, 293.66),  # Cmaj9
            (110.00, 164.81, 196.00, 246.94, 261.63),  # Am9
            (174.61, 220.00, 261.63, 329.63),          # Fmaj7
            (196.00, 246.94, 293.66, 329.63),          # G6
        )
        for s_t, e_t, c_idx in segments:
            s_i = int(round(s_t * sample_rate))
            e_i = min(n_total, int(round(e_t * sample_rate)))
            if e_i <= s_i:
                continue
            t_loc = np.arange(e_i - s_i, dtype=np.float64) / float(sample_rate)
            chord_sig = np.zeros_like(t_loc)
            for freq in chords[c_idx % len(chords)]:
                chord_sig += (
                    np.sin(2.0 * math.pi * freq * t_loc)
                    + 0.22 * np.sin(2.0 * math.pi * 2.0 * freq * t_loc) * np.exp(-t_loc / 0.25)
                )
            chord_sig /= len(chords[c_idx % len(chords)])
            env = (1.0 - np.exp(-t_loc / 0.018)) * np.exp(-t_loc / max(1.2, (e_t - s_t) * 1.3))
            fade = min(len(t_loc) // 4, max(16, int(round(sample_rate * 0.06))))
            env[-fade:] *= np.linspace(1.0, 0.0, fade)
            audio[s_i:e_i] += chord_sig * env

    fade_out = min(n_total // 4, max(32, int(round(sample_rate * 0.25))))
    audio[-fade_out:] *= np.linspace(1.0, 0.0, fade_out)
    fade_in = min(n_total // 8, max(16, int(round(sample_rate * 0.04))))
    audio[:fade_in] *= np.linspace(0.0, 1.0, fade_in)

    peak = float(np.max(np.abs(audio))) + 1e-9
    audio = (audio / peak) * 0.45
    return audio.astype(np.float64), grid


def generate_music_bed(
    mood: str = "ambient_pad",
    *,
    duration: float = 10.0,
    bpm: float = 110.0,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    scene_beats: Sequence[float] | None = None,
    seed: int = 0,
) -> np.ndarray:
    """Convenience helper returning only the synthesized music bed waveform."""
    audio, _ = synthesize_music_bed(
        mood=mood,
        duration=duration,
        bpm=bpm,
        sample_rate=sample_rate,
        scene_beats=scene_beats,
        seed=seed,
    )
    return audio


def _load_audio_input(source: str | Path | np.ndarray, sample_rate: int) -> np.ndarray:
    """Load audio from path or ndarray and resample to target sample_rate."""
    if isinstance(source, (str, Path)):
        arr, sr = read_wav_mono(source)
        return resample_audio(arr, sr, sample_rate)
    return np.asarray(source, dtype=np.float64)


def _compute_ducking_curve(
    narration: np.ndarray,
    sample_rate: int,
    *,
    duck_db: float = -10.0,
    threshold: float = 0.015,
) -> np.ndarray:
    """Compute smooth music ducking multiplier from narration energy envelope."""
    n = len(narration)
    if n == 0:
        return np.ones(0, dtype=np.float64)

    win = max(8, int(round(sample_rate * 0.025)))
    abs_sig = np.abs(narration)
    sq = np.convolve(abs_sig * abs_sig, np.ones(win) / float(win), mode="same")
    rms_env = np.sqrt(np.maximum(0.0, sq))

    # Fast attack (~25ms), smooth release (~280ms) envelope follower.
    att = math.exp(-1.0 / max(1.0, sample_rate * 0.025))
    rel = math.exp(-1.0 / max(1.0, sample_rate * 0.280))
    smooth = np.empty(n, dtype=np.float64)
    val = 0.0
    for i in range(n):
        x = rms_env[i]
        coeff = att if x > val else rel
        val = coeff * val + (1.0 - coeff) * x
        smooth[i] = val

    activity = np.clip((smooth - threshold) / max(threshold * 2.5, 0.04), 0.0, 1.0)
    duck_lin = db_to_linear(duck_db)
    return 1.0 - activity * (1.0 - duck_lin)


def mix_tracks(
    *,
    narration: str | Path | np.ndarray | None = None,
    music: str | Path | np.ndarray | None = None,
    sfx_events: Sequence[dict[str, Any]] | None = None,
    duration: float | None = None,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    narration_gain_db: float = 0.0,
    music_gain_db: float = -12.0,
    duck_db: float = -10.0,
    sfx_gain_db: float = -3.0,
) -> np.ndarray:
    """Mix narration, auto-ducked music bed, and timestamped SFX into one WAV array."""
    narr_arr = _load_audio_input(narration, sample_rate) if narration is not None else np.zeros(0, dtype=np.float64)
    music_arr = _load_audio_input(music, sample_rate) if music is not None else np.zeros(0, dtype=np.float64)

    prepared_sfx: list[tuple[int, np.ndarray]] = []
    max_sfx_len = 0
    for idx, ev in enumerate(sfx_events or []):
        start_s = max(0.0, float(ev.get("time", 0.0)))
        start_i = int(round(start_s * sample_rate))
        ev_gain = db_to_linear(sfx_gain_db + float(ev.get("gain_db", ev.get("gainDb", 0.0))))
        if ev.get("path"):
            sfx_wave = _load_audio_input(ev["path"], sample_rate)
        else:
            sfx_name = str(ev.get("name") or "pop")
            sfx_wave = synthesize_sfx(
                sfx_name,
                duration=ev.get("duration"),
                sample_rate=sample_rate,
                intensity=float(ev.get("intensity", 1.0)),
                seed=int(ev.get("seed", idx)),
            )
        sfx_scaled = sfx_wave * ev_gain
        prepared_sfx.append((start_i, sfx_scaled))
        max_sfx_len = max(max_sfx_len, start_i + len(sfx_scaled))

    min_len = max(len(narr_arr), len(music_arr), max_sfx_len, 16)
    total_len = max(min_len, int(round(float(duration) * sample_rate))) if duration is not None else min_len

    out = np.zeros(total_len, dtype=np.float64)
    narr_full = np.zeros(total_len, dtype=np.float64)
    if len(narr_arr) > 0:
        n_copy = min(total_len, len(narr_arr))
        narr_full[:n_copy] = narr_arr[:n_copy] * db_to_linear(narration_gain_db)
        out += narr_full

    if len(music_arr) > 0:
        music_full = np.zeros(total_len, dtype=np.float64)
        m_copy = min(total_len, len(music_arr))
        music_full[:m_copy] = music_arr[:m_copy] * db_to_linear(music_gain_db)
        if len(narr_arr) > 0:
            duck_curve = _compute_ducking_curve(narr_full, sample_rate, duck_db=duck_db)
            music_full *= duck_curve
        out += music_full

    for start_i, sfx_wave in prepared_sfx:
        if start_i >= total_len:
            continue
        end_i = min(total_len, start_i + len(sfx_wave))
        out[start_i:end_i] += sfx_wave[: end_i - start_i]

    peak = float(np.max(np.abs(out)))
    if peak > 0.96:
        out = np.tanh(out * (0.95 / peak) * 1.15) / math.tanh(1.15)
    return np.clip(out, -0.98, 0.98).astype(np.float64)


def measure_ebur128(audio_path: str | Path) -> dict[str, Any]:
    """Measure Integrated LUFS, LRA, and True Peak dBTP via FFmpeg ebur128."""
    ffmpeg_bin = resolve_ffmpeg_bin()
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg binary not found on PATH or via imageio-ffmpeg")

    audio_file = Path(os.fspath(audio_path))
    proc = run_cmd(
        [
            ffmpeg_bin,
            "-hide_banner",
            "-i",
            str(audio_file),
            "-af",
            "ebur128=peak=true",
            "-f",
            "null",
            "-",
        ]
    )
    stderr = proc.stderr or ""
    summary_idx = stderr.rfind("Summary:")
    summary = stderr[summary_idx:] if summary_idx != -1 else stderr

    def _extract(pattern: str, default: float = -70.0) -> float:
        m = re.search(pattern, summary)
        if not m:
            return default
        try:
            return float(m.group(1))
        except ValueError:
            return default

    integrated_lufs = _extract(r"Integrated loudness:\s*\n\s*I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS")
    threshold_lufs = _extract(r"Integrated loudness:[\s\S]*?Threshold:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS")
    lra_lu = _extract(r"Loudness range:\s*\n\s*LRA:\s*([-+]?\d+(?:\.\d+)?)\s*LU", default=0.0)
    true_peak_dbtp = _extract(r"True peak:\s*\n\s*Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dBFS")

    return {
        "integrated_lufs": integrated_lufs,
        "threshold_lufs": threshold_lufs,
        "lra_lu": lra_lu,
        "true_peak_dbtp": true_peak_dbtp,
        "passes_true_peak": true_peak_dbtp <= -1.0,
    }


def _parse_loudnorm_json(stderr: str) -> dict[str, Any]:
    """Extract the loudnorm JSON block from FFmpeg stderr."""
    matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", stderr, flags=re.DOTALL)
    if not matches:
        raise RuntimeError(f"Failed to parse loudnorm JSON stats from FFmpeg output: {stderr[-400:]}")
    return json.loads(matches[-1])


def master_loudnorm(
    input_wav: str | Path,
    output_wav: str | Path,
    *,
    target_i: float = -16.0,
    target_tp: float = -1.5,
    target_lra: float = 11.0,
    sample_rate: int | None = None,
    channels: int | None = None,
) -> dict[str, Any]:
    """Master audio to target LUFS & True Peak via 2-pass FFmpeg loudnorm and verify with ebur128."""
    ffmpeg_bin = resolve_ffmpeg_bin()
    if not ffmpeg_bin:
        raise RuntimeError("ffmpeg binary not found on PATH or via imageio-ffmpeg")

    src = Path(os.fspath(input_wav))
    dst = Path(os.fspath(output_wav))
    dst.parent.mkdir(parents=True, exist_ok=True)

    if sample_rate is None or channels is None:
        if src.suffix.lower() == ".wav":
            info = probe_wav_info(src)
            sample_rate = sample_rate or int(info["sample_rate"])
            channels = channels or int(info["channels"])
        else:
            sample_rate = sample_rate or DEFAULT_SAMPLE_RATE
            channels = channels or 1

    pass1 = run_cmd(
        [
            ffmpeg_bin,
            "-hide_banner",
            "-y",
            "-i",
            str(src),
            "-af",
            f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}:print_format=json",
            "-f",
            "null",
            "-",
        ]
    )
    stats = _parse_loudnorm_json(pass1.stderr or "")
    input_i_raw = str(stats.get("input_i", "-inf")).strip()

    try:
        input_i_val = float(input_i_raw)
    except ValueError:
        input_i_val = -math.inf

    codec_args = ["-c:a", "pcm_s16le"] if dst.suffix.lower() == ".wav" else []
    if not math.isfinite(input_i_val) or input_i_val <= -65.0:
        # Pure silence or near-silent input: copy cleanly at target format.
        run_cmd(
            [
                ffmpeg_bin,
                "-hide_banner",
                "-y",
                "-i",
                str(src),
                "-ar",
                str(sample_rate),
                "-ac",
                str(channels),
                *codec_args,
                str(dst),
            ]
        )
        final_stats = stats
    else:
        af_pass2 = (
            f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}"
            f":measured_I={stats['input_i']}"
            f":measured_TP={stats['input_tp']}"
            f":measured_LRA={stats['input_lra']}"
            f":measured_thresh={stats['input_thresh']}"
            f":offset={stats['target_offset']}"
            f":linear=true:print_format=json"
        )
        pass2 = run_cmd(
            [
                ffmpeg_bin,
                "-hide_banner",
                "-y",
                "-i",
                str(src),
                "-af",
                af_pass2,
                "-ar",
                str(sample_rate),
                "-ac",
                str(channels),
                *codec_args,
                str(dst),
            ]
        )
        final_stats = _parse_loudnorm_json(pass2.stderr or "")

    ebur128 = measure_ebur128(dst)
    return {
        "output_path": str(dst),
        "target_i": target_i,
        "target_tp": target_tp,
        "loudnorm_stats": final_stats,
        "ebur128": ebur128,
    }
