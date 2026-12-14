# GEMINI.md — eMotion Video Studio for Gemini CLI & Antigravity (`agy`)

Project instructions automatically discovered by **Gemini CLI** and **Google Antigravity (`agy`)**.

## 1. Installing `emotion` for Gemini & Antigravity

```bash
./install.sh --gemini
# or install across Codex, Muse AI/Code, Gemini CLI, Antigravity, Claude Code, and DeepSeek at once:
./install.sh
```

Installs [`skills/emotion/`](skills/emotion/) into:
- `${GEMINI_HOME:-$HOME/.gemini}/skills/emotion` (Gemini CLI)
- `${GEMINI_HOME:-$HOME/.gemini}/config/skills/emotion` (Antigravity global discovery)
- Plus `${AGENTS_HOME:-$HOME/.agents}/skills/emotion` / workspace `.agents/skills/emotion` when `--muse` or `--project` is selected.

Verify installation anytime:

```bash
node skills/emotion/scripts/install.mjs --verify --gemini
```

## 2. Zero-Touch, Prompt-to-YouTube & Series Pipeline

1. **Verify toolchain, hardware profile & free neural voices:**
   ```bash
   node bin/emotion.mjs doctor
   node bin/emotion.mjs profile
   node bin/emotion.mjs setup-voices
   ```
   `profile` auto-tunes Windows 11 / Linux / macOS GPU encoding (`h264_nvenc` for 4 GB VRAM Dell G5 5587 GTX 1050 Ti with `--concurrency <= 2`, `h264_videotoolbox` on macOS, `h264_vaapi` on Linux, automatic `libx264` fallback) and recommends local Ollama models (`qwen2.5:3b` / `deepseek-r1:7b` / `qwen2.5:14b`).
2. **Expand vague prompt -> Render Cinema Scenes -> YouTube Growth Pack:**
   ```bash
   node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json
   node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal
   node bin/emotion.mjs youtube project/manifest.json --out project/
   ```
   Executes offline multi-speaker TTS (Kokoro-ONNX v1.0 / Piper / macOS `say` / Windows PowerShell SAPI / `espeak-ng`) with emotion tags, spectral Preston Blair `visemes.json`, word-level `captions.json` (`cue.words`) + `.srt`/`.vtt`, procedural Foley & retention SFX (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`), auto-ducked `-16 LUFS` music bed, 10 Cinema Scene archetypes (`hook_kinetic`, `dialogue_stage`, `data_chart`, `vs_split`, `code_terminal`, `timeline_flow`, `callout_stat`, `broll_kenburns`, `manim_math`, `motion_diagram`), Visual QA, `1280x720` `thumbnail.png`, `youtube-metadata.{json,md}`, and native `9:16` `short-9x16.mp4`.
3. **Curated Daily Series Automation (`packages/automation/`):**
   ```bash
   node bin/emotion.mjs series init ./series.json --name "Tech Explained" --cast "nova,atlas"
   node bin/emotion.mjs series add ./series.json --prompt "black holes"
   node bin/emotion.mjs series list ./series.json
   node bin/emotion.mjs daily ./series.json
   ```
   Produces `outbox/YYYY-MM-DD-epXX-<slug>/`. Daily scheduler scripts: `scripts/schedule-windows.ps1`, `scripts/schedule-linux.sh`, `scripts/schedule-macos.sh`.

## 3. Mandatory Engineering & QA Rules

- **Zero Paid Media APIs:** Only local open-source tools and API-keyless Wikimedia/Iconify media are allowed (`packages/core`, `packages/director`, `packages/audio`, `packages/remotion-studio`, `packages/motion-canvas-studio`, `packages/manim-studio`, `packages/youtube`, `packages/automation`, `packages/qa`, `ffmpeg`). Never request or invoke paid TTS, video, or image generation APIs.
- **Audio-First Word Lip-Sync:** Always build audio + `visemes.json` + `captions.json` (with `words`) before locking scene frame counts.
- **Native Aspect Ratios:** Render natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas (`packages/core/src/camera.mjs`) — never center-crop `16:9` into `9:16`.
- **Agent-in-the-Loop Visual QA:** Always run `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>` and inspect the generated `contact-sheet.png` directly before reporting completion.

## 4. `/swarm` Parallel Production

For multi-scene videos (`>15s` or `3+` scenes), generate a sharded scene manifest via `node bin/emotion.mjs swarm-plan` and coordinate parallel workers (`@director`, `@voice-lipsync`, `@scene-<id>`, `@sound-designer`, `@qa-verifier`) using [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md).

## 5. Skill Entrypoint & Progressive References

- Entrypoint: [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md)
- References (`skills/emotion/references/01..14`): Remotion Cinema Scenes, Motion/Easing, Character Rigging, SVG/Lottie, Camera/Safe Areas, Sound & Retention SFX, Offline Lip-Sync & Word Captions, Drawn Cel Workflow, Visual QA, Motion Canvas, Manim CE, Rive/Open State Machines, `/swarm` Workflow, and YouTube Series Automation & Hardware.
