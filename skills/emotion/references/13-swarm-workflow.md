# 13 — `/swarm` Parallel Production & Zero-Touch Pipeline

Use **zero-touch single-command mode** for scripted manifests or **`/swarm` parallel production** for multi-scene stories (`>15s` or `3+` scenes).

## Zero-Touch Automation (`emotion run`)

When you have (or generate) a unified `manifest.json` describing voice lines, speaker casting, emotion tags, scenes, engines, SFX cues, and aspect ratio:

```bash
# 1. One-time voice model cache (100% free Kokoro-ONNX v1.0 + Piper ONNX)
node bin/emotion.mjs setup-voices

# 2. Zero-touch end-to-end build: TTS -> Lip-Sync -> SFX/Music -> Render -> Mux -> Visual QA
node bin/emotion.mjs run project/manifest.json --out project/final.mp4
```

## Generating a `/swarm` Plan (`swarm-plan`)

```bash
node bin/emotion.mjs swarm-plan --manifest project/manifest.json --out project/swarm-manifest.json
```

`swarm-manifest.json` shards scenes, assigns file ownership boundaries, and ensures audio generation finishes before scene animators lock their frame counts.

## `/swarm` Roster & Worker Brief Templates

Spawn only needed roles with non-overlapping directory ownership:

### 1. `@director` (Owns `project/storyboard.json`, `project/manifest.json`)
> Lock ratio (`16:9` or `9:16`), fps (`30`), scene beats, speaker casting, emotion tags (`excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`), and SFX event cues. Write `project/manifest.json` and post exact scene count & target durations.

### 2. `@voice-lipsync` (Owns `project/audio/`)
> Run `packages/audio/cli.py` (Kokoro-ONNX v1.0 -> Piper ONNX -> macOS `say` -> `espeak-ng` -> formant fallback) for each speaker line with emotion prosody. Export `narration.wav`, frame-aligned Preston Blair `visemes.json`, and `captions.json` / `.srt` / `.vtt`. Post exact measured scene durations and total duration so `@scene-*` and `@sound-designer` lock to audio truth.

### 3. `@scene-<id>` (Sharded Scene Animators — Each owns ONLY `project/scenes/<id>/`)
> Wait for `@voice-lipsync` cue durations and `visemes.json`. Animate your assigned scene (`drawn`, `remotion`, `motion-canvas`, `manim`, or `rive`) natively in target ratio using `packages/core` motion/rig/camera primitives. Export deterministic `scene-<id>.mp4` (or scene module) matching exact frame count.

### 4. `@sound-designer` (Owns `project/mix/`)
> Wait for `narration.wav` and scene SFX timestamps. Synthesize procedural Foley SFX + mood music bed via `packages/audio/sound_design.py`, auto-duck under voice, master to `-16 LUFS` / `-1.5 dBTP` (`mix.wav`), and verify with `ebur128`.

### 5. `@qa-verifier` (Owns `project/qa/`, Read-Only elsewhere)
> After `@coordinator` composites scenes + `mix.wav` + captions into `project/final.mp4`, run `node packages/qa/src/visual_qa.mjs --video project/final.mp4 --captions project/audio/captions.srt --out-dir project/qa`. Inspect `contact-sheet.png` directly; report PASS or exact failing frame timestamps/checks back to the responsible animator or sound designer.

## Handoff Order

```text
@director ─▶ @voice-lipsync ─┬─▶ @scene-1, @scene-2, ... ─┐
                             └─▶ @sound-designer ──────────┴─▶ @coordinator (mux) ─▶ @qa-verifier
```
