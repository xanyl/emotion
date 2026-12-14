"""Command-line interface for eMotion offline audio, TTS, lip-sync, captions, and sound design."""

from __future__ import annotations

import argparse
import json
import shutil
import tempfile
from pathlib import Path
from typing import Any, Sequence

from ._utils import DEFAULT_SAMPLE_RATE, probe_wav_info, write_wav_pcm16
from .sound_design import (
    MUSIC_MOODS,
    SFX_NAMES,
    master_loudnorm,
    measure_ebur128,
    mix_tracks,
    mood_for_emotion,
    save_sfx,
    synthesize_music_bed,
)
from .tts_lipsync import (
    analyze_wav_visemes,
    build_captions,
    build_narration_track,
    synthesize_speech,
    write_captions,
)
from .voices import PIPER_VOICES, fetch_voices, list_voice_inventory


def _extract_manifest_cues_and_sfx(
    manifest: dict[str, Any],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[float]]:
    """Normalize cues, scene-level SFX events, and scene beat timestamps from manifest."""
    default_speaker = str(manifest.get("speaker") or "narrator")
    default_emotion = str(manifest.get("emotion") or "neutral")
    default_voice = manifest.get("voice")

    cues: list[dict[str, Any]] = []
    sfx_events: list[dict[str, Any]] = []
    scene_beats: list[float] = []

    raw_cues = manifest.get("cues")
    if isinstance(raw_cues, list) and raw_cues:
        for item in raw_cues:
            if isinstance(item, str):
                cues.append({"text": item, "speaker": default_speaker, "emotion": default_emotion})
            else:
                entry = dict(item)
                entry.setdefault("speaker", default_speaker)
                entry.setdefault("emotion", default_emotion)
                if default_voice and "voice" not in entry:
                    entry["voice"] = default_voice
                cues.append(entry)
                if entry.get("start") is not None:
                    scene_beats.append(float(entry["start"]))
    elif isinstance(manifest.get("scenes"), list) and manifest["scenes"]:
        cursor = 0.0
        for scene in manifest["scenes"]:
            sc = dict(scene)
            sc_start = float(sc.get("start", cursor))
            scene_beats.append(sc_start)
            sc_speaker = str(sc.get("speaker") or default_speaker)
            sc_emotion = str(sc.get("emotion") or default_emotion)
            sc_voice = sc.get("voice", default_voice)

            for ev in sc.get("sfx") or []:
                ev_copy = dict(ev)
                ev_copy["time"] = sc_start + float(ev_copy.get("time", 0.0))
                sfx_events.append(ev_copy)

            lines = sc.get("lines")
            if isinstance(lines, list) and lines:
                for line_idx, line in enumerate(lines):
                    l_obj = {"text": line} if isinstance(line, str) else dict(line)
                    l_obj.setdefault("speaker", sc_speaker)
                    l_obj.setdefault("emotion", sc_emotion)
                    if sc_voice and "voice" not in l_obj:
                        l_obj["voice"] = sc_voice
                    if line_idx == 0 and sc.get("start") is not None and "start" not in l_obj:
                        l_obj["start"] = sc_start
                    cues.append(l_obj)
            else:
                text = str(sc.get("text") or sc.get("narration") or sc.get("dialogue") or "").strip()
                if text:
                    entry: dict[str, Any] = {
                        "text": text,
                        "speaker": sc_speaker,
                        "emotion": sc_emotion,
                    }
                    if sc_voice:
                        entry["voice"] = sc_voice
                    if sc.get("start") is not None:
                        entry["start"] = sc_start
                    if sc.get("pauseAfter", sc.get("pause_after")) is not None:
                        entry["pause_after"] = float(sc.get("pauseAfter", sc.get("pause_after")))
                    cues.append(entry)

            cursor = sc_start + float(sc.get("duration") or 2.0)
    elif manifest.get("text"):
        entry = {
            "text": str(manifest["text"]),
            "speaker": default_speaker,
            "emotion": default_emotion,
        }
        if default_voice:
            entry["voice"] = default_voice
        cues.append(entry)

    for ev in manifest.get("sfx") or []:
        sfx_events.append(dict(ev))

    return cues, sfx_events, scene_beats


