# 13 — `/swarm` Parallel Production & Zero-Touch Pipeline

Use **zero-touch single-command mode** (`emotion run`, `emotion expand`, `emotion daily`) for scripted manifests/series or **`/swarm` parallel production** for custom multi-scene stories (`>15s` or `3+` scenes).

## Zero-Touch Automation (`emotion profile`, `expand`, `run`, `youtube`, `daily`)

When starting from a short prompt or curated series backlog:

```bash
# 1. Inspect local OS, GPU/VRAM, encoder (NVENC/VideoToolbox/VAAPI/libx264) & safe concurrency
node bin/emotion.mjs profile

# 2. One-time voice model cache (100% free Kokoro-ONNX v1.0 + Piper ONNX)
node bin/emotion.mjs setup-voices

# 3. Expand a vague prompt into a retention-engineered Cinema Scene manifest.json
node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json

# 4. Zero-touch end-to-end build: TTS -> Word Lip-Sync -> SFX/Music -> Render -> Mux -> Visual QA
node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal

# 5. Optional YouTube Growth Factory bundle (1280x720 thumbnail, SEO metadata, native 9:16 Short)
node bin/emotion.mjs youtube project/manifest.json --out project/

# Or run a full curated daily episode end-to-end into outbox/YYYY-MM-DD-epXX-<slug>/:
node bin/emotion.mjs daily ./series.json
```

## Generating a `/swarm` Plan (`swarm-plan`)

```bash
node bin/emotion.mjs swarm-plan --manifest project/manifest.json --out project/swarm-manifest.json
```

`swarm-manifest.json` shards scenes, assigns file ownership boundaries, and ensures audio generation finishes before scene animators lock their frame counts.

## `/swarm` Roster & Worker Brief Templates

Spawn only needed roles with non-overlapping directory ownership:

### 1. `@director` (Owns `project/storyboard.json`, `project/manifest.json`)
> Run `node bin/emotion.mjs profile` and `expand` (or author directly). Lock ratio (`16:9` or `9:16`), fps (`30`), 0–5 s `hook_kinetic` cold open, 2.5–4.0 s beat pacing across the 10 Cinema Scene archetypes (`hook_kinetic`, `dialogue_stage`, `data_chart`, `vs_split`, `code_terminal`, `timeline_flow`, `callout_stat`, `broll_kenburns`, `manim_math`, `motion_diagram`), speaker casting, emotion tags, and retention SFX cues (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`). Write `project/manifest.json` and post exact scene count & target durations.

### 2. `@voice-lipsync` (Owns `project/audio/`)
> Run `packages/audio/cli.py` (Kokoro-ONNX v1.0 -> Piper ONNX -> macOS `say` -> Windows PowerShell SAPI -> `espeak-ng` -> formant fallback) for each speaker line with emotion prosody. Export `narration.wav`, frame-aligned Preston Blair `visemes.json`, and `captions.json` (with monotonic energy-aligned `words` timestamps) / `.srt` / `.vtt`. Post exact measured scene durations and total duration so `@scene-*` and `@sound-designer` lock to audio truth.

### 3. `@scene-<id>` (Sharded Scene Animators — Each owns ONLY `project/scenes/<id>/`)
> Wait for `@voice-lipsync` cue durations, `captions.json` (`words`), and `visemes.json`. Animate your assigned scene (`drawn`, `remotion` Cinema Scene archetype, `motion-canvas`, `manim`, or `rive`) natively in target ratio respecting hardware-safe concurrency (`--concurrency` / `EMOTION_REMOTION_CONCURRENCY`). Export deterministic `scene-<id>.mp4` (or scene module) matching exact frame count.

### 4. `@sound-designer` (Owns `project/mix/`)
> Wait for `narration.wav` and scene SFX timestamps. Synthesize procedural Foley & retention SFX (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`, `whoosh`, `pop`, etc.) + mood music bed via `packages/audio/sound_design.py`, auto-duck under voice, master to `-16 LUFS` / `-1.5 dBTP` (`mix.wav`), and verify with `ebur128`.

### 5. `@qa-verifier` (Owns `project/qa/`, Read-Only elsewhere)
> After `@coordinator` composites scenes + `mix.wav` + captions into `project/final-16x9.mp4` (and optional `short-9x16.mp4` + `thumbnail.png` via `emotion youtube`), run `node packages/qa/src/visual_qa.mjs --video project/final-16x9.mp4 --captions project/audio/captions.json --out-dir project/qa`. Inspect `contact-sheet.png` (and `thumbnail.png` if generated) directly; report PASS or exact failing frame timestamps/checks back to the responsible animator or sound designer.

## Handoff Order

```text
@director ─▶ @voice-lipsync ─┬─▶ @scene-1, @scene-2, ... ─┐
                             └─▶ @sound-designer ──────────┴─▶ @coordinator (mux + youtube) ─▶ @qa-verifier
```
