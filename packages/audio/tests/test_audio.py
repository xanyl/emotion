"""Comprehensive unit and integration tests for packages.audio."""

from __future__ import annotations

import json
import math
import re
import subprocess
import sys
import types
import wave
from pathlib import Path

import numpy as np
import pytest

from packages.audio import (
    EMOTION_PROFILES,
    MUSIC_MOODS,
    PRESTON_BLAIR_VISEMES,
    SFX_NAMES,
    SPEAKER_CASTS,
    TTS_CASCADE,
    analyze_wav_visemes,
    apply_emotion_prosody,
    build_captions,
    build_narration_track,
    get_emotion_profile,
    master_loudnorm,
    measure_ebur128,
    mix_tracks,
    parse_kokoro_blend,
    read_wav_mono,
    resolve_ffmpeg_bin,
    resolve_speaker_cast,
    save_sfx,
    synthesize_music_bed,
    synthesize_sfx,
    synthesize_speech,
    write_captions,
    write_wav_pcm16,
)
from packages.audio.cli import main as cli_main


def _make_harmonic_voice_carrier(duration: float = 1.2, sr: int = 24000, f0: float = 170.0) -> np.ndarray:
    """Create a speech-like harmonic test signal for deterministic prosody verification."""
    n = int(round(duration * sr))
    t = np.arange(n, dtype=np.float64) / float(sr)
    sig = np.zeros(n, dtype=np.float64)
    for h in range(1, 10):
        sig += (1.0 / (h ** 1.1)) * np.sin(2.0 * math.pi * f0 * h * t)
    env = np.sin(math.pi * np.linspace(0.0, 1.0, n, endpoint=False)) ** 0.4
    return (sig / np.max(np.abs(sig))) * env * 0.45


def test_tts_synthetic_and_auto_wav_creation(tmp_path: Path) -> None:
    synth_wav = tmp_path / "synth.wav"
    res = synthesize_speech(
        "Hello world! Welcome to eMotion video studio.",
        synth_wav,
        speaker="nova",
        emotion="excited",
        backend="synthetic",
    )
    assert synth_wav.is_file()
    assert res.backend == "synthetic"
    assert res.duration > 0.5
    samples, sr = read_wav_mono(synth_wav)
    assert sr == 24000
    assert len(samples) > sr // 2
    assert float(np.sqrt(np.mean(samples * samples))) > 0.02

    auto_wav = tmp_path / "auto.wav"
    auto_res = synthesize_speech(
        "Testing offline voice cascade.",
        auto_wav,
        speaker="atlas",
        emotion="warm",
        backend="auto",
    )
    assert auto_wav.is_file()
    assert auto_res.backend in set(TTS_CASCADE)
    assert auto_res.duration > 0.4


def test_tts_cascade_fallback(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Force external backends unavailable -> must fall back cleanly to synthetic.
    monkeypatch.setattr("packages.audio.tts_lipsync._synthesize_kokoro", lambda *a, **kw: (_ for _ in ()).throw(FileNotFoundError("no kokoro")))
    monkeypatch.setattr("packages.audio.tts_lipsync._synthesize_piper", lambda *a, **kw: (_ for _ in ()).throw(FileNotFoundError("no piper")))
    monkeypatch.setattr("packages.audio.tts_lipsync._synthesize_say", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("no say")))
    monkeypatch.setattr("packages.audio.tts_lipsync._synthesize_powershell", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("no powershell")))
    monkeypatch.setattr("packages.audio.tts_lipsync._synthesize_espeak", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("no espeak")))

    fallback_wav = tmp_path / "fallback.wav"
    res = synthesize_speech("Offline CI fallback works.", fallback_wav, backend="auto")
    assert res.backend == "synthetic"
    assert fallback_wav.is_file()


