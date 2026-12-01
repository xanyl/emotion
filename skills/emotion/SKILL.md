---
name: emotion
description: Create 2D animated explainers, character-rigged stories, hand-drawn cel clips, motion graphics, kinetic typography, and math/code videos in 16:9 or 9:16 using 100% free open-source tools (Remotion, Motion Canvas, Manim CE, Lottie, Rive, Node Canvas2D/SVG, Piper TTS, FFmpeg). Use for scripted animation, offline lip-sync, procedural sound design, and visual QA. Do not use for live camera footage editing or paid cloud video APIs.
license: MIT
metadata:
  short-description: Free open-source AI animation & video studio
  version: "0.1.0"
---

# eMotion — Open-Source AI Animation & Video Studio

Produce broadcast-ready animated videos end to end with **zero paid APIs** (only your coding agent — Codex, Muse AI/Code, Gemini CLI / Antigravity, Claude Code, or DeepSeek / OpenCode — drives local open-source tools).

## Free & Open-Source Contract

- **Allowed stack:** Node.js (`@napi-rs/canvas`, `remotion`, `@remotion/lottie`, `@motion-canvas/core`, `@motion-canvas/2d`, `@rive-app/canvas`, `sharp`), Python (`uv`, `numpy`, `scipy`, `kokoro-onnx`, `piper-tts`, `manim`), system offline voices (macOS `say`, `espeak-ng`), and `ffmpeg` / `ffprobe`.
- **Forbidden:** Paid TTS, video, or image APIs (ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, Midjourney). Never ask the user for external media API keys.

## Non-Negotiable Production Rules

1. **Audio-First Lip-Sync:** Generate voice WAV, `visemes.json`, and `captions.json`/`.srt`/`.vtt` *before* animating scenes. Lock visual duration and mouth shapes to measured audio timestamps — never guess speech timing.
2. **Native Aspect Composition:** Compose specifically for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using camera safe areas (`Camera2D`). Never crop landscape renders into vertical videos.
3. **12 Principles & Rig Continuity:** Drive movement with springs/easings (`motion.mjs`), squash-and-stretch volume conservation (`sx * sy = 1`), analytical 2-bone IK (`solveTwoBoneIK`), and emotion states (`EMOTIONS`) — never raw linear tweens.
4. **Visual QA Gate:** Every output MP4 must pass `packages/qa/src/visual_qa.mjs` (`ffprobe` stream integrity, `ebur128` loudness <= `-1.0` dBTP, blank/frozen frame checks) AND your direct inspection of `contact-sheet.png` before delivery.

## Engine Router

Pick the lowest-friction engine that matches the brief and read only the relevant reference(s):

| Route | Best For | Read Before Authoring |
| :--- | :--- | :--- |
| **`drawn`** | Hand-drawn cel stories, character acting, line boil, paper grain | [08-drawn-animation-workflow.md](references/08-drawn-animation-workflow.md), [03-character-rigging.md](references/03-character-rigging.md) |
| **`remotion`** | React/TS compositions, kinetic typography, captions, Lottie badges | [01-remotion-agent-skills.md](references/01-remotion-agent-skills.md), [04-svg-lottie-animation.md](references/04-svg-lottie-animation.md) |
| **`motion-canvas`** | Code/architecture explainers, sequential node/diagram flows | [10-motion-canvas.md](references/10-motion-canvas.md), [02-motion-and-easing.md](references/02-motion-and-easing.md) |
| **`manim`** | Equations (`MathTex`), vectors, geometry, calculus, algorithms | [11-manim.md](references/11-manim.md), [05-camera-and-composition.md](references/05-camera-and-composition.md) |
| **`rive`** | State-machine driven characters, interactive reactions, HUD widgets | [12-rive.md](references/12-rive.md), [03-character-rigging.md](references/03-character-rigging.md) |
| **`hybrid`** | Multi-scene films combining Manim/Drawn/Motion Canvas inside Remotion or FFmpeg | [01-remotion-agent-skills.md](references/01-remotion-agent-skills.md), [13-swarm-workflow.md](references/13-swarm-workflow.md) |

