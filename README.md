# eMotion — Open-Source AI Animation & Video Studio

[![eMotion CI](https://github.com/xanyl/emotion/actions/workflows/ci.yml/badge.svg)](https://github.com/xanyl/emotion/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release v0.1.0](https://img.shields.io/github/v/release/xanyl/emotion)](https://github.com/xanyl/emotion/releases)

**100% Free & Open-Source** multi-engine AI animation, voiceover, offline lip-sync, procedural sound design, and automated Visual QA pipeline — built for **Codex**, **Muse AI / Muse Code**, **Gemini CLI / Antigravity (`agy`)**, **Claude Code**, **DeepSeek (Ollama R1/V3, OpenCode, Cline/Roo)**, and **`/swarm`** multi-agent workflows.

> **Zero Paid Media APIs:** Only your coding agent drives the pipeline. All voice synthesis (Kokoro-ONNX v1.0, Piper ONNX, macOS `say`, `espeak-ng`), animation engines (Remotion OSS, Motion Canvas, Manim CE, Lottie, Rive/Open State Machine, Node Canvas2D/SVG), Foley/music synthesis, and Visual QA run locally and free under open-source licenses.

---

## Showcase Samples (100% Free & Offline Rendered)

| 1. Drawn Rig & Multi-Speaker Lip-Sync (`16:9`) | 2. Native Portrait Remotion + Lottie + Rive (`9:16`) | 3. Hybrid Motion Canvas + Manim CE (`16:9`) |
| :---: | :---: | :---: |
| ![Sample 01 Preview](samples/01-emotion-rig-lipsync/preview.gif) | ![Sample 02 Preview](samples/02-remotion-lottie-motion/preview.gif) | ![Sample 03 Preview](samples/03-manim-motioncanvas-explainer/preview.gif) |
| Kokoro `nova`/`atlas`/`spark` · `CharacterRig2D` · Line Boil · `-16.3 LUFS` | Remotion v4 · `@remotion/lottie` · `OpenStateMachine` · `-16.3 LUFS` | Motion Canvas v3 + Manim CE v0.22 · `sage`/`nova` · `-16.1 LUFS` |
| [Watch MP4](samples/01-emotion-rig-lipsync/out/final.mp4) · [QA Sheet](samples/01-emotion-rig-lipsync/out/qa/contact-sheet.png) | [Watch MP4](samples/02-remotion-lottie-motion/out/final.mp4) · [QA Sheet](samples/02-remotion-lottie-motion/out/qa/contact-sheet.png) | [Watch MP4](samples/03-manim-motioncanvas-explainer/out/final.mp4) · [QA Sheet](samples/03-manim-motioncanvas-explainer/out/qa/contact-sheet.png) |

See [`samples/README.md`](samples/README.md), browse the [Live Showcase Page](https://xanyl.github.io/emotion/), or download standalone assets from the [v0.1.0 Release](https://github.com/xanyl/emotion/releases/tag/v0.1.0).

```mermaid
flowchart LR
  P["Prompt / Script / /swarm"] --> A["Offline Multi-Speaker TTS (Kokoro v1.0 / Piper)"]
  A --> V["Preston Blair Visemes + .srt/.vtt + SFX & -16 LUFS Mix"]
  V --> E{"Engine Router"}
  E --> E1["Drawn + 2-Bone IK"]
  E --> E2["Remotion + Lottie + Rive"]
  E --> E3["Motion Canvas + Manim CE"]
  E1 & E2 & E3 --> Q["Automated Visual QA + Contact Sheet"]
```

---

## Quick Start

### 1. Install the `emotion` Agent Skill

One-line remote install across **Codex**, **Muse AI / Muse Code**, **Gemini CLI**, **Antigravity (`agy`)**, **Claude Code**, and **DeepSeek** (no manual clone required):

```bash
curl -fsSL https://raw.githubusercontent.com/xanyl/emotion/main/install.sh | bash
# or via npx:
npx --yes -p github:xanyl/emotion emotion-skill --all
```

Or from a local clone:

```bash
./install.sh
# or include OpenCode (~/.config/opencode/skills/emotion) as well:
node skills/emotion/scripts/install.mjs --all
```

Targeted installs & utilities:

```bash
./install.sh --codex                  # ${CODEX_HOME:-~/.codex}/skills/emotion
./install.sh --muse                   # ${MUSE_HOME:-~/.config/muse}/skills/emotion & ~/.agents/skills/emotion
./install.sh --gemini                 # ${GEMINI_HOME:-~/.gemini}/skills/emotion & .../config/skills/emotion
./install.sh --claude                 # ${CLAUDE_HOME:-~/.claude}/skills/emotion
./install.sh --deepseek               # ${DEEPSEEK_HOME:-~/.deepseek}/skills/emotion
./install.sh --opencode               # ${OPENCODE_HOME:-~/.config/opencode}/skills/emotion
./install.sh --project /path/to/repo  # <repo>/.agents/skills/emotion
./install.sh --dry-run                # Preview all targets without writing files
./install.sh --verify                 # Verify installed targets & required files
./install.sh --uninstall              # Cleanly remove installed skill targets
```

### 2. Install Workspace Dependencies & Check Environment

```bash
npm install
npm run doctor   # runs: node bin/emotion.mjs doctor
```

### 3. Auto-Fetch Free Neural Voices (`Kokoro-ONNX v1.0` & `Piper ONNX`)

```bash
node bin/emotion.mjs setup-voices
```

Downloads open-weight **Kokoro-ONNX v1.0** multi-speaker neural voices (`af_heart`, `af_bella`, `af_nicole`, `am_michael`, `am_adam`, `bf_emma`, `bm_george`) and **Piper ONNX** models into `~/.cache/emotion/voices` (override with `EMOTION_VOICES_DIR`). Falls back automatically to macOS `say`, `espeak-ng`, or deterministic formant synthesis when offline.

### 4. Zero-Touch End-to-End Video Build (`emotion run`)

```bash
node bin/emotion.mjs run project/manifest.json --out project/final.mp4
```

`emotion run` executes the full deterministic pipeline end to end:
**Multi-Speaker Emotion TTS → Spectral Preston Blair Lip-Sync (`visemes.json`) & Captions (`.srt`/`.vtt`) → Procedural SFX & Auto-Ducked `-16 LUFS` Music Mix → Engine Render (`16:9` or `9:16`) → FFmpeg Mux → Automated Visual QA + Contact Sheet**.

---

## 100% Free & Open-Source Stack

| Layer | Open-Source Tools Used | Cost |
| :--- | :--- | :--- |
| **Voiceover & Lip-Sync** | Kokoro-ONNX v1.0, Piper ONNX, macOS `say`, `espeak-ng`, NumPy/SciPy spectral analyzer | Free / Offline |
| **Sound Design & Mastering** | NumPy/SciPy procedural Foley SFX & mood beds, auto-ducking, FFmpeg `loudnorm` (`-16 LUFS`, `-1.5 dBTP`) | Free / Offline |
| **2D Motion, Rigs & Drawn** | `@napi-rs/canvas`, pure JS springs/easings/2-bone IK, `CharacterRig2D` (`nova`, `chalk`, `bit`), seeded line boil | Free / OSS |
| **React Video Compositor** | Remotion OSS (`remotion`, `@remotion/cli`), `@remotion/lottie`, headless Chromium | Free / OSS |
| **Diagram & Code Explainers** | Motion Canvas (`@motion-canvas/core`, `@motion-canvas/2d`), Vite + headless Chromium frame capture | Free / OSS |
| **Math & Vector Animation** | Manim Community Edition (`manim` CE), `tectonic`, `uv` + Python 3.12 | Free / OSS |
| **State Machines & Lottie** | `@rive-app/canvas` + pure-JS `OpenStateMachine` fallback, procedural Lottie v5.7+ builder | Free / OSS |
| **Visual & Audio QA** | `ffprobe`, FFmpeg `ebur128`, Sharp pixel blank/freeze/contrast checks, labeled `contact-sheet.png` | Free / OSS |

---

## Multi-Speaker Casting & Expressive Emotion Engine

Cast named speakers (`nova`, `atlas`, `narrator`, `sage`, `spark`, or custom Kokoro voice blends like `af_heart:0.70,af_bella:0.30`) and tag script lines with expressive emotion profiles:

- **Voice Emotion Tags (`emotion_prosody.py`):** `neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`
- **Visual Rig Emotions (`CharacterRig2D`):** `neutral`, `happy`, `excited`, `sad`, `angry`, `surprised`, `thinking`, `skeptical`, `worried` — driving brows, eyes, pupil gaze, natural blink cycles, posture lean, and Preston Blair mouth visemes (`X, A, B, C, D, E, F, G, H`).

---

## All 12 Capabilities + `/swarm` Parallel Workflow

Every capability has a dedicated progressive-disclosure guide inside [`skills/emotion/references/`](skills/emotion/references/):

| # | Capability | Reference Doc | Core Implementation |
| :-: | :--- | :--- | :--- |
| 1 | Remotion Agent Skills | [`01-remotion-agent-skills.md`](skills/emotion/references/01-remotion-agent-skills.md) | `packages/remotion-studio/` |
| 2 | Motion, Springs & 12 Principles | [`02-motion-and-easing.md`](skills/emotion/references/02-motion-and-easing.md) | `packages/core/src/motion.mjs` |
| 3 | Character Rigging & 2-Bone IK | [`03-character-rigging.md`](skills/emotion/references/03-character-rigging.md) | `packages/core/src/rig.mjs` |
| 4 | Procedural SVG & Lottie JSON | [`04-svg-lottie-animation.md`](skills/emotion/references/04-svg-lottie-animation.md) | `packages/core/src/lottie.mjs` |
| 5 | Virtual Camera, Parallax & Safe Areas | [`05-camera-and-composition.md`](skills/emotion/references/05-camera-and-composition.md) | `packages/core/src/camera.mjs` |
| 6 | Procedural Sound Design & Mastering | [`06-sound-design.md`](skills/emotion/references/06-sound-design.md) | `packages/audio/sound_design.py` |
| 7 | Offline Multi-Speaker TTS & Lip-Sync | [`07-offline-lip-sync.md`](skills/emotion/references/07-offline-lip-sync.md) | `packages/audio/tts_lipsync.py` |
| 8 | Hand-Drawn Cel & Line-Boil Workflow | [`08-drawn-animation-workflow.md`](skills/emotion/references/08-drawn-animation-workflow.md) | `packages/core/src/drawn.mjs` |
| 9 | Automated + Agent Visual QA Gate | [`09-visual-qa.md`](skills/emotion/references/09-visual-qa.md) | `packages/qa/src/visual_qa.mjs` |
| 10 | Motion Canvas Studio | [`10-motion-canvas.md`](skills/emotion/references/10-motion-canvas.md) | `packages/motion-canvas-studio/` |
| 11 | Manim CE Math & Vectors | [`11-manim.md`](skills/emotion/references/11-manim.md) | `packages/manim-studio/` |
| 12 | Rive & Open State Machines | [`12-rive.md`](skills/emotion/references/12-rive.md) | `packages/core/src/rive_bridge.mjs` |
| 13 | `/swarm` Multi-Agent Production | [`13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md) | `node bin/emotion.mjs swarm-plan` |

---

## Showcase Samples (Rendered MP4 + Visual QA Contact Sheets)

Explore the end-to-end showcase projects and verified QA artifacts under `samples/`:

- **`samples/01-emotion-rig-lipsync/`** — Hand-drawn / `CharacterRig2D` dialogue showcase with multi-speaker expressive voiceover, Preston Blair lip-sync, line boil, procedural Foley, and Visual QA contact sheet.
- **`samples/02-remotion-lottie-motion/`** — Remotion composition combining spring kinetic typography, procedural `@remotion/lottie` graphics, Rive/OpenStateMachine badge reactions, synced captions, and `16:9` / `9:16` framing.
- **`samples/03-manim-motioncanvas-explainer/`** — Hybrid STEM & architecture explainer combining Manim CE equations/vectors with Motion Canvas sequential diagrams, auto-ducked procedural bed, and full Visual QA report.

---

## Agent Platform Guides

- **Codex & Universal Agent Rules:** [`AGENTS.md`](AGENTS.md)
- **Muse AI & Muse Code Guide:** [`MUSE.md`](MUSE.md) and [`skills/emotion/muse/`](skills/emotion/muse/)
- **Gemini CLI & Antigravity (`agy`) Guide:** [`GEMINI.md`](GEMINI.md)
- **Claude Code Guide:** [`CLAUDE.md`](CLAUDE.md)
- **DeepSeek (Local Ollama R1 / API / OpenCode) Guide:** [`DEEPSEEK.md`](DEEPSEEK.md) and [`skills/emotion/deepseek/`](skills/emotion/deepseek/)

## Repository Layout

```text
emotion/
├── bin/emotion.mjs                 # Unified CLI (doctor, setup-voices, run, swarm-plan, render, qa, install-skill)
├── install.sh                      # One-command installer for Codex, Muse AI, Gemini/Antigravity, Claude
├── packages/
│   ├── core/                       # Easing, springs, Camera2D, CharacterRig2D, drawn, Lottie, Rive bridge
│   ├── audio/                      # Kokoro/Piper/say TTS, emotion prosody, lip-sync visemes, procedural SFX/music
│   ├── remotion-studio/            # Remotion OSS compositions (EmotionMain, EmotionLandscape, EmotionPortrait)
│   ├── motion-canvas-studio/       # Motion Canvas scenes + deterministic headless frame exporter
│   ├── manim-studio/               # Manim CE math/vector scenes + FFmpeg audio/caption muxer
│   └── qa/                         # ffprobe, ebur128 loudness, blank/freeze pixel checks, contact-sheet generator
├── samples/                        # 3 showcase projects with rendered MP4s & Visual QA contact sheets
├── skills/emotion/                 # Portable Agent Skill (Codex, Muse AI, Gemini/Antigravity, Claude)
├── AGENTS.md                       # Codex / agent engineering contract
├── CLAUDE.md                       # Claude Code instructions
├── DEEPSEEK.md                     # DeepSeek (Ollama R1 / API / OpenCode) guide
├── GEMINI.md                       # Gemini CLI / Antigravity instructions
├── MUSE.md                         # Muse AI / Muse Code guide
├── README.md                       # This file
└── LICENSE                         # MIT License
```

## Contributing & Community

Contributions are welcome — from new character rigs and procedural SFX to Remotion/Manim templates and showcase videos:

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Share your creations via a [Showcase Submission](https://github.com/xanyl/emotion/issues/new?template=showcase_submission.yml)

## License

MIT License — see [`LICENSE`](LICENSE). Open-source contributions welcome at [`github.com/xanyl/emotion`](https://github.com/xanyl/emotion).
