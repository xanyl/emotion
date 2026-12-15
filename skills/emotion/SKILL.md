---
name: emotion
description: Create 2D animated explainers, character-rigged stories, hand-drawn cel clips, motion graphics, kinetic typography, YouTube series episodes, 9:16 Shorts, thumbnails, and math/code videos in 16:9 or 9:16 using 100% free open-source tools (Remotion, Motion Canvas, Manim CE, Lottie, Rive, Node Canvas2D/SVG, Kokoro/Piper/SAPI TTS, FFmpeg). Use for scripted animation, autonomous prompt expansion, offline lip-sync, procedural sound design, and visual QA. Do not use for live camera footage editing or paid cloud video APIs.
license: MIT
metadata:
  short-description: Free open-source AI animation, YouTube series & video studio
  version: "0.3.0"
---

# eMotion — Open-Source AI Animation & Video Studio

Produce broadcast-ready animated videos and curated daily YouTube series end to end with **zero paid APIs** (only your coding agent — Codex, Muse AI/Code, Gemini CLI / Antigravity, Claude Code, or DeepSeek / OpenCode — drives local open-source tools).

## Free & Open-Source Contract

- **Allowed stack:** Node.js (`@napi-rs/canvas`, `remotion`, `@remotion/lottie`, `@motion-canvas/core`, `@motion-canvas/2d`, `@rive-app/canvas`, `sharp`), Python (`uv`, `numpy`, `scipy`, `kokoro-onnx`, `piper-tts`, `manim`), system offline voices (macOS `say`, Windows PowerShell `SpeechSynthesizer` SAPI, `espeak-ng`), free local LLMs (Ollama), API-keyless media (Wikimedia Commons, Iconify), and `ffmpeg` / `ffprobe` (including `imageio-ffmpeg` fallback).
- **Forbidden:** Paid TTS, video, or image APIs (ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, Midjourney). Never ask the user for external media API keys.

## Non-Negotiable Production Rules

1. **Audio-First Lip-Sync:** Generate voice WAV, `visemes.json`, and `captions.json` (with monotonic energy-aligned `words` timestamps) / `.srt` / `.vtt` *before* animating scenes. Lock visual duration and mouth shapes to measured audio timestamps — never guess speech timing.
2. **Native Aspect Composition:** Compose specifically for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using camera safe areas (`Camera2D`). Never center-crop landscape `16:9` renders into vertical `9:16` Shorts (`shorts_extractor.mjs` re-renders natively in `9:16`).
3. **12 Principles & Rig Continuity:** Drive movement with springs/easings (`motion.mjs`), squash-and-stretch volume conservation (`sx * sy = 1`), analytical 2-bone IK (`solveTwoBoneIK`), and emotion states (`EMOTIONS`) — never raw linear tweens.
4. **Hardware-Safe Encoding & Concurrency:** Respect `packages/core/src/hardware.mjs` (`emotion profile`) — auto-select `h264_nvenc` / `h264_videotoolbox` / `h264_vaapi` with automatic `libx264` fallback, and cap Remotion concurrency (`<= 2` on `<= 4 GB` VRAM hosts such as Dell G5 5587 GTX 1050 Ti).
5. **Visual QA Gate:** Every output MP4 must pass `packages/qa/src/visual_qa.mjs` (`ffprobe` stream integrity, `ebur128` loudness <= `-1.0` dBTP, blank/frozen frame checks) AND your direct inspection of `contact-sheet.png` before delivery.

## Engine Router

Pick the lowest-friction engine that matches the brief and read only the relevant reference(s):

| Route | Best For | Read Before Authoring |
| :--- | :--- | :--- |
| **`drawn`** | Hand-drawn cel stories, character acting, line boil, paper grain | [08-drawn-animation-workflow.md](references/08-drawn-animation-workflow.md), [03-character-rigging.md](references/03-character-rigging.md) |
| **`remotion`** | Cinema Scene Grammar (10 archetypes), word-highlight captions, Lottie badges | [01-remotion-agent-skills.md](references/01-remotion-agent-skills.md), [14-youtube-series-automation.md](references/14-youtube-series-automation.md) |
| **`motion-canvas`** | Code/architecture explainers, sequential node/diagram flows | [10-motion-canvas.md](references/10-motion-canvas.md), [02-motion-and-easing.md](references/02-motion-and-easing.md) |
| **`manim`** | Equations (`MathTex`), vectors, geometry, calculus, algorithms | [11-manim.md](references/11-manim.md), [05-camera-and-composition.md](references/05-camera-and-composition.md) |
| **`rive`** | State-machine driven characters, interactive reactions, HUD widgets | [12-rive.md](references/12-rive.md), [03-character-rigging.md](references/03-character-rigging.md) |
| **`hybrid`** | Multi-scene films combining Manim/Drawn/Motion Canvas inside Remotion or FFmpeg | [01-remotion-agent-skills.md](references/01-remotion-agent-skills.md), [13-swarm-workflow.md](references/13-swarm-workflow.md) |

## Core Production Workflows

### A. Prompt-to-YouTube & Curated Daily Series (eMotion v3)

Turn even a 2–3 word prompt into a retention-engineered Cinema Scene video (including dedicated `ManimMathScene` and `MotionDiagramScene` components), native `9:16` Short, `1280x720` thumbnail, and YouTube SEO metadata (`pinnedComment` CTA + 3 A/B/C titles):