def build_from_manifest(
    manifest_path: str | Path,
    out_dir: str | Path,
    *,
    fps_override: int | None = None,
    backend_override: str | None = None,
    voice_override: str | None = None,
    speaker_override: str | None = None,
    no_master: bool = False,
    no_music: bool = False,
    auto_fetch: bool = False,
) -> dict[str, Any]:
    """Run the full offline audio pipeline from a JSON manifest into out_dir."""
    manifest = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    fps = int(fps_override or manifest.get("fps") or 30)
    sample_rate = int(manifest.get("sampleRate") or manifest.get("sample_rate") or DEFAULT_SAMPLE_RATE)
    backend = str(backend_override or manifest.get("backend") or "auto")
    default_speaker = str(speaker_override or manifest.get("speaker") or "narrator")
    default_emotion = str(manifest.get("emotion") or "neutral")
    default_voice = voice_override or manifest.get("voice")
    piper_model = manifest.get("piperModel") or manifest.get("piper_model")
    kokoro_model = manifest.get("kokoroModel") or manifest.get("kokoro_model")
    kokoro_voices = manifest.get("kokoroVoices") or manifest.get("kokoro_voices")
    cache_dir = manifest.get("cacheDir") or manifest.get("cache_dir")

    cues, sfx_events, derived_beats = _extract_manifest_cues_and_sfx(manifest)

    narration_wav = out / "narration.wav"
    if cues:
        narr_res = build_narration_track(
            cues,
            narration_wav,
            default_speaker=default_speaker,
            default_emotion=default_emotion,
            default_voice=default_voice,
            default_gap=float(manifest.get("cueGap", 0.24)),
            backend=backend,
            sample_rate=sample_rate,
            apply_prosody=bool(manifest.get("applyProsody", True)),
            auto_fetch=auto_fetch,
            piper_model=piper_model,
            kokoro_model=kokoro_model,
            kokoro_voices=kokoro_voices,
            cache_dir=cache_dir,
        )
        duration = narr_res.duration
        built_cues = narr_res.cues
    else:
        duration = float(manifest.get("duration") or 2.0)
        write_wav_pcm16(narration_wav, [0.0] * int(round(duration * sample_rate)), sample_rate)
        built_cues = []

    visemes_path = out / "visemes.json"
    visemes_data = analyze_wav_visemes(
        narration_wav,
        fps=fps,
        cues=built_cues,
        out_json=visemes_path,
    )

    captions_data = build_captions(built_cues, duration=duration, fps=fps, wav_path=narration_wav)
    caption_files = write_captions(
        captions_data,
        json_path=out / "captions.json",
        srt_path=out / "captions.srt",
        vtt_path=out / "captions.vtt",
    )

    # Music bed generation (unless disabled).
    music_cfg = manifest.get("music")
    music_arr = None
    music_meta = None
    music_gain_db = -14.0
    duck_db = -10.0

    if not no_music and music_cfg is not False:
        if isinstance(music_cfg, dict):
            mood = str(music_cfg.get("mood") or manifest.get("musicMood") or "auto")
            bpm = float(music_cfg.get("bpm") or 110.0)
            music_gain_db = float(music_cfg.get("gainDb", music_cfg.get("gain_db", -14.0)))
            duck_db = float(music_cfg.get("duckDb", music_cfg.get("duck_db", -10.0)))
            explicit_beats = music_cfg.get("sceneBeats") or music_cfg.get("scene_beats")
        else:
            mood = str(manifest.get("musicMood") or (music_cfg if isinstance(music_cfg, str) else "auto"))
            bpm = float(manifest.get("bpm") or 110.0)
            explicit_beats = None

        if mood.lower() == "auto":
            dom_emotion = built_cues[0]["emotion"] if built_cues else default_emotion
            mood = mood_for_emotion(dom_emotion)

        beats = explicit_beats or ([float(c["start"]) for c in built_cues] or derived_beats)
        music_arr, music_meta = synthesize_music_bed(
            mood=mood,
            duration=duration,
            bpm=bpm,
            sample_rate=sample_rate,
            scene_beats=beats,
        )

    mix_wav = out / "mix.wav"
    if music_arr is not None or sfx_events:
        mixed = mix_tracks(
            narration=narration_wav,
            music=music_arr,
            sfx_events=sfx_events,
            duration=duration,
            sample_rate=sample_rate,
            music_gain_db=music_gain_db,
            duck_db=duck_db,
            sfx_gain_db=float(manifest.get("sfxGainDb", -3.0)),
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            raw_mix = Path(tmpdir) / "raw_mix.wav"
            write_wav_pcm16(raw_mix, mixed, sample_rate)
            if no_master or not bool(manifest.get("master", True)):
                shutil.copy2(raw_mix, mix_wav)
                mastering = {"output_path": str(mix_wav), "ebur128": measure_ebur128(mix_wav)}
            else:
                mastering = master_loudnorm(
                    raw_mix,
                    mix_wav,
                    target_i=float(manifest.get("targetLufs", -16.0)),
                    target_tp=float(manifest.get("targetTp", -1.5)),
                    sample_rate=sample_rate,
                    channels=1,
                )
    else:
        if no_master or not bool(manifest.get("master", True)):
            shutil.copy2(narration_wav, mix_wav)
            mastering = {"output_path": str(mix_wav), "ebur128": measure_ebur128(mix_wav)}
        else:
            mastering = master_loudnorm(
                narration_wav,
                mix_wav,
                target_i=float(manifest.get("targetLufs", -16.0)),
                target_tp=float(manifest.get("targetTp", -1.5)),
                sample_rate=sample_rate,
                channels=1,
            )

    report = {
        "duration": duration,
        "fps": fps,
        "sampleRate": sample_rate,
        "frameCount": visemes_data["frameCount"],
        "cues": built_cues,
        "music": music_meta,
        "sfxCount": len(sfx_events),
        "mastering": mastering,
        "outputs": {
            "narration": str(narration_wav),
            "mix": str(mix_wav),
            "visemes": str(visemes_path),
            "captionsJson": caption_files.get("json"),
            "captionsSrt": caption_files.get("srt"),
            "captionsVtt": caption_files.get("vtt"),
        },
    }
    report_path = out / "audio-report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def _build_parser() -> argparse.ArgumentParser:
    """Create the CLI argument parser for packages.audio.cli."""
    parser = argparse.ArgumentParser(
        prog="python -m packages.audio.cli",
        description="100% free, offline-first TTS, lip-sync, captions, and sound design pipeline.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    # build
    p_build = sub.add_parser("build", help="Build full narration, mix, visemes, and captions from manifest JSON.")
    p_build.add_argument("--manifest", required=True, help="Path to input JSON manifest.")
    p_build.add_argument("--out", required=True, help="Output directory.")
    p_build.add_argument("--fps", type=int, default=None, help="Override frame rate (24/30/60).")
    p_build.add_argument("--backend", default=None, help="TTS backend: auto|kokoro|piper|say|powershell|espeak-ng|synthetic.")
    p_build.add_argument("--voice", default=None, help="Override default voice.")
    p_build.add_argument("--speaker", default=None, help="Override default speaker preset.")
    p_build.add_argument("--no-master", action="store_true", help="Skip FFmpeg loudnorm mastering.")
    p_build.add_argument("--no-music", action="store_true", help="Disable procedural music bed.")
    p_build.add_argument("--auto-fetch", action="store_true", help="Auto-download Kokoro/Piper models if missing.")

    # tts (single-shot)
    p_tts = sub.add_parser("tts", help="Single-shot offline TTS + optional visemes and captions.")
    p_tts.add_argument("--text", required=True, help="Spoken text.")
    p_tts.add_argument("--out", required=True, help="Output WAV file path.")
    p_tts.add_argument("--speaker", default="narrator", help="Speaker preset (nova, atlas, narrator, sage, spark).")
    p_tts.add_argument("--voice", default=None, help="Explicit voice override.")
    p_tts.add_argument("--emotion", default="neutral", help="Emotion prosody profile.")
    p_tts.add_argument("--backend", default="auto", help="TTS backend.")
    p_tts.add_argument("--rate", type=float, default=1.0, help="Speaking rate multiplier.")
    p_tts.add_argument("--fps", type=int, default=30, help="FPS for optional visemes/captions.")
    p_tts.add_argument("--sample-rate", type=int, default=DEFAULT_SAMPLE_RATE, help="Output WAV sample rate.")
    p_tts.add_argument("--visemes", default=None, help="Optional output visemes.json path.")
    p_tts.add_argument("--captions", default=None, help="Optional output captions.json path (also writes .srt/.vtt).")
    p_tts.add_argument("--auto-fetch", action="store_true", help="Auto-download Kokoro/Piper models if missing.")

    # visemes
    p_vis = sub.add_parser("visemes", help="Analyze an existing WAV file into Preston Blair visemes.json.")
    p_vis.add_argument("--wav", required=True, help="Input WAV path.")
    p_vis.add_argument("--out", required=True, help="Output visemes.json path.")
    p_vis.add_argument("--fps", type=int, default=30, help="Video frame rate (24/30/60).")
    p_vis.add_argument("--captions", default=None, help="Optional captions.json for cue alignment.")

    # sfx
    p_sfx = sub.add_parser("sfx", help="Synthesize a procedural Foley/SFX WAV clip.")
    p_sfx.add_argument("--name", required=True, choices=SFX_NAMES, help="SFX preset name.")
    p_sfx.add_argument("--out", required=True, help="Output WAV path.")
    p_sfx.add_argument("--duration", type=float, default=None, help="Duration in seconds.")
    p_sfx.add_argument("--intensity", type=float, default=1.0, help="Amplitude intensity (0.1..1.2).")
    p_sfx.add_argument("--sample-rate", type=int, default=DEFAULT_SAMPLE_RATE, help="Sample rate.")
    p_sfx.add_argument("--seed", type=int, default=0, help="Deterministic RNG seed.")

    # music
    p_mus = sub.add_parser("music", help="Generate a procedural mood-aware music bed WAV.")
    p_mus.add_argument("--mood", default="ambient_pad", choices=MUSIC_MOODS, help="Music mood preset.")
    p_mus.add_argument("--duration", type=float, default=10.0, help="Duration in seconds.")
    p_mus.add_argument("--bpm", type=float, default=110.0, help="Tempo in BPM.")
    p_mus.add_argument("--out", required=True, help="Output WAV path.")
    p_mus.add_argument("--scene-beats", default=None, help="Comma-separated scene beat timestamps in seconds.")
    p_mus.add_argument("--sample-rate", type=int, default=DEFAULT_SAMPLE_RATE, help="Sample rate.")
    p_mus.add_argument("--seed", type=int, default=0, help="Deterministic RNG seed.")

    # master
    p_mas = sub.add_parser("master", help="Normalize an audio file to -16 LUFS / -1.5 dBTP via FFmpeg.")
    p_mas.add_argument("--in", dest="input_path", required=True, help="Input audio path.")
    p_mas.add_argument("--out", required=True, help="Output mastered WAV path.")
    p_mas.add_argument("--lufs", type=float, default=-16.0, help="Target integrated LUFS.")
    p_mas.add_argument("--tp", type=float, default=-1.5, help="Target true peak dBTP.")

    # measure
    p_mea = sub.add_parser("measure", help="Measure integrated LUFS and True Peak via FFmpeg ebur128.")
    p_mea.add_argument("--in", dest="input_path", required=True, help="Input audio path.")

    # setup-voices
    p_setup = sub.add_parser("setup-voices", help="Download/inspect cached Kokoro and Piper offline voices.")
    p_setup.add_argument("--provider", default="all", choices=("kokoro", "piper", "all"), help="Model provider.")
    p_setup.add_argument("--cache-dir", default=None, help="Override voice cache directory.")
    p_setup.add_argument(
        "--piper-voices",
        default=None,
        help=f"Comma-separated Piper voices (default: {','.join(PIPER_VOICES.keys())}).",
    )
    p_setup.add_argument("--list", action="store_true", help="List presets and cached models without downloading.")

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint returning 0 on success."""
    parser = _build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.command == "build":
        result = build_from_manifest(
            args.manifest,
            args.out,
            fps_override=args.fps,
            backend_override=args.backend,
            voice_override=args.voice,
            speaker_override=args.speaker,
            no_master=args.no_master,
            no_music=args.no_music,
            auto_fetch=args.auto_fetch,
        )
        print(json.dumps(result, indent=2))
        return 0

    if args.command == "tts":
        res = synthesize_speech(
            args.text,
            args.out,
            speaker=args.speaker,
            voice=args.voice,
            emotion=args.emotion,
            backend=args.backend,
            sample_rate=args.sample_rate,
            rate=args.rate,
            auto_fetch=args.auto_fetch,
        )
        payload: dict[str, Any] = {"tts": res.to_dict()}
        cue = [{"start": 0.0, "end": res.duration, "text": res.text, "emotion": res.emotion, "speaker": res.speaker}]
        if args.visemes:
            vis = analyze_wav_visemes(args.out, fps=args.fps, cues=cue, out_json=args.visemes)
            payload["visemes"] = {"path": args.visemes, "frameCount": vis["frameCount"]}
        if args.captions:
            cap_path = Path(args.captions)
            caps = build_captions(cue, duration=res.duration, fps=args.fps, wav_path=args.out)
            written = write_captions(
                caps,
                json_path=cap_path,
                srt_path=cap_path.with_suffix(".srt"),
                vtt_path=cap_path.with_suffix(".vtt"),
            )
            payload["captions"] = written
        print(json.dumps(payload, indent=2))
        return 0

    if args.command == "visemes":
        cues = None
        if args.captions:
            cap_json = json.loads(Path(args.captions).read_text(encoding="utf-8"))
            cues = cap_json.get("cues")
        vis = analyze_wav_visemes(args.wav, fps=args.fps, cues=cues, out_json=args.out)
        print(json.dumps({"out": args.out, "frameCount": vis["frameCount"], "duration": vis["duration"]}, indent=2))
        return 0

    if args.command == "sfx":
        out = save_sfx(
            args.name,
            args.out,
            duration=args.duration,
            sample_rate=args.sample_rate,
            intensity=args.intensity,
            seed=args.seed,
        )
        info = probe_wav_info(out)
        print(json.dumps({"out": str(out), "name": args.name, **info}, indent=2))
        return 0

    if args.command == "music":
        beats = [float(x.strip()) for x in args.scene_beats.split(",") if x.strip()] if args.scene_beats else None
        audio, grid = synthesize_music_bed(
            mood=args.mood,
            duration=args.duration,
            bpm=args.bpm,
            sample_rate=args.sample_rate,
            scene_beats=beats,
            seed=args.seed,
        )
        out = write_wav_pcm16(args.out, audio, args.sample_rate)
        print(json.dumps({"out": str(out), "mood": args.mood, "grid": grid}, indent=2))
        return 0

    if args.command == "master":
        res = master_loudnorm(args.input_path, args.out, target_i=args.lufs, target_tp=args.tp)
        print(json.dumps(res, indent=2))
        return 0

    if args.command == "measure":
        res = measure_ebur128(args.input_path)
        print(json.dumps(res, indent=2))
        return 0

    if args.command == "setup-voices":
        if args.list:
            print(json.dumps(list_voice_inventory(cache_dir=args.cache_dir), indent=2))
            return 0
        p_voices = [v.strip() for v in args.piper_voices.split(",") if v.strip()] if args.piper_voices else None
        res = fetch_voices(args.provider, cache_dir=args.cache_dir, piper_voices=p_voices)
        print(json.dumps(res, indent=2))
        return 0

    parser.error(f"Unknown command: {args.command}")
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