def test_windows_powershell_sapi_tts_mock(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert "powershell" in TTS_CASCADE
    monkeypatch.setattr("packages.audio.tts_lipsync.sys.platform", "win32")
    monkeypatch.setattr("packages.audio.tts_lipsync._synthesize_kokoro", lambda *a, **kw: (_ for _ in ()).throw(FileNotFoundError("no kokoro")))
    monkeypatch.setattr("packages.audio.tts_lipsync._synthesize_piper", lambda *a, **kw: (_ for _ in ()).throw(FileNotFoundError("no piper")))
    monkeypatch.setattr(
        "packages.audio.tts_lipsync.which_bin",
        lambda name: r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" if "powershell" in name else None,
    )

    captured_calls: list[dict[str, object]] = []

    def fake_run_cmd(cmd: list[str], *, input_text: str | None = None, timeout: float = 120.0, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
        _ = (input_text, timeout)
        assert env is not None
        txt = Path(env["EMOTION_SAPI_TXT"]).read_text(encoding="utf-8")
        wav_out = Path(env["EMOTION_SAPI_WAV"])
        write_wav_pcm16(wav_out, _make_harmonic_voice_carrier(0.45, 22050), 22050)
        captured_calls.append({"cmd": cmd, "txt": txt, "rate": env["EMOTION_SAPI_RATE"], "voices": env["EMOTION_SAPI_VOICES"]})
        return subprocess.CompletedProcess(cmd, 0, stdout="Microsoft David Desktop\n", stderr="")

    monkeypatch.setattr("packages.audio.tts_lipsync.run_cmd", fake_run_cmd)

    win_wav = tmp_path / "win_auto.wav"
    res = synthesize_speech("Testing \"Windows 11\" SAPI — zero models!", win_wav, speaker="atlas", emotion="excited", backend="auto")
    assert win_wav.is_file()
    assert res.backend == "powershell"
    assert res.voice == "Microsoft David Desktop"
    assert "David" in str(captured_calls[-1]["voices"])
    assert "Testing \"Windows 11\" SAPI" in str(captured_calls[-1]["txt"])

    sapi_wav = tmp_path / "win_sapi_alias.wav"
    res_alias = synthesize_speech("Direct SAPI alias check.", sapi_wav, speaker="nova", backend="sapi")
    assert res_alias.backend == "powershell"
    assert "Zira" in str(captured_calls[-1]["voices"])


def test_mocked_kokoro_and_piper_synthesis(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Verify voice blend parsing & mocked Kokoro invocation without network download.
    blend = parse_kokoro_blend("af_heart:0.65,af_bella:0.35")
    assert len(blend) == 2
    assert pytest.approx(sum(w for _, w in blend), rel=1e-6) == 1.0

    k_model = tmp_path / "kokoro-v1.0.onnx"
    k_voices = tmp_path / "voices-v1.0.bin"
    k_model.write_bytes(b"mock-onnx")
    k_voices.write_bytes(b"mock-voices")

    captured: dict[str, object] = {}

    class DummyKokoro:
        def __init__(self, mp: str, vp: str) -> None:
            captured["paths"] = (mp, vp)

        def get_voices(self) -> list[str]:
            return ["af_heart", "af_bella"]

        def get_voice_style(self, name: str) -> np.ndarray:
            return np.full(256, 1.0 if name == "af_heart" else 2.0, dtype=np.float32)

        def create(self, text: str, voice: object, speed: float = 1.0, **kwargs: object) -> tuple[np.ndarray, int]:
            captured["speed"] = speed
            captured["voice_vec"] = voice
            captured["kwargs"] = kwargs
            return _make_harmonic_voice_carrier(0.6, 24000).astype(np.float32), 24000

    dummy_mod = types.ModuleType("kokoro_onnx")
    dummy_mod.Kokoro = DummyKokoro  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "kokoro_onnx", dummy_mod)
    monkeypatch.setattr("packages.audio.tts_lipsync._KOKORO_CACHE", {})

    kokoro_wav = tmp_path / "kokoro_mock.wav"
    k_res = synthesize_speech(
        "Hello expressive world!",
        kokoro_wav,
        speaker="nova",
        emotion="excited",
        backend="kokoro",
        kokoro_model=k_model,
        kokoro_voices=k_voices,
    )
    assert kokoro_wav.is_file()
    assert k_res.backend == "kokoro"
    assert ":" in k_res.voice
    assert captured["speed"] == pytest.approx(get_emotion_profile("excited").kokoro_speed, rel=1e-4)
    # Blended style for nova ("af_heart:0.70,af_bella:0.30") = 0.7 * 1.0 + 0.3 * 2.0 = 1.3
    assert float(np.mean(captured["voice_vec"])) == pytest.approx(1.3, rel=1e-4)  # type: ignore[arg-type]

    # Verify mocked Piper ONNX path with SynthesisConfig length_scale/noise_scale/noise_w_scale.
    p_model = tmp_path / "en_US-lessac-medium.onnx"
    p_cfg = tmp_path / "en_US-lessac-medium.onnx.json"
    p_model.write_bytes(b"mock-piper")
    p_cfg.write_text("{}", encoding="utf-8")

    piper_captured: dict[str, object] = {}

    class DummySynCfg:
        def __init__(self, **kwargs: object) -> None:
            piper_captured["syn_cfg"] = kwargs

    class DummyPiperVoice:
        @classmethod
        def load(cls, path: str, config_path: str | None = None, **kwargs: object) -> "DummyPiperVoice":
            piper_captured["load"] = (path, config_path)
            return cls()

        def synthesize_wav(self, text: str, wf: wave.Wave_write, syn_config: object = None) -> None:
            pcm = (_make_harmonic_voice_carrier(0.5, 22050) * 32767).astype(np.int16)
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(22050)
            wf.writeframes(pcm.tobytes())

    piper_mod = types.ModuleType("piper")
    piper_mod.PiperVoice = DummyPiperVoice  # type: ignore[attr-defined]
    piper_cfg_mod = types.ModuleType("piper.config")
    piper_cfg_mod.SynthesisConfig = DummySynCfg  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "piper", piper_mod)
    monkeypatch.setitem(sys.modules, "piper.config", piper_cfg_mod)
    monkeypatch.setattr("packages.audio.tts_lipsync._PIPER_CACHE", {})

    piper_wav = tmp_path / "piper_mock.wav"
    p_res = synthesize_speech(
        "Piper fallback test.",
        piper_wav,
        speaker="narrator",
        emotion="sad",
        backend="piper",
        piper_model=p_model,
    )
    assert piper_wav.is_file()
    assert p_res.backend == "piper"
    assert piper_captured["syn_cfg"]["length_scale"] == pytest.approx(  # type: ignore[index]
        get_emotion_profile("sad").piper_length_scale, rel=1e-4
    )


def test_multi_speaker_casting_and_emotion_prosody_curves(tmp_path: Path) -> None:
    assert {"nova", "atlas", "narrator", "sage", "spark"}.issubset(SPEAKER_CASTS.keys())
    for emo in ("neutral", "happy", "excited", "warm", "curious", "sad", "angry", "dramatic", "surprised", "skeptical", "whisper"):
        assert emo in EMOTION_PROFILES

    # Check distinct prosody curves on identical harmonic speech carrier.
    sr = 24000
    carrier = _make_harmonic_voice_carrier(1.0, sr, f0=165.0)
    excited = apply_emotion_prosody(carrier, sr, "excited", add_breath=False, seed=1)
    sad = apply_emotion_prosody(carrier, sr, "sad", add_breath=False, seed=1)
    whisper = apply_emotion_prosody(carrier, sr, "whisper", add_breath=False, seed=1)

    assert len(excited) == len(carrier)
    assert len(sad) == len(carrier)
    assert np.all(np.isfinite(whisper))

    def _spectral_centroid(sig: np.ndarray) -> float:
        mag = np.abs(np.fft.rfft(sig * np.hanning(len(sig))))
        freqs = np.fft.rfftfreq(len(sig), d=1.0 / sr)
        return float(np.sum(freqs * mag) / (np.sum(mag) + 1e-9))

    # Excited has brighter presence + higher pitch shift than sad; whisper shifts energy upward.
    assert _spectral_centroid(excited) > _spectral_centroid(sad)
    assert _spectral_centroid(whisper) > _spectral_centroid(sad)
    assert get_emotion_profile("excited").kokoro_speed > get_emotion_profile("sad").kokoro_speed
    assert get_emotion_profile("curious").pitch_contour_semitones > get_emotion_profile("sad").pitch_contour_semitones

    # Multi-speaker dialogue track assembly.
    dialogue_wav = tmp_path / "dialogue.wav"
    track = build_narration_track(
        [
            {"speaker": "nova", "emotion": "excited", "text": "Look how smooth this motion feels!"},
            {"speaker": "atlas", "emotion": "curious", "text": "Wait, how does the lip sync match every syllable?"},
            {"speaker": "sage", "emotion": "dramatic", "text": "Pure offline physics and signal analysis."},
        ],
        dialogue_wav,
        backend="synthetic",
    )
    assert dialogue_wav.is_file()
    assert len(track.cues) == 3
    assert [c["speaker"] for c in track.cues] == ["nova", "atlas", "sage"]
    assert track.cues[0]["end"] < track.cues[1]["start"] < track.cues[2]["end"]


def test_lipsync_visemes_silence_and_speech_fps(tmp_path: Path) -> None:
    sr = 24000
    silent_wav = tmp_path / "silence.wav"
    write_wav_pcm16(silent_wav, np.zeros(sr, dtype=np.float64), sr)
    silent_vis = analyze_wav_visemes(silent_wav, fps=30)
    assert silent_vis["frameCount"] == 30
    assert all(f["viseme"] == "X" and f["mouthOpen"] == 0.0 for f in silent_vis["frames"])

    # Speech surrounded by explicit silence -> X on silence, active visemes on speech.
    speech_wav = tmp_path / "speech.wav"
    synthesize_speech(
        "Oh wow, five bright balloons pop softly.",
        speech_wav,
        speaker="nova",
        emotion="happy",
        backend="synthetic",
    )
    raw, _ = read_wav_mono(speech_wav)
    pad = np.zeros(int(sr * 0.5), dtype=np.float64)
    padded_wav = tmp_path / "padded_speech.wav"
    write_wav_pcm16(padded_wav, np.concatenate([pad, raw, pad]), sr)

    cues = [{"start": 0.5, "end": 0.5 + len(raw) / sr, "text": "Oh wow, five bright balloons pop softly.", "emotion": "happy"}]
    for fps in (24, 30, 60):
        vis_path = tmp_path / f"visemes_{fps}.json"
        vis = analyze_wav_visemes(padded_wav, fps=fps, cues=cues, out_json=vis_path)
        assert vis_path.is_file()
        frames = vis["frames"]
        expected_frames = math.ceil((len(raw) + 2 * len(pad)) / sr * fps - 1e-9)
        assert len(frames) == expected_frames
        # Early silent frames must be X.
        assert all(f["viseme"] == "X" for f in frames[: int(fps * 0.35)])
        # Trailing silent frames must return to X.
        assert all(f["viseme"] == "X" for f in frames[-int(fps * 0.35) :])
        # Active speech frames must contain varied Preston Blair visemes.
        active_visemes = {f["viseme"] for f in frames if f["viseme"] != "X"}
        assert len(active_visemes) >= 3
        assert active_visemes.issubset(set(PRESTON_BLAIR_VISEMES) - {"X"})
        assert all(0.0 <= f["mouthOpen"] <= 1.0 for f in frames)
        assert len(vis["cues"][0]["words"]) >= 5


def _assert_monotonic_words(cue: dict[str, object]) -> None:
    words = cue["words"]  # type: ignore[index]
    assert isinstance(words, list)
    expected_tokens = str(cue["text"]).split()  # type: ignore[index]
    assert [w["word"] for w in words] == expected_tokens
    c_start = float(cue["start"])  # type: ignore[index, arg-type]
    c_end = float(cue["end"])  # type: ignore[index, arg-type]
    prev_end = c_start
    for w in words:
        assert set(w.keys()) == {"word", "start", "end"}
        ws = float(w["start"])
        we = float(w["end"])
        assert ws >= c_start - 1e-6
        assert we <= c_end + 1e-6
        assert ws >= prev_end - 1e-6
        assert we > ws
        prev_end = we


def test_semantic_captions_json_srt_vtt(tmp_path: Path) -> None:
    cues = [
        {"start": 0.1, "end": 1.45, "text": "Welcome to eMotion Studio.", "emotion": "happy"},
        {"start": 1.65, "end": 3.4, "text": "Every frame is synced offline with zero paid APIs.", "emotion": "curious"},
    ]
    cap_data = build_captions(cues, duration=3.6, fps=30)
    assert cap_data["duration"] == 3.6
    assert cap_data["fps"] == 30
    assert len(cap_data["cues"]) == 2
    assert set(cap_data["cues"][0].keys()) == {"start", "end", "text", "emotion", "words"}
    for cue in cap_data["cues"]:
        _assert_monotonic_words(cue)

    written = write_captions(
        cap_data,
        json_path=tmp_path / "captions.json",
        srt_path=tmp_path / "captions.srt",
        vtt_path=tmp_path / "captions.vtt",
    )
    loaded = json.loads(Path(written["json"]).read_text(encoding="utf-8"))
    assert loaded == cap_data

    srt_text = Path(written["srt"]).read_text(encoding="utf-8")
    assert re.search(r"^1\n00:00:00,100 --> 00:00:01,450\nWelcome to eMotion Studio\.", srt_text, re.MULTILINE)
    assert "2\n00:00:01,650 --> 00:00:03,400\n" in srt_text

    vtt_text = Path(written["vtt"]).read_text(encoding="utf-8")
    assert vtt_text.startswith("WEBVTT\n\n")
    assert "00:00:00.100 --> 00:00:01.450\n" in vtt_text
    assert "00:00:01.650 --> 00:00:03.400\n" in vtt_text


def test_word_timestamps_energy_envelope_alignment(tmp_path: Path) -> None:
    sr = 24000
    # Cue spans [0.0, 2.0] with silence for first 0.7s and strong speech energy in [0.7s, 2.0s].
    audio = np.zeros(sr * 2, dtype=np.float64)
    audio[int(sr * 0.7) :] = _make_harmonic_voice_carrier(1.3, sr, f0=175.0)
    wav_path = tmp_path / "energy_cue.wav"
    write_wav_pcm16(wav_path, audio, sr)

    cues = [{"start": 0.0, "end": 2.0, "text": "one two three four", "emotion": "neutral"}]
    uniform_caps = build_captions(cues, duration=2.0, fps=30)
    energy_caps = build_captions(cues, duration=2.0, fps=30, wav_path=wav_path)

    _assert_monotonic_words(uniform_caps["cues"][0])
    _assert_monotonic_words(energy_caps["cues"][0])

    # Leading silence makes the first word run longer before hitting high speech energy.
    u_first_end = uniform_caps["cues"][0]["words"][0]["end"]
    e_first_end = energy_caps["cues"][0]["words"][0]["end"]
    assert e_first_end > u_first_end + 0.15


def test_procedural_sfx_music_autoduck_and_loudnorm(tmp_path: Path) -> None:
    sr = 24000
    sfx_waves: dict[str, np.ndarray] = {}
    for name in SFX_NAMES:
        arr = synthesize_sfx(name, sample_rate=sr, seed=7)
        assert len(arr) > 500
        assert np.all(np.isfinite(arr))
        assert float(np.sqrt(np.mean(arr * arr))) > 0.01
        sfx_waves[name] = arr

    sfx_wav = tmp_path / "whoosh.wav"
    save_sfx("whoosh", sfx_wav, sample_rate=sr)
    assert sfx_wav.is_file()

    # Verify thud has lower frequency dominance than sparkle.
    freqs_t = np.fft.rfftfreq(len(sfx_waves["thud"]), 1.0 / sr)
    mag_t = np.abs(np.fft.rfft(sfx_waves["thud"]))
    centroid_thud = float(np.sum(freqs_t * mag_t) / (np.sum(mag_t) + 1e-9))

    freqs_s = np.fft.rfftfreq(len(sfx_waves["sparkle"]), 1.0 / sr)
    mag_s = np.abs(np.fft.rfft(sfx_waves["sparkle"]))
    centroid_sparkle = float(np.sum(freqs_s * mag_s) / (np.sum(mag_s) + 1e-9))
    assert centroid_thud < 500.0 < centroid_sparkle

    # Verify all 4 music moods synced to scene beats.
    for mood in MUSIC_MOODS:
        bed, grid = synthesize_music_bed(mood=mood, duration=4.0, bpm=120.0, sample_rate=sr, scene_beats=[0.0, 2.0])
        assert len(bed) == sr * 4
        assert np.all(np.isfinite(bed))
        assert float(np.sqrt(np.mean(bed * bed))) > 0.02
        assert grid["bar_times"] == [0.0, 2.0]

    # Auto-ducking check: constant music bed mixed with intermittent narration must duck during speech.
    music_const = np.full(sr * 4, 0.25, dtype=np.float64) * np.sin(2.0 * math.pi * 220.0 * np.arange(sr * 4) / sr)
    narr = np.zeros(sr * 4, dtype=np.float64)
    narr[sr * 1 : sr * 2] = _make_harmonic_voice_carrier(1.0, sr, f0=180.0)
    mixed_music_only = mix_tracks(narration=np.zeros_like(narr), music=music_const, sample_rate=sr, music_gain_db=0.0)
    mixed_with_speech = mix_tracks(narration=narr, music=music_const, sample_rate=sr, music_gain_db=0.0, duck_db=-12.0)

    # Subtract speech to inspect music level during [1.2s..1.8s] vs [2.8s..3.5s].
    residual_music = mixed_with_speech - narr
    rms_during_speech = float(np.sqrt(np.mean(residual_music[int(sr * 1.2) : int(sr * 1.8)] ** 2)))
    rms_during_pause = float(np.sqrt(np.mean(residual_music[int(sr * 2.8) : int(sr * 3.5)] ** 2)))
    assert rms_during_speech < rms_during_pause * 0.5
    assert float(np.sqrt(np.mean(mixed_music_only ** 2))) > 0.05

    # Full mix with SFX + FFmpeg loudnorm (-16 LUFS, -1.5 dBTP) & ebur128 verification.
    full_mix = mix_tracks(
        narration=narr,
        music=synthesize_music_bed("curious_pluck", duration=4.0, sample_rate=sr)[0],
        sfx_events=[{"name": "whoosh", "time": 0.2}, {"name": "pop", "time": 2.4}],
        duration=4.0,
        sample_rate=sr,
    )
    raw_mix_wav = tmp_path / "raw_mix.wav"
    mastered_wav = tmp_path / "mastered_mix.wav"
    write_wav_pcm16(raw_mix_wav, full_mix, sr)

    res = master_loudnorm(raw_mix_wav, mastered_wav, target_i=-16.0, target_tp=-1.5)
    assert mastered_wav.is_file()
    ebur = res["ebur128"]
    assert -18.5 <= ebur["integrated_lufs"] <= -13.5
    assert ebur["true_peak_dbtp"] <= -1.0
    assert ebur["passes_true_peak"] is True
    ebur_direct = measure_ebur128(mastered_wav)
    assert ebur_direct["integrated_lufs"] == pytest.approx(ebur["integrated_lufs"], abs=0.2)


def test_youtube_retention_sfx_and_ffmpeg_resolution(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    sr = 24000
    retention_sfx = ("riser", "swoosh_hit", "type_tick", "boom_sub", "ui_click")
    waves: dict[str, np.ndarray] = {}
    for name in retention_sfx:
        assert name in SFX_NAMES
        arr = synthesize_sfx(name, sample_rate=sr, seed=11)
        assert len(arr) > 500
        assert np.all(np.isfinite(arr))
        assert float(np.sqrt(np.mean(arr * arr))) > 0.01
        waves[name] = arr

    def _centroid(sig: np.ndarray) -> float:
        freqs = np.fft.rfftfreq(len(sig), 1.0 / sr)
        mag = np.abs(np.fft.rfft(sig))
        return float(np.sum(freqs * mag) / (np.sum(mag) + 1e-9))

    # boom_sub must be strongly sub-bass compared to crisp type_tick & ui_click.
    assert _centroid(waves["boom_sub"]) < 320.0 < _centroid(waves["ui_click"]) < _centroid(waves["type_tick"])

    # riser must grow in energy from its first third to its final third.
    riser = waves["riser"]
    third = len(riser) // 3
    rms_early = float(np.sqrt(np.mean(riser[:third] ** 2)))
    rms_late = float(np.sqrt(np.mean(riser[-third:] ** 2)))
    assert rms_late > rms_early * 2.5

    # Verify imageio-ffmpeg fallback resolution when system ffmpeg is missing from PATH.
    fake_ffmpeg = tmp_path / "ffmpeg.exe"
    fake_ffmpeg.write_bytes(b"mock-ffmpeg")
    monkeypatch.setattr("packages.audio._utils.which_bin", lambda name: None)
    monkeypatch.delenv("FFMPEG_PATH", raising=False)
    monkeypatch.delenv("IMAGEIO_FFMPEG_EXE", raising=False)
    dummy_imageio = types.ModuleType("imageio_ffmpeg")
    dummy_imageio.get_ffmpeg_exe = lambda: str(fake_ffmpeg)  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "imageio_ffmpeg", dummy_imageio)
    assert resolve_ffmpeg_bin() == str(fake_ffmpeg)


def test_cli_build_and_single_shot_subcommands(tmp_path: Path) -> None:
    manifest = {
        "fps": 30,
        "backend": "synthetic",
        "music": {"mood": "curious_pluck", "bpm": 116, "gainDb": -14, "duckDb": -10},
        "scenes": [
            {
                "speaker": "nova",
                "emotion": "excited",
                "text": "Welcome! Today we animate characters completely offline.",
                "sfx": [{"name": "whoosh", "time": 0.05}],
            },
            {
                "speaker": "atlas",
                "emotion": "curious",
                "text": "And how does the sound design mix cleanly?",
                "sfx": [{"name": "pop", "time": 0.1}],
            },
        ],
    }
    manifest_path = tmp_path / "manifest.json"
    manifest_path.write_text(json.dumps(manifest), encoding="utf-8")
    out_dir = tmp_path / "out"

    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "packages.audio.cli",
            "build",
            "--manifest",
            str(manifest_path),
            "--out",
            str(out_dir),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr

    for fname in ("narration.wav", "mix.wav", "visemes.json", "captions.json", "captions.srt", "captions.vtt", "audio-report.json"):
        assert (out_dir / fname).is_file(), f"Missing {fname}"

    vis = json.loads((out_dir / "visemes.json").read_text(encoding="utf-8"))
    caps = json.loads((out_dir / "captions.json").read_text(encoding="utf-8"))
    report = json.loads((out_dir / "audio-report.json").read_text(encoding="utf-8"))
    assert vis["fps"] == 30
    assert len(caps["cues"]) == 2
    for cue in caps["cues"]:
        _assert_monotonic_words(cue)
    assert -18.5 <= report["mastering"]["ebur128"]["integrated_lufs"] <= -13.5
    assert report["mastering"]["ebur128"]["true_peak_dbtp"] <= -1.0

    # Exercise single-shot CLI helpers cleanly.
    shot_wav = tmp_path / "shot.wav"
    assert cli_main(["tts", "--text", "Quick test.", "--out", str(shot_wav), "--backend", "synthetic", "--visemes", str(tmp_path / "shot_vis.json")]) == 0
    assert cli_main(["sfx", "--name", "chime", "--out", str(tmp_path / "chime.wav")]) == 0
    assert cli_main(["sfx", "--name", "boom_sub", "--out", str(tmp_path / "boom_sub.wav")]) == 0
    assert cli_main(["music", "--mood", "ambient_pad", "--duration", "2.0", "--out", str(tmp_path / "pad.wav")]) == 0
    assert cli_main(["setup-voices", "--list"]) == 0


def test_voice_auto_fetcher_and_setup_cli(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import io  # noqa: PLC0415
    from packages.audio.voices import list_voice_inventory  # noqa: PLC0415

    seen_urls: list[str] = []

    def fake_urlopen(req: object, timeout: float = 120.0) -> io.BytesIO:
        url = getattr(req, "full_url", str(req))
        seen_urls.append(url)
        payload = b'{"sample_rate": 22050}' if url.endswith(".json") else b"FAKE_ONNX_BYTES"
        return io.BytesIO(payload)

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)
    rc = cli_main(
        [
            "setup-voices",
            "--provider",
            "all",
            "--cache-dir",
            str(tmp_path),
            "--piper-voices",
            "en_US-lessac-medium",
        ]
    )
    assert rc == 0
    assert (tmp_path / "kokoro" / "kokoro-v1.0.onnx").is_file()
    assert (tmp_path / "kokoro" / "voices-v1.0.bin").is_file()
    assert (tmp_path / "piper" / "en_US-lessac-medium.onnx").is_file()
    assert (tmp_path / "piper" / "en_US-lessac-medium.onnx.json").is_file()
    assert len(seen_urls) == 4

    inv = list_voice_inventory(cache_dir=tmp_path)
    assert inv["cached"]["kokoro"] is not None
    assert "en_US-lessac-medium" in inv["cached"]["piper"]

    # Also verify Kokoro models placed directly at cache_dir root are discovered.
    from packages.audio.voices import ensure_kokoro_models  # noqa: PLC0415

    flat_dir = tmp_path / "flat_cache"
    flat_dir.mkdir()
    (flat_dir / "kokoro-v1.0.onnx").write_bytes(b"FLAT")
    (flat_dir / "voices-v1.0.bin").write_bytes(b"FLAT_VOICES")
    found_flat = ensure_kokoro_models(cache_dir=flat_dir, auto_fetch=False)
    assert found_flat == (flat_dir / "kokoro-v1.0.onnx", flat_dir / "voices-v1.0.bin")