## Core Production Workflow

### Zero-Touch Automation (`emotion run`)

For single-command end-to-end production (Kokoro-ONNX v1.0 / Piper offline multi-speaker TTS + emotion tags + lip-sync + sound design + render + FFmpeg mux + Visual QA):

```bash
node bin/emotion.mjs setup-voices          # one-time free Kokoro/Piper voice download
node bin/emotion.mjs run <manifest.json> --out <output.mp4>
```

### Manual / Custom Scene Pipeline

1. **Preflight:** Run `node bin/emotion.mjs doctor` to verify `node`, `ffmpeg`, `ffprobe`, `uv`, `manim`, and offline TTS availability.
2. **Script & Storyboard:** Lock target ratio (`16:9` or `9:16`), fps (`24`/`30`/`60`), scene beats, character emotions, and SFX cues.
3. **Voice, Lip-Sync & Captions:** Read [07-offline-lip-sync.md](references/07-offline-lip-sync.md) and run `packages/audio/cli.py` to generate offline narration WAV + Preston Blair `visemes.json` + `.srt`/`.vtt`.
4. **Sound Design & Mix:** Read [06-sound-design.md](references/06-sound-design.md) to synthesize procedural Foley SFX + mood bed, auto-duck under narration, and loudness-normalize (`-16 LUFS`, `-1.5 dBTP`).
5. **Scene Animation & Render:** Follow the chosen Engine Router reference(s), using `packages/core` primitives for motion, `Camera2D`, `CharacterRig2D`, `drawn`, `lottie`, and `rive_bridge`.
6. **Visual QA & Repair:** Read [09-visual-qa.md](references/09-visual-qa.md), run `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>`, inspect `contact-sheet.png`, and repair any flagged frames or clipping before presenting the video.

## Parallel `/swarm` Production

For multi-scene videos (>15s or 3+ distinct scenes), use the `/swarm` pipeline in [13-swarm-workflow.md](references/13-swarm-workflow.md) (`node bin/emotion.mjs swarm-plan` -> parallel Director, Voice/LipSync, sharded Scene Animators, Sound Designer, and Visual QA Verifier).

## All Capability References

- [01-remotion-agent-skills.md](references/01-remotion-agent-skills.md) — Remotion OSS composition & Chromium render rules
- [02-motion-and-easing.md](references/02-motion-and-easing.md) — Springs, cubic-bezier easings, squash-and-stretch, stagger
- [03-character-rigging.md](references/03-character-rigging.md) — `CharacterRig2D`, 2-bone IK, 9 emotions, `nova`/`chalk`/`bit`
- [04-svg-lottie-animation.md](references/04-svg-lottie-animation.md) — Procedural Lottie JSON v5.7+ & SVG path animation
- [05-camera-and-composition.md](references/05-camera-and-composition.md) — `Camera2D`, parallax planes, shake, `16:9`/`9:16` safe areas
- [06-sound-design.md](references/06-sound-design.md) — Procedural NumPy/SciPy SFX, mood beds, auto-ducking, LUFS
- [07-offline-lip-sync.md](references/07-offline-lip-sync.md) — Piper/`say`/`espeak-ng` cascade, spectral visemes, SRT/VTT
- [08-drawn-animation-workflow.md](references/08-drawn-animation-workflow.md) — Line boil on 2s/3s, paper grain, cel shading, onion skin
- [09-visual-qa.md](references/09-visual-qa.md) — `ffprobe`, `ebur128`, blank/freeze checks, contact sheet gate
- [10-motion-canvas.md](references/10-motion-canvas.md) — Generator timelines & headless frame export
- [11-manim.md](references/11-manim.md) — Manim CE math/vector scenes & FFmpeg muxing
- [12-rive.md](references/12-rive.md) — `@rive-app/canvas` & `OpenStateMachine` evaluation
- [13-swarm-workflow.md](references/13-swarm-workflow.md) — `/swarm` coordinator manifest & worker briefs
