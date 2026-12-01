"""Human emotion prosody engine for expressive multi-speaker voiceovers."""

from __future__ import annotations

import math
import re
from dataclasses import asdict, dataclass
from typing import Any

import numpy as np
from scipy.signal import butter, resample_poly, sosfilt


@dataclass(frozen=True)
class EmotionProfile:
    """Acoustic and timing modulation parameters for a speech emotion."""

    name: str
    kokoro_speed: float
    piper_length_scale: float
    piper_noise_scale: float
    piper_noise_w_scale: float
    say_rate_mult: float
    pitch_semitones: float
    pitch_contour_semitones: float
    sentence_pause: float
    clause_pause: float
    warmth_db: float
    presence_db: float
    air_db: float
    breath_level: float
    whisper_mix: float
    gain_db: float

    def to_dict(self) -> dict[str, Any]:
        """Serialize emotion profile parameters to a JSON-friendly dictionary."""
        return asdict(self)


EMOTION_PROFILES: dict[str, EmotionProfile] = {
    "neutral": EmotionProfile(
        name="neutral",
        kokoro_speed=1.00,
        piper_length_scale=1.00,
        piper_noise_scale=0.667,
        piper_noise_w_scale=0.80,
        say_rate_mult=1.00,
        pitch_semitones=0.0,
        pitch_contour_semitones=0.0,
        sentence_pause=0.25,
        clause_pause=0.10,
        warmth_db=0.5,
        presence_db=0.5,
        air_db=0.0,
        breath_level=0.04,
        whisper_mix=0.0,
        gain_db=0.0,
    ),
    "happy": EmotionProfile(
        name="happy",
        kokoro_speed=1.06,
        piper_length_scale=0.94,
        piper_noise_scale=0.76,
        piper_noise_w_scale=0.88,
        say_rate_mult=1.07,
        pitch_semitones=0.9,
        pitch_contour_semitones=0.8,
        sentence_pause=0.20,
        clause_pause=0.08,
        warmth_db=0.0,
        presence_db=2.2,
        air_db=1.8,
        breath_level=0.08,
        whisper_mix=0.0,
        gain_db=0.5,
    ),
    "excited": EmotionProfile(
        name="excited",
        kokoro_speed=1.13,
        piper_length_scale=0.88,
        piper_noise_scale=0.84,
        piper_noise_w_scale=0.95,
        say_rate_mult=1.14,
        pitch_semitones=1.6,
        pitch_contour_semitones=1.4,
        sentence_pause=0.16,
        clause_pause=0.07,
        warmth_db=-0.5,
        presence_db=3.2,
        air_db=2.5,
        breath_level=0.12,
        whisper_mix=0.0,
        gain_db=1.0,
    ),
    "warm": EmotionProfile(
        name="warm",
        kokoro_speed=0.96,
        piper_length_scale=1.04,
        piper_noise_scale=0.62,
        piper_noise_w_scale=0.78,
        say_rate_mult=0.96,
        pitch_semitones=-0.4,
        pitch_contour_semitones=0.3,
        sentence_pause=0.28,
        clause_pause=0.12,
        warmth_db=3.0,
        presence_db=1.2,
        air_db=1.0,
        breath_level=0.09,
        whisper_mix=0.0,
        gain_db=0.0,
    ),
    "curious": EmotionProfile(
        name="curious",
        kokoro_speed=1.02,
        piper_length_scale=0.98,
        piper_noise_scale=0.74,
        piper_noise_w_scale=0.90,
        say_rate_mult=1.03,
        pitch_semitones=0.5,
        pitch_contour_semitones=1.9,
        sentence_pause=0.24,
        clause_pause=0.11,
        warmth_db=0.0,
        presence_db=2.0,
        air_db=1.5,
        breath_level=0.07,
        whisper_mix=0.0,
        gain_db=0.2,
    ),
    "sad": EmotionProfile(
        name="sad",
        kokoro_speed=0.86,
        piper_length_scale=1.16,
        piper_noise_scale=0.52,
        piper_noise_w_scale=0.70,
        say_rate_mult=0.86,
        pitch_semitones=-1.6,
        pitch_contour_semitones=-1.4,
        sentence_pause=0.38,
        clause_pause=0.16,
        warmth_db=2.5,
        presence_db=-1.5,
        air_db=-2.0,
        breath_level=0.14,
        whisper_mix=0.0,
        gain_db=-1.5,
    ),
    "angry": EmotionProfile(
        name="angry",
        kokoro_speed=1.09,
        piper_length_scale=0.91,
        piper_noise_scale=0.82,
        piper_noise_w_scale=0.90,
        say_rate_mult=1.09,
        pitch_semitones=0.7,
        pitch_contour_semitones=-0.9,
        sentence_pause=0.18,
        clause_pause=0.08,
        warmth_db=1.5,
        presence_db=4.0,
        air_db=1.2,
        breath_level=0.11,
        whisper_mix=0.0,
        gain_db=1.2,
    ),
    "dramatic": EmotionProfile(
        name="dramatic",
        kokoro_speed=0.89,
        piper_length_scale=1.12,
        piper_noise_scale=0.70,
        piper_noise_w_scale=0.82,
        say_rate_mult=0.90,
        pitch_semitones=-1.2,
        pitch_contour_semitones=-0.8,
        sentence_pause=0.42,
        clause_pause=0.18,
        warmth_db=3.5,
        presence_db=2.6,
        air_db=0.5,
        breath_level=0.13,
        whisper_mix=0.0,
        gain_db=0.6,
    ),
    "surprised": EmotionProfile(
        name="surprised",
        kokoro_speed=1.08,
        piper_length_scale=0.92,
        piper_noise_scale=0.80,
        piper_noise_w_scale=0.94,
        say_rate_mult=1.08,
        pitch_semitones=2.0,
        pitch_contour_semitones=1.6,
        sentence_pause=0.22,
        clause_pause=0.10,
        warmth_db=-0.8,
        presence_db=2.8,
        air_db=2.4,
        breath_level=0.15,
        whisper_mix=0.0,
        gain_db=0.8,
    ),
    "skeptical": EmotionProfile(
        name="skeptical",
        kokoro_speed=0.94,
        piper_length_scale=1.06,
        piper_noise_scale=0.64,
        piper_noise_w_scale=0.84,
        say_rate_mult=0.95,
        pitch_semitones=-0.3,
        pitch_contour_semitones=1.2,
        sentence_pause=0.30,
        clause_pause=0.14,
        warmth_db=1.0,
        presence_db=1.6,
        air_db=0.4,
        breath_level=0.06,
        whisper_mix=0.0,
        gain_db=-0.2,
    ),
    "whisper": EmotionProfile(
        name="whisper",
        kokoro_speed=0.91,
        piper_length_scale=1.09,
        piper_noise_scale=0.58,
        piper_noise_w_scale=0.74,
        say_rate_mult=0.92,
        pitch_semitones=0.0,
        pitch_contour_semitones=0.2,
        sentence_pause=0.32,
        clause_pause=0.14,
        warmth_db=-3.5,
        presence_db=2.5,
        air_db=4.5,
        breath_level=0.18,
        whisper_mix=0.42,
        gain_db=-3.5,
    ),
    "thinking": EmotionProfile(
        name="thinking",
        kokoro_speed=0.93,
        piper_length_scale=1.07,
        piper_noise_scale=0.62,
        piper_noise_w_scale=0.82,
        say_rate_mult=0.93,
        pitch_semitones=-0.2,
        pitch_contour_semitones=0.9,
        sentence_pause=0.34,
        clause_pause=0.15,
        warmth_db=1.2,
        presence_db=0.8,
        air_db=0.2,
        breath_level=0.08,
        whisper_mix=0.0,
        gain_db=-0.5,
    ),
    "worried": EmotionProfile(
        name="worried",
        kokoro_speed=0.95,
        piper_length_scale=1.05,
        piper_noise_scale=0.72,
        piper_noise_w_scale=0.88,
        say_rate_mult=0.95,
        pitch_semitones=0.6,
        pitch_contour_semitones=1.1,
        sentence_pause=0.30,
        clause_pause=0.14,
        warmth_db=0.4,
        presence_db=1.0,
        air_db=0.6,
        breath_level=0.12,
        whisper_mix=0.0,
        gain_db=-0.8,
    ),
}

