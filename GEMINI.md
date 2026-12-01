# GEMINI.md — eMotion Video Studio for Gemini CLI & Antigravity (`agy`)

Project instructions automatically discovered by **Gemini CLI** and **Google Antigravity (`agy`)**.

## 1. Installing `emotion` for Gemini & Antigravity

```bash
./install.sh --gemini
# or install across Codex, Muse AI/Code, Gemini CLI, and Antigravity at once:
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

## 2. Zero-Touch Pipeline & Voice Setup

1. **Verify local toolchain:** `node bin/emotion.mjs doctor`
2. **Cache free offline neural voices (Kokoro-ONNX v1.0 & Piper ONNX):**
   ```bash
   node bin/emotion.mjs setup-voices
   ```
3. **Run zero-touch video production (`emotion run`):**
   ```bash
   node bin/emotion.mjs run <manifest.json> --out <output.mp4>
   ```
   Executes offline multi-speaker TTS with expressive emotion tags (`neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`), spectral Preston Blair `visemes.json`, semantic `.srt`/`.vtt` captions, procedural Foley SFX + auto-ducked `-16 LUFS` music bed, engine rendering (`drawn`, `remotion`, `motion-canvas`, `manim`, `rive`, `hybrid`), FFmpeg muxing, and automated Visual QA.

## 3. Mandatory Engineering & QA Rules

- **Zero Paid Media APIs:** Only local open-source tools are allowed (`packages/core`, `packages/audio`, `packages/remotion-studio`, `packages/motion-canvas-studio`, `packages/manim-studio`, `packages/qa`, `ffmpeg`). Never request or invoke paid TTS, video, or image generation APIs.
- **Audio-First Lip-Sync:** Always build audio + `visemes.json` + `captions.json` before locking scene frame counts.
- **Native Aspect Ratios:** Render natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas (`packages/core/src/camera.mjs`).
- **Agent-in-the-Loop Visual QA:** Always run `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>` and inspect the generated `contact-sheet.png` directly before reporting completion.

## 4. `/swarm` Parallel Production

For multi-scene videos (`>15s` or `3+` scenes), generate a sharded scene manifest via `node bin/emotion.mjs swarm-plan` and coordinate parallel workers (`@director`, `@voice-lipsync`, `@scene-<id>`, `@sound-designer`, `@qa-verifier`) using [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md).

## 5. Skill Entrypoint & Progressive References

- Entrypoint: [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md)
- References (`skills/emotion/references/01..13`): Remotion, Motion/Easing, Character Rigging, SVG/Lottie, Camera/Safe Areas, Sound Design, Offline Lip-Sync, Drawn Cel Workflow, Visual QA, Motion Canvas, Manim CE, Rive/Open State Machines, and `/swarm` Workflow.
