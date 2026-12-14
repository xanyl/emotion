# 06 — Procedural Sound Design & Mastering (`packages/audio/sound_design.py`)

Build rich, story-synced audio mixes 100% offline using NumPy/SciPy synthesis and cross-OS FFmpeg mastering — zero paid SFX libraries, zero paid music subscriptions.

## Procedural Foley & Retention SFX Library (`packages/audio/sound_design.py`)

Trigger named synthesized sound effects (`SFX_NAMES`) at exact visual action timestamps (e.g., cold-open hooks, chart bars, code typing, pop-ins, transitions):

| SFX Name | Sonic Character | Ideal Visual Cue |
| :--- | :--- | :--- |
| `whoosh` | Bandpass filtered noise sweep | Camera pan, fast slide-in, transition |
| `pop` | Short pitch-drop sine/triangle | UI badge, speech bubble, character blink/appear |
| `tap` | Crisp transient click | Button press, pointer landing, step tick |
| `chalk` | High-passed granular friction burst | Hand-drawn stroke reveal, chalkboard diagram |
| `paper` | Rustling dual-band noise envelope | Card flip, sketch page turn |
| `footstep` | Low-mid damped thump + scuff | Character walk cycle contact frame |
| `sparkle` | Harmonic FM/bell arpeggio shimmer | Insight moment, equation solved, highlight |
| `thud` | Sub-bass sine sweep + transient | Heavy drop, squash impact frame |
| `bell` | Clear inharmonic partial chime | Notification, milestone, countdown hit |
| `chime` | Warm harmonic chord ring | Scene completion, positive emotional beat |
| `riser` | Cinematic tension sweep | 0–5 s cold-open build-up, pre-reveal anticipation |
| `swoosh_hit` | Transition whoosh + sub punch | `zoom_punch`, `slide_left`, `flash`, `vs_split` reveal |
| `type_tick` | Crisp keyboard/code typing click | `code_terminal` line-by-line reveal |
| `boom_sub` | Deep bass impact | `callout_stat` metric hit, giant headline punch |
| `ui_click` | Clean UI pop | `timeline_flow` node activation, `data_chart` bar pop |

## Mood-Aware Procedural Music Beds & Multi-Speaker Dialogue

Generate continuous loopable backing beds matched to script emotion tags (`excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`) and scene BPM:
- `ambient_pad` — warm evolving harmonic pad (calm explainers, technical narratives, `warm`/`sad`)
- `curious_pluck` — rhythmic plucked synth motifs (discovery, science/math puzzles, `curious`/`skeptical`)
- `upbeat_pulse` — energetic rhythmic pulse (fast Shorts/Reels hooks, `excited`/`surprised`)
- `calm_chords` — gentle felt-like chord progression (storytelling, reflective endings)

Multi-speaker dialogue lines (voiced via Kokoro-ONNX v1.0, Piper ONNX, macOS `say`, Windows PowerShell SAPI, or `espeak-ng`) are stitched cleanly with natural conversational pauses before mixing under the bed.

## Auto-Ducking, Cross-OS FFmpeg & Broadcast Mastering

1. **Auto-Ducking Mixer:** Compute speech activity envelope from the narration track and smoothly attenuate the music bed by `~10–14 dB` during spoken phrases, releasing cleanly during pauses.
2. **Cross-OS FFmpeg Binary Resolution (`packages/audio/_utils.py`):** `resolve_ffmpeg_bin()` searches system `PATH` -> `FFMPEG_PATH` / `IMAGEIO_FFMPEG_EXE` -> `imageio_ffmpeg.get_ffmpeg_exe()` with UTF-8 subprocess handling and `os.fspath` Windows path normalization.
3. **FFmpeg `loudnorm` Mastering:** Normalize final mix (`mix.wav`) to **`-16.0 LUFS`** integrated loudness and **`-1.5 dBTP`** true peak ceiling (preventing AAC/MP4 clipping).
4. **Verification:** Measure final audio with `ffmpeg -af ebur128` (also checked automatically by `packages/qa/src/visual_qa.mjs`).

## CLI Commands (`packages/audio/cli.py`)

```bash
uv run --python 3.12 python -m packages.audio.cli sfx --name swoosh_hit --out out/swoosh_hit.wav
uv run --python 3.12 python -m packages.audio.cli music --mood curious_pluck --duration 12 --out out/bed.wav
uv run --python 3.12 python -m packages.audio.cli master --in out/raw_mix.wav --out out/mix.wav --lufs -16 --tp -1.5
uv run --python 3.12 python -m packages.audio.cli measure --in out/mix.wav
```