SUPPORTED_EMOTIONS: tuple[str, ...] = tuple(EMOTION_PROFILES.keys())


def get_emotion_profile(emotion: str | None = None) -> EmotionProfile:
    """Look up an EmotionProfile by name, defaulting cleanly to neutral."""
    key = (emotion or "neutral").strip().lower()
    aliases = {
        "joy": "happy",
        "cheerful": "happy",
        "enthusiastic": "excited",
        "calm": "warm",
        "tender": "warm",
        "inquisitive": "curious",
        "melancholy": "sad",
        "serious": "dramatic",
        "intense": "dramatic",
        "soft": "whisper",
        "secretive": "whisper",
    }
    resolved = aliases.get(key, key)
    return EMOTION_PROFILES.get(resolved, EMOTION_PROFILES["neutral"])


def prepare_phrased_text(text: str, emotion: str = "neutral") -> str:
    """Normalize text phrasing subtly for natural TTS cadence without changing words."""
    clean = re.sub(r"\s+", " ", (text or "").strip())
    if not clean:
        return ""
    profile = get_emotion_profile(emotion)
    if profile.name in {"dramatic", "thinking", "sad"} and " — " in clean:
        clean = clean.replace(" — ", "... ")
    if profile.name == "curious" and not clean.endswith(("?", "!", ".")):
        clean = f"{clean}?"
    return clean