```bash
node bin/emotion.mjs profile                                      # Inspect OS, GPU/VRAM, encoder, safe concurrency & Ollama model
node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json
node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal
node bin/emotion.mjs youtube project/manifest.json --out project/ # Builds thumbnail.png, youtube-metadata.{json,md}, short-9x16.mp4

# Or run a curated daily series backlog into outbox/YYYY-MM-DD-epXX-<slug>/:
node bin/emotion.mjs series init ./series.json --name "Space Bites" --cast "nova,atlas"
node bin/emotion.mjs series add ./series.json --prompt "black holes"
node bin/emotion.mjs daily ./series.json

# Inspect series, outbox videos, hardware telemetry & character rig workbench in browser:
node bin/emotion.mjs preview --series ./series.json --outbox ./outbox
```

See [14-youtube-series-automation.md](references/14-youtube-series-automation.md) for Windows 11 / Linux / macOS scheduler scripts (`scripts/schedule-windows.ps1`, `scripts/schedule-linux.sh`, `scripts/schedule-macos.sh`) and all 10 Cinema Scene archetypes.

### B. Zero-Touch Automation (`emotion run`)

For single-command end-to-end production (Kokoro-ONNX v1.0 / Piper / macOS `say` / Windows SAPI offline multi-speaker TTS + emotion tags + word-level lip-sync + sound design + hardware-tuned render + FFmpeg mux + Visual QA):

```bash
node bin/emotion.mjs setup-voices          # one-time free Kokoro/Piper voice download
node bin/emotion.mjs run <manifest.json> --out <output.mp4>
```

### C. Manual / Custom Scene Pipeline

1. **Preflight & Hardware Profile:** Run `node bin/emotion.mjs doctor` and `node bin/emotion.mjs profile` to verify `node`, `ffmpeg`, `ffprobe`, `uv`, `manim`, GPU encoder, safe concurrency, and offline TTS availability.
2. **Script & Storyboard:** Lock target ratio (`16:9` or `9:16`), fps (`24`/`30`/`60`), scene beats (or run `emotion expand "<prompt>"`), character emotions, and SFX cues.
3. **Voice, Lip-Sync & Captions:** Read [07-offline-lip-sync.md](references/07-offline-lip-sync.md) and run `packages/audio/cli.py` to generate offline narration WAV + Preston Blair `visemes.json` + `captions.json` (with `words`) / `.srt` / `.vtt`.
4. **Sound Design & Mix:** Read [06-sound-design.md](references/06-sound-design.md) to synthesize procedural Foley & YouTube retention SFX + mood bed, auto-duck under narration, and loudness-normalize (`-16 LUFS`, `-1.5 dBTP`).
5. **Scene Animation & Render:** Follow the chosen Engine Router reference(s), using `packages/core` primitives and `packages/remotion-studio` Cinema Scenes.
6. **Visual QA & Repair:** Read [09-visual-qa.md](references/09-visual-qa.md), run `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>`, inspect `contact-sheet.png`, and repair any flagged frames or clipping before presenting the video.

## Parallel `/swarm` Production

For multi-scene videos (>15s or 3+ distinct scenes), use the `/swarm` pipeline in [13-swarm-workflow.md](references/13-swarm-workflow.md) (`node bin/emotion.mjs swarm-plan` -> parallel Director, Voice/LipSync, sharded Scene Animators, Sound Designer, and Visual QA Verifier).

## All Capability References

- [01-remotion-agent-skills.md](references/01-remotion-agent-skills.md) — Remotion OSS Cinema Scenes, `WordHighlightCaptions`, transitions & concurrency
- [02-motion-and-easing.md](references/02-motion-and-easing.md) — Springs, cubic-bezier easings, squash-and-stretch, stagger
- [03-character-rigging.md](references/03-character-rigging.md) — `CharacterRig2D`, 2-bone IK, 9 emotions, `nova`/`chalk`/`bit`
- [04-svg-lottie-animation.md](references/04-svg-lottie-animation.md) — Procedural Lottie JSON v5.7+ & SVG path animation
- [05-camera-and-composition.md](references/05-camera-and-composition.md) — `Camera2D`, parallax planes, shake, `16:9`/`9:16` safe areas
- [06-sound-design.md](references/06-sound-design.md) — Procedural NumPy/SciPy SFX (incl. retention SFX), mood beds, auto-ducking, LUFS
- [07-offline-lip-sync.md](references/07-offline-lip-sync.md) — Kokoro/Piper/`say`/Windows PowerShell SAPI/`espeak-ng`, spectral visemes, word-level `captions.json`
- [08-drawn-animation-workflow.md](references/08-drawn-animation-workflow.md) — Line boil on 2s/3s, paper grain, cel shading, onion skin
- [09-visual-qa.md](references/09-visual-qa.md) — `ffprobe`, `ebur128`, blank/freeze checks, contact sheet gate
- [10-motion-canvas.md](references/10-motion-canvas.md) — Generator timelines & headless frame export
- [11-manim.md](references/11-manim.md) — Manim CE math/vector scenes & FFmpeg muxing
- [12-rive.md](references/12-rive.md) — `@rive-app/canvas` & `OpenStateMachine` evaluation
- [13-swarm-workflow.md](references/13-swarm-workflow.md) — `/swarm` coordinator manifest & worker briefs
- [14-youtube-series-automation.md](references/14-youtube-series-automation.md) — Hardware auto-tuning, `emotion expand`, 10 Cinema Scenes, `pinnedComment` SEO, `emotion preview` Studio Dashboard & daily series automation
