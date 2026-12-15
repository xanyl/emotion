# eMotion — Open-Source AI Animation & YouTube Series Studio

[![eMotion CI](https://github.com/xanyl/emotion/actions/workflows/ci.yml/badge.svg)](https://github.com/xanyl/emotion/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release v0.1.0](https://img.shields.io/github/v/release/xanyl/emotion)](https://github.com/xanyl/emotion/releases)

**100% Free & Open-Source** multi-engine AI animation, autonomous prompt-to-YouTube director, Cinema Scene Grammar, voiceover, offline word-level lip-sync, procedural sound design, daily series automation, and automated Visual QA pipeline — built for **Codex**, **Muse AI / Muse Code**, **Gemini CLI / Antigravity (`agy`)**, **Claude Code**, **DeepSeek (Ollama R1/Qwen/V3, OpenCode, Cline/Roo)**, and **`/swarm`** multi-agent workflows across **Windows 11**, **Linux**, and **macOS**.

> **Zero Paid Media APIs:** Only your coding agent (or free local Ollama) drives the pipeline. All voice synthesis (Kokoro-ONNX v1.0, Piper ONNX, macOS `say`, Windows PowerShell `SpeechSynthesizer` SAPI, `espeak-ng`), animation engines (Remotion OSS, Motion Canvas, Manim CE, Lottie, Rive/Open State Machine, Node Canvas2D/SVG), Wikimedia/Iconify media fetching, Foley/retention SFX & music beds, and Visual QA run locally and free under open-source licenses.

---

## Showcase Samples (100% Free & Offline Rendered)

| 1. Drawn Rig & Multi-Speaker Lip-Sync (`16:9`) | 2. Native Portrait Remotion + Lottie + Rive (`9:16`) | 3. Hybrid Motion Canvas + Manim CE (`16:9`) | 5. eMotion v3 Cinema + YouTube Growth (`16:9` & `9:16`) |
| :---: | :---: | :---: | :---: |
| ![Sample 01 Preview](samples/01-emotion-rig-lipsync/preview.gif) | ![Sample 02 Preview](samples/02-remotion-lottie-motion/preview.gif) | ![Sample 03 Preview](samples/03-manim-motioncanvas-explainer/preview.gif) | ![Sample 05 Preview](samples/05-cinema-youtube-growth/preview.gif) |
| Kokoro `nova`/`atlas`/`spark` · `CharacterRig2D` · Line Boil · `-16.3 LUFS` | Remotion v4 · `@remotion/lottie` · `OpenStateMachine` · `-16.3 LUFS` | Motion Canvas v3 + Manim CE v0.22 · `sage`/`nova` · `-16.1 LUFS` | All 10 Cinema Scenes (`ManimMathScene` + `MotionDiagramScene`) · Thumbnail + `9:16` Short · `-16.3 LUFS` |
| [Watch MP4](samples/01-emotion-rig-lipsync/out/final.mp4) · [QA Sheet](samples/01-emotion-rig-lipsync/out/qa/contact-sheet.png) | [Watch MP4](samples/02-remotion-lottie-motion/out/final.mp4) · [QA Sheet](samples/02-remotion-lottie-motion/out/qa/contact-sheet.png) | [Watch MP4](samples/03-manim-motioncanvas-explainer/out/final.mp4) · [QA Sheet](samples/03-manim-motioncanvas-explainer/out/qa/contact-sheet.png) | [Thumbnail](samples/05-cinema-youtube-growth/thumbnail.png) · [Short GIF](samples/05-cinema-youtube-growth/short-preview.gif) · [YouTube SEO](samples/05-cinema-youtube-growth/youtube-metadata.md) · [QA Sheet](samples/05-cinema-youtube-growth/qa-contact-sheet.png) |

See [`samples/README.md`](samples/README.md), browse the [Live Showcase Page](https://xanyl.github.io/emotion/), or download standalone assets from the [v0.1.0 Release](https://github.com/xanyl/emotion/releases/tag/v0.1.0).

```mermaid
flowchart LR
  P["Vague Prompt / series.json / /swarm"] --> D["Intent & Retention Director (emotion expand)"]
  D --> A["Offline Multi-Speaker TTS (Kokoro / Piper / say / SAPI)"]
  A --> V["Preston Blair Visemes + Word Captions + Retention SFX & -16 LUFS Mix"]
  V --> E{"Cinema Scene & Engine Router"}
  E --> E1["Remotion 10 Cinema Archetypes + WordHighlightCaptions"]
  E --> E2["Drawn + 2-Bone IK / Rive"]
  E --> E3["Motion Canvas + Manim CE"]
  E1 & E2 & E3 --> Y["YouTube Growth Factory (16:9 + 9:16 Short + 1280x720 Thumb + SEO)"]
  Y --> Q["Automated Visual QA + Contact Sheet"]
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

### 2. Install Dependencies, Check Environment & Inspect Hardware Profile

```bash
npm install
npm run doctor              # runs: node bin/emotion.mjs doctor
node bin/emotion.mjs profile
```

`emotion profile` auto-detects Windows 11, Linux, and macOS CPU/RAM/GPU/VRAM (`nvidia-smi`, Apple VideoToolbox, Linux VAAPI) — tuning **4 GB VRAM laptops (e.g. Dell G5 5587 GTX 1050 Ti)** to `h264_nvenc` (with automatic `libx264` fallback), safe Remotion `--concurrency <= 2`, and `qwen2.5:3b` / `deepseek-r1:7b` for local Ollama (scaling up to `qwen2.5:14b` on `>= 8 GB` VRAM).

### 3. Auto-Fetch Free Neural Voices (`Kokoro-ONNX v1.0` & `Piper ONNX`)

```bash
node bin/emotion.mjs setup-voices
```

Downloads open-weight **Kokoro-ONNX v1.0** multi-speaker neural voices (`af_heart`, `af_bella`, `af_nicole`, `am_michael`, `am_adam`, `bf_emma`, `bm_george`) and **Piper ONNX** models into `~/.cache/emotion/voices` (override with `EMOTION_VOICES_DIR`). Falls back automatically to macOS `say`, Windows PowerShell `SpeechSynthesizer` SAPI, `espeak-ng`, or deterministic formant synthesis when offline.

### 4. Prompt-to-YouTube & Curated Daily Series (`expand`, `run`, `youtube`, `series`, `daily`)

```bash
# Expand even a 2-3 word prompt into a retention-engineered Cinema Scene manifest
node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json

# Zero-touch end-to-end build (auto-heals caption lengths/contrast on retry)
node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal

# Generate 1280x720 thumbnail.png, youtube-metadata.{json,md}, and native 9:16 short-9x16.mp4
node bin/emotion.mjs youtube project/manifest.json --out project/
```

Or automate a **curated daily YouTube series** (`outbox/YYYY-MM-DD-epXX-<slug>/`):

```bash
node bin/emotion.mjs series init ./series.json --name "Space Bites" --cast "nova,atlas" --style cinema-dark --engine remotion
node bin/emotion.mjs series add ./series.json --prompt "black holes"
node bin/emotion.mjs series list ./series.json
node bin/emotion.mjs daily ./series.json

# Launch the zero-dependency Local Studio Dashboard (Outbox Inspector, Hardware Telemetry & Rig Workbench)
node bin/emotion.mjs preview --series ./series.json --outbox ./outbox
```

Schedule daily unattended runs across every OS:
- **Windows 11:** `.\scripts\schedule-windows.ps1 -SeriesPath ".\series.json" -Time "09:00"`
- **Linux (`systemd --user` / `cron`):** `./scripts/schedule-linux.sh --series ./series.json --time 09:00`
- **macOS (`launchd`):** `./scripts/schedule-macos.sh --series ./series.json --time 09:00`

---

## 100% Free & Open-Source Stack

| Layer | Open-Source Tools Used | Cost |
| :--- | :--- | :--- |
| **Intent & Retention Director** | `packages/director/` (`emotion expand`), local Ollama (`qwen2.5:3b`/`deepseek-r1`/`qwen2.5:14b`), deterministic heuristic fallback | Free / Offline |
| **Voiceover & Word Lip-Sync** | Kokoro-ONNX v1.0, Piper ONNX, macOS `say`, Windows PowerShell SAPI, `espeak-ng`, NumPy/SciPy spectral visemes + `cue.words` | Free / Offline |
| **Sound Design & Mastering** | NumPy/SciPy Foley + YouTube retention SFX (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`), auto-ducking, `-16 LUFS` `loudnorm` | Free / Offline |
| **Cinema Scene Grammar** | Remotion OSS **10** scene components (`hook_kinetic`, `dialogue_stage`, `data_chart`, `vs_split`, `code_terminal`, `timeline_flow`, `callout_stat`, `broll_kenburns`, `ManimMathScene` with `formula`/`curveType`/`variables`, `MotionDiagramScene` with `nodes`/`edges`), `WordHighlightCaptions` | Free / OSS |
| **2D Motion, Rigs & Drawn** | `@napi-rs/canvas`, pure JS springs/easings/2-bone IK, `CharacterRig2D` (`nova`, `chalk`, `bit`), seeded line boil, Wikimedia/Iconify fetcher | Free / OSS |
| **Diagram & Math Explainers** | Motion Canvas (`@motion-canvas/core`, `@motion-canvas/2d`), Manim CE (`manim`, `tectonic`), `@rive-app/canvas` + `OpenStateMachine` | Free / OSS |
| **YouTube Growth Factory** | `@napi-rs/canvas` `1280x720` thumbnails, SEO metadata/chapters/`pinnedComment` CTA/`shortsPitch`, native `9:16` Shorts (`shorts_extractor.mjs`), curated `series.json` + `emotion preview` Studio Dashboard | Free / OSS |
| **Hardware & Visual QA** | `hardware.mjs` (`h264_nvenc` / `h264_videotoolbox` / `h264_vaapi` / `libx264`), `ffprobe`, `ebur128`, Sharp pixel checks, `contact-sheet.png` | Free / OSS |

---

## Multi-Speaker Casting & Expressive Emotion Engine

Cast named speakers (`nova`, `atlas`, `narrator`, `sage`, `spark`, or custom Kokoro voice blends like `af_heart:0.70,af_bella:0.30`) and tag script lines with expressive emotion profiles:

- **Voice Emotion Tags (`emotion_prosody.py`):** `neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`
- **Visual Rig Emotions (`CharacterRig2D`):** `neutral`, `happy`, `excited`, `sad`, `angry`, `surprised`, `thinking`, `skeptical`, `worried` — driving brows, eyes, pupil gaze, natural blink cycles, posture lean, and Preston Blair mouth visemes (`X, A, B, C, D, E, F, G, H`).

---

## All 14 Capabilities + `/swarm` Parallel Workflow

Every capability has a dedicated progressive-disclosure guide inside [`skills/emotion/references/`](skills/emotion/references/):

| # | Capability | Reference Doc | Core Implementation |
| :-: | :--- | :--- | :--- |
| 1 | Remotion Cinema Scenes & Captions | [`01-remotion-agent-skills.md`](skills/emotion/references/01-remotion-agent-skills.md) | `packages/remotion-studio/` |
| 2 | Motion, Springs & 12 Principles | [`02-motion-and-easing.md`](skills/emotion/references/02-motion-and-easing.md) | `packages/core/src/motion.mjs` |
| 3 | Character Rigging & 2-Bone IK | [`03-character-rigging.md`](skills/emotion/references/03-character-rigging.md) | `packages/core/src/rig.mjs` |
| 4 | Procedural SVG & Lottie JSON | [`04-svg-lottie-animation.md`](skills/emotion/references/04-svg-lottie-animation.md) | `packages/core/src/lottie.mjs` |
| 5 | Virtual Camera, Parallax & Safe Areas | [`05-camera-and-composition.md`](skills/emotion/references/05-camera-and-composition.md) | `packages/core/src/camera.mjs` |
| 6 | Procedural Sound & Retention SFX | [`06-sound-design.md`](skills/emotion/references/06-sound-design.md) | `packages/audio/sound_design.py` |
| 7 | Offline TTS, Lip-Sync & Word Timings | [`07-offline-lip-sync.md`](skills/emotion/references/07-offline-lip-sync.md) | `packages/audio/tts_lipsync.py` |
| 8 | Hand-Drawn Cel & Line-Boil Workflow | [`08-drawn-animation-workflow.md`](skills/emotion/references/08-drawn-animation-workflow.md) | `packages/core/src/drawn.mjs` |
| 9 | Automated + Agent Visual QA Gate | [`09-visual-qa.md`](skills/emotion/references/09-visual-qa.md) | `packages/qa/src/visual_qa.mjs` |
| 10 | Motion Canvas Studio | [`10-motion-canvas.md`](skills/emotion/references/10-motion-canvas.md) | `packages/motion-canvas-studio/` |
| 11 | Manim CE Math & Vectors | [`11-manim.md`](skills/emotion/references/11-manim.md) | `packages/manim-studio/` |
| 12 | Rive & Open State Machines | [`12-rive.md`](skills/emotion/references/12-rive.md) | `packages/core/src/rive_bridge.mjs` |
| 13 | `/swarm` Multi-Agent Production | [`13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md) | `node bin/emotion.mjs swarm-plan` |
| 14 | YouTube Series Automation & Hardware | [`14-youtube-series-automation.md`](skills/emotion/references/14-youtube-series-automation.md) | `packages/director/`, `packages/youtube/`, `packages/automation/` |

---

## Showcase Samples (Rendered MP4 + Visual QA Contact Sheets)

Explore the end-to-end showcase projects and verified QA artifacts under `samples/`:

- **`samples/01-emotion-rig-lipsync/`** — Hand-drawn / `CharacterRig2D` dialogue showcase with multi-speaker expressive voiceover, Preston Blair lip-sync, line boil, procedural Foley, and Visual QA contact sheet.
- **`samples/02-remotion-lottie-motion/`** — Remotion composition combining spring kinetic typography, procedural `@remotion/lottie` graphics, Rive/OpenStateMachine badge reactions, synced captions, and `16:9` / `9:16` framing.
- **`samples/03-manim-motioncanvas-explainer/`** — Hybrid STEM & architecture explainer combining Manim CE equations/vectors with Motion Canvas sequential diagrams, auto-ducked procedural bed, and full Visual QA report.
- **`samples/04-attention-explainer/`** — Hybrid Motion Canvas + Manim CE transformer attention explainer with Kokoro-ONNX voices and Visual QA verification.
- **`samples/05-cinema-youtube-growth/`** — Flagship eMotion v3 Cinema Scene + YouTube Growth Factory showcase generated end to end via `series init` → `series add "attention transformers"` → `daily`, featuring all 10 Remotion scene components (`ManimMathScene`, `MotionDiagramScene`, etc.), `1280x720` thumbnail, `pinnedComment` SEO metadata, native `9:16` Short preview, and Visual QA contact sheet.

---

## Agent Platform Guides

- **Codex & Universal Agent Rules:** [`AGENTS.md`](AGENTS.md)
- **Muse AI & Muse Code Guide:** [`MUSE.md`](MUSE.md) and [`skills/emotion/muse/`](skills/emotion/muse/)
- **Gemini CLI & Antigravity (`agy`) Guide:** [`GEMINI.md`](GEMINI.md)
- **Claude Code Guide:** [`CLAUDE.md`](CLAUDE.md)
- **DeepSeek (Local Ollama R1 / Qwen / API / OpenCode) Guide:** [`DEEPSEEK.md`](DEEPSEEK.md) and [`skills/emotion/deepseek/`](skills/emotion/deepseek/)

## Repository Layout

```text
emotion/
├── bin/emotion.mjs                 # Unified CLI (doctor, profile, expand, youtube, series, daily, preview, render, run, qa, swarm-plan)
├── bin/preview_server.mjs          # Zero-dependency Local Studio Dashboard (Outbox Inspector, /api/profile, Rig Workbench)
├── install.sh                      # One-command installer for Codex, Muse AI, Gemini/Antigravity, Claude, DeepSeek
├── scripts/                        # Daily schedulers: schedule-windows.ps1, schedule-linux.sh, schedule-macos.sh
├── packages/
│   ├── core/                       # Easing, springs, Camera2D, CharacterRig2D, drawn, Lottie, Rive, hardware.mjs, assets_fetcher.mjs
│   ├── director/                   # Autonomous Intent & Retention Director (expandPromptToManifest, 10 Cinema archetypes)
│   ├── audio/                      # Kokoro/Piper/say/SAPI TTS, word-level captions, visemes, retention SFX, -16 LUFS mix
│   ├── remotion-studio/            # Remotion OSS Cinema Scenes (10 archetypes incl. ManimMathScene & MotionDiagramScene + WordHighlightCaptions)
│   ├── motion-canvas-studio/       # Motion Canvas scenes + deterministic headless frame exporter
│   ├── manim-studio/               # Manim CE math/vector scenes + FFmpeg audio/caption muxer
│   ├── youtube/                    # 1280x720 thumbnail.png, youtube-metadata.{json,md} (pinnedComment SEO), native 9:16 Shorts extractor
│   ├── automation/                 # Curated series.json manager, outbox inspector & daily autonomous episode runner
│   └── qa/                         # ffprobe, ebur128 loudness, blank/freeze pixel checks, contact-sheet generator
├── samples/                        # 5 showcase projects with rendered previews, YouTube packs & Visual QA contact sheets
├── skills/emotion/                 # Portable Agent Skill (Codex, Muse AI, Gemini/Antigravity, Claude, DeepSeek)
├── AGENTS.md                       # Codex / agent engineering contract
├── CLAUDE.md                       # Claude Code instructions
├── DEEPSEEK.md                     # DeepSeek (Ollama / API / OpenCode) guide
├── GEMINI.md                       # Gemini CLI / Antigravity instructions
├── MUSE.md                         # Muse AI / Muse Code guide
├── README.md                       # This file
└── LICENSE                         # MIT License
```

## Contributing & Community

Contributions are welcome — from new character rigs and Cinema Scene components to procedural SFX and showcase videos:

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Share your creations via a [Showcase Submission](https://github.com/xanyl/emotion/issues/new?template=showcase_submission.yml)

## License

MIT License — see [`LICENSE`](LICENSE). Open-source contributions welcome at [`github.com/xanyl/emotion`](https://github.com/xanyl/emotion).