def _peaking_biquad_sos(freq: float, gain_db: float, q: float, sample_rate: int) -> np.ndarray | None:
    """Design a second-order peaking EQ biquad in SOS format."""
    if abs(gain_db) < 0.05 or freq <= 10.0 or freq >= sample_rate * 0.48:
        return None
    a = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq / float(sample_rate)
    alpha = math.sin(w0) / (2.0 * q)
    cos_w0 = math.cos(w0)
    b0 = 1.0 + alpha * a
    b1 = -2.0 * cos_w0
    b2 = 1.0 - alpha * a
    a0 = 1.0 + alpha / a
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha / a
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


def _high_shelf_sos(freq: float, gain_db: float, slope: float, sample_rate: int) -> np.ndarray | None:
    """Design a second-order high-shelf EQ biquad in SOS format."""
    if abs(gain_db) < 0.05 or freq <= 10.0 or freq >= sample_rate * 0.48:
        return None
    a = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * math.pi * freq / float(sample_rate)
    cos_w0 = math.cos(w0)
    sin_w0 = math.sin(w0)
    alpha = (sin_w0 / 2.0) * math.sqrt((a + 1.0 / a) * (1.0 / slope - 1.0) + 2.0)
    two_sqrt_a_alpha = 2.0 * math.sqrt(a) * alpha
    b0 = a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha)
    b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0)
    b2 = a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha)
    a0 = (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha
    a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cos_w0)
    a2 = (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha
    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


def pitch_shift_contour(
    samples: np.ndarray,
    sample_rate: int,
    base_semitones: float = 0.0,
    contour_semitones: float = 0.0,
) -> np.ndarray:
    """Shift pitch smoothly across an utterance while preserving total duration."""
    y = np.asarray(samples, dtype=np.float64)
    n = len(y)
    if n < 64 or (abs(base_semitones) < 0.05 and abs(contour_semitones) < 0.05):
        return y.copy()

    n_fft = 1024 if sample_rate >= 16000 else 512
    hop_a = n_fft // 4
    win = np.hanning(n_fft)

    pad = n_fft
    y_pad = np.pad(y, (pad, pad), mode="constant")
    num_in_frames = 1 + (len(y_pad) - n_fft) // hop_a

    frames = np.lib.stride_tricks.sliding_window_view(y_pad, n_fft)[::hop_a][:num_in_frames]
    stft = np.fft.rfft(frames * win[None, :], axis=1)
    mags = np.abs(stft)
    phases = np.angle(stft)

    bins = stft.shape[1]
    omega = 2.0 * math.pi * np.arange(bins, dtype=np.float64) / float(n_fft)
    expected_adv = omega * hop_a

    # Walk input position at 1/ratio(pos) per fixed output hop, then warp back to N samples.
    in_pos = 0.0
    out_frames: list[np.ndarray] = []
    out_in_positions: list[float] = []
    phase_acc = phases[0].copy()

    def local_ratio(pos_frame: float) -> float:
        sample_idx = pos_frame * hop_a - pad
        progress = float(np.clip(sample_idx / max(1.0, float(n - 1)), 0.0, 1.0))
        # Smooth ease-in curve so phrase inflection swells naturally toward clause end.
        arc = math.sin(progress * math.pi * 0.5) ** 1.4
        semi = float(np.clip(base_semitones + contour_semitones * arc, -6.0, 6.0))
        return 2.0 ** (semi / 12.0)

    while in_pos < num_in_frames - 1.001:
        idx0 = int(math.floor(in_pos))
        frac = in_pos - idx0
        idx1 = min(idx0 + 1, num_in_frames - 1)

        mag = (1.0 - frac) * mags[idx0] + frac * mags[idx1]
        dphi = phases[idx1] - phases[idx0] - expected_adv
        dphi = (dphi + math.pi) % (2.0 * math.pi) - math.pi
        true_freq = expected_adv + dphi

        spec = mag * np.exp(1j * phase_acc)
        grain = np.fft.irfft(spec, n=n_fft) * win
        out_frames.append(grain)
        out_in_positions.append(in_pos * hop_a)

        phase_acc += true_freq
        step = 1.0 / local_ratio(in_pos)
        in_pos += max(0.35, min(2.0, step))

    if len(out_frames) < 2:
        return y.copy()

    out_len = (len(out_frames) - 1) * hop_a + n_fft
    stretched = np.zeros(out_len, dtype=np.float64)
    norm_env = np.zeros(out_len, dtype=np.float64)
    win_sq = win * win
    for k, grain in enumerate(out_frames):
        s = k * hop_a
        stretched[s : s + n_fft] += grain
        norm_env[s : s + n_fft] += win_sq

    mask = norm_env > 1e-8
    stretched[mask] /= norm_env[mask]

    # Map each target sample index back through the inverse of out_in_positions -> output sample index.
    out_sample_coords = np.arange(len(out_in_positions), dtype=np.float64) * hop_a + n_fft * 0.5
    in_sample_coords = np.asarray(out_in_positions, dtype=np.float64) + n_fft * 0.5
    target_in_coords = np.arange(n, dtype=np.float64) + pad

    stretched_2x = resample_poly(stretched, 2, 1)
    warp_positions = np.interp(target_in_coords, in_sample_coords, out_sample_coords) * 2.0
    x_grid = np.arange(len(stretched_2x), dtype=np.float64)
    shifted = np.interp(warp_positions, x_grid, stretched_2x)
    return shifted.astype(np.float64)


def synthesize_breath_in(
    duration: float = 0.12,
    sample_rate: int = 24000,
    level: float = 0.08,
    seed: int = 0,
) -> np.ndarray:
    """Synthesize a soft, natural inhaled breath transient."""
    n = max(16, int(round(duration * sample_rate)))
    rng = np.random.default_rng(seed)
    noise = rng.standard_normal(n)

    low_cut = min(420.0, sample_rate * 0.15)
    high_cut = min(3400.0, sample_rate * 0.42)
    sos = butter(2, [low_cut, high_cut], btype="bandpass", fs=sample_rate, output="sos")
    shaped = sosfilt(sos, noise)

    t = np.linspace(0.0, 1.0, n, endpoint=False)
    env = np.sin(math.pi * t) ** 1.6 * (1.0 - 0.35 * t)
    breath = shaped * env
    peak = float(np.max(np.abs(breath))) + 1e-9
    return (breath / peak) * float(np.clip(level, 0.0, 0.35))


def apply_prosody_eq(
    samples: np.ndarray,
    sample_rate: int,
    profile: EmotionProfile,
    *,
    seed: int = 0,
) -> np.ndarray:
    """Apply formant-friendly warmth, presence, air EQ, and optional whisper texture."""
    y = np.asarray(samples, dtype=np.float64).copy()
    if y.size < 16:
        return y

    hp_cut = 160.0 if profile.whisper_mix > 0.0 else 72.0
    if hp_cut < sample_rate * 0.45:
        hp_sos = butter(2, hp_cut, btype="highpass", fs=sample_rate, output="sos")
        y = sosfilt(hp_sos, y)

    for sos in (
        _peaking_biquad_sos(235.0, profile.warmth_db, 0.9, sample_rate),
        _peaking_biquad_sos(3100.0, profile.presence_db, 1.1, sample_rate),
        _high_shelf_sos(6200.0, profile.air_db, 0.7, sample_rate),
    ):
        if sos is not None:
            y = sosfilt(sos, y)

    if profile.whisper_mix > 0.0:
        rng = np.random.default_rng(seed + 17)
        abs_env = np.abs(y)
        win_len = max(8, int(round(sample_rate * 0.015)))
        kernel = np.ones(win_len, dtype=np.float64) / float(win_len)
        smooth_env = np.convolve(abs_env, kernel, mode="same")
        whisper_noise = rng.standard_normal(len(y))
        bp_low = min(750.0, sample_rate * 0.2)
        bp_high = min(5600.0, sample_rate * 0.45)
        bp_sos = butter(2, [bp_low, bp_high], btype="bandpass", fs=sample_rate, output="sos")
        asp = sosfilt(bp_sos, whisper_noise)
        asp_rms = float(np.sqrt(np.mean(asp * asp))) + 1e-9
        asp = (asp / asp_rms) * smooth_env * 1.35
        y = (1.0 - profile.whisper_mix) * y + profile.whisper_mix * asp

    gain = 10.0 ** (profile.gain_db / 20.0)
    y *= gain
    # Gentle soft knee to preserve expressive peaks without digital clipping.
    peak = float(np.max(np.abs(y)))
    if peak > 0.92:
        y = np.tanh(y * (0.92 / peak) * 1.15) / math.tanh(1.15)
    return y.astype(np.float64)


def apply_emotion_prosody(
    samples: np.ndarray,
    sample_rate: int,
    emotion: str = "neutral",
    *,
    add_breath: bool = True,
    seed: int = 0,
) -> np.ndarray:
    """Apply full prosody conditioning (pitch contour, EQ, breath-in) to a speech waveform."""
    profile = get_emotion_profile(emotion)
    y = np.asarray(samples, dtype=np.float64)
    if y.size == 0:
        return y

    in_rms = float(np.sqrt(np.mean(y * y)))
    shifted = pitch_shift_contour(
        y,
        sample_rate,
        base_semitones=profile.pitch_semitones,
        contour_semitones=profile.pitch_contour_semitones,
    )
    conditioned = apply_prosody_eq(shifted, sample_rate, profile, seed=seed)

    if in_rms > 1e-5:
        out_rms = float(np.sqrt(np.mean(conditioned * conditioned))) + 1e-9
        target_rms = in_rms * (10.0 ** (profile.gain_db / 20.0))
        conditioned *= min(2.2, target_rms / out_rms)

    if add_breath and profile.breath_level >= 0.05:
        breath_dur = 0.11 if profile.name != "sad" else 0.15
        breath = synthesize_breath_in(
            duration=breath_dur,
            sample_rate=sample_rate,
            level=min(0.14, profile.breath_level * 0.55),
            seed=seed + 101,
        )
        # Blend breath subtly into leading silence or prepend with tiny gap.
        lead_samples = min(len(breath), max(0, _leading_silence_samples(conditioned, sample_rate)))
        if lead_samples >= len(breath) // 2:
            conditioned[: len(breath)] += breath[: len(conditioned)]
        else:
            gap = np.zeros(int(round(sample_rate * 0.025)), dtype=np.float64)
            conditioned = np.concatenate([breath, gap, conditioned])

    return np.clip(conditioned, -0.98, 0.98)


def _leading_silence_samples(samples: np.ndarray, sample_rate: int) -> int:
    """Count initial low-energy samples below speech onset threshold."""
    peak = float(np.max(np.abs(samples)))
    if peak <= 1e-6:
        return len(samples)
    thresh = max(0.004, peak * 0.04)
    idx = np.flatnonzero(np.abs(samples) > thresh)
    if len(idx) == 0:
        return len(samples)
    return int(idx[0])
