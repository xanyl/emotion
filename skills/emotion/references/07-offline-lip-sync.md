# 07 — Offline Voice, Lip-Sync & Captions (`packages/audio/tts_lipsync.py`)

**Rule #1 (Audio-First):** Generate voice audio, `visemes.json`, and `captions.json` / `.srt` / `.vtt` *before* animating scenes. All character timing, scene cuts, and mouth shapes lock to the actual generated audio duration.

## 100% Free Offline TTS Cascade & Voice Setup

Auto-fetch free neural voice weights once (cached locally, zero API keys):

```bash
node bin/emotion.mjs setup-voices
```

`packages/audio/tts_lipsync.py` selects the highest-quality local voice available without network calls or paid APIs:

1. **Kokoro-ONNX v1.0:** Ultra-human multi-voice neural TTS (when cached via `emotion setup-voices`).
2. **Piper ONNX (`piper-tts`):** Fast offline neural TTS voices.
3. **macOS `say`:** High-quality offline system voices (e.g., `Samantha`, `Daniel`, `Alex`) converted via `ffmpeg` to clean mono PCM WAV.
4. **`espeak-ng`:** Open-source cross-platform formant TTS for Linux/CI environments.
5. **Deterministic Synthetic Formant Fallback:** Pure-Python vocal-tract formant synthesizer guaranteeing non-empty, speech-like spectral envelopes in minimal CI containers.

## Multi-Speaker Casting & Expressive Emotion Tags

Assign distinct voices per speaker/character in your manifest using built-in casts (`nova`, `atlas`, `narrator`, `sage`, `spark`) or explicit Kokoro blends (e.g. `af_heart:0.70,af_bella:0.30`), and tag cues with expressive emotion prosody:
- Supported emotion tags (`EMOTION_PROFILES`): `neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`.
- Downloaded Kokoro-ONNX v1.0 & Piper ONNX models cache cleanly in `~/.cache/emotion/voices` (override with `EMOTION_VOICES_DIR`).
- Per-cue emotion tags drive subtle TTS pacing/pitch expression *and* automatically synchronize `CharacterRig2D` facial geometry in `captions.json`.

## Acoustic Lip-Sync Analyzer (`visemes.json`)

Reads WAV frames aligned strictly to target video `fps` (`24`, `30`, or `60`) and computes:
- Short-time **RMS energy** (gates silence vs speech)
- **Zero-crossing rate (ZCR)** (separates fricatives/sibilants from voiced vowels)
- **Low / Mid / High spectral band ratios** (separates rounded `O`/`OO` from open `AA` and tight `E`/`I`)

Emits frame-accurate **Preston Blair visemes** + `mouthOpen` (`0.0..1.0`):
- `X`: Silence / rest closed mouth
- `A`: Closed bilabial (`M`, `B`, `P`)
- `B`: Slightly parted consonants (`K`, `S`, `T`, `D`, `N`)
- `C`: Open-mid (`EH`, `AE`, `IH`)
- `D`: Wide open vowels (`AA`, `AI`)
- `E`: Rounded vowel (`OH`, `AO`)
- `F`: Labiodental (`F`, `V`)
- `G`: Tongue/dental (`L`, `TH`)
- `H`: Pursed (`OO`, `W`, `Q`)

## Semantic Captions (`captions.json`, `.srt`, `.vtt`)

Produces exact cue intervals `{ start, end, text, emotion }` synchronized with scene beats:
- Wrap captions to concise semantic phrases (`<= 42` chars/line, `1–2` lines) so viewers read at natural speaking cadence.
- Preserve per-cue `emotion` tags so `CharacterRig2D` automatically shifts expressions in sync with spoken lines.

## CLI Usage (`packages/audio/cli.py`)

```bash
# Cache Kokoro-ONNX v1.0 & Piper ONNX models (or --list to inspect cache)
uv run --python 3.12 python -m packages.audio.cli setup-voices --provider all

# Full manifest audio + visemes + captions + mastered mix build
uv run --python 3.12 python -m packages.audio.cli build \
  --manifest project/manifest.json \
  --out project/audio_out \
  --auto-fetch

# Single-shot voiced line + visemes + captions
uv run --python 3.12 python -m packages.audio.cli tts \
  --text "Hello! Let's animate with zero paid APIs." \
  --speaker nova --emotion excited \
  --out out/line.wav --visemes out/visemes.json --captions out/captions.json
```
