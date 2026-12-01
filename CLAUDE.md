# CLAUDE.md — eMotion Video Studio for Claude Code

Project memory and instructions automatically discovered by **Claude Code**.

## 1. Installing the `emotion` Skill

```bash
./install.sh --claude
# or install across Codex, Muse AI, Gemini/Antigravity, Claude Code, and DeepSeek at once:
./install.sh
```

Installs [`skills/emotion/`](skills/emotion/) into `${CLAUDE_HOME:-$HOME/.claude}/skills/emotion` (plus `~/.agents/skills/emotion` when `--muse` or default install runs).

Verify installation anytime:

```bash
node skills/emotion/scripts/install.mjs --verify --claude
```

## 2. Skill Entrypoint & Progressive References

- **Skill Entrypoint:** [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md)
- **Progressive References:** Read only the relevant guide(s) in [`skills/emotion/references/`](skills/emotion/references/) (`01` Remotion, `02` Motion/Easing, `03` Character Rigging, `04` SVG/Lottie, `05` Camera/Safe Areas, `06` Sound Design, `07` Offline Lip-Sync, `08` Drawn Cel Workflow, `09` Visual QA, `10` Motion Canvas, `11` Manim CE, `12` Rive/OpenStateMachine, `13` `/swarm` Workflow).

## 3. Zero-Touch Production Pipeline

1. **Preflight & Voice Setup:**
   ```bash
   node bin/emotion.mjs doctor
   node bin/emotion.mjs setup-voices
   ```
   Caches free **Kokoro-ONNX v1.0** multi-speaker voices and **Piper ONNX** models locally in `~/.cache/emotion/voices` (falls back to macOS `say`, `espeak-ng`, or deterministic formant synthesis).
2. **End-to-End Video Build (`emotion run`):**
   ```bash
   node bin/emotion.mjs run <manifest.json> --out <output.mp4>
   ```
   Executes offline multi-speaker TTS with emotion tags (`neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`), Preston Blair spectral lip-sync (`visemes.json`), semantic captions (`.srt`/`.vtt`), procedural SFX + auto-ducked `-16 LUFS` / `-1.5 dBTP` bed, target engine render (`drawn`, `remotion`, `motion-canvas`, `manim`, `rive`, `hybrid`), FFmpeg mux, and automated Visual QA.

## 4. Non-Negotiable Constraints

- **100% Free & Open-Source Only:** Never call or request keys for paid TTS, video, or image APIs (ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, Midjourney).
- **Audio-First Lip-Sync:** Always build voice audio + `visemes.json` + `captions.json` before locking scene frame counts.
- **Native Aspect Composition:** Render natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas.
- **Visual QA Gate:** Always run `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>` and inspect `contact-sheet.png` directly before reporting completion.

## 5. Parallel `/swarm` Production

For multi-scene videos (`>15s` or `3+` scenes), generate a sharded scene plan via `node bin/emotion.mjs swarm-plan` and coordinate parallel workers (`@director`, `@voice-lipsync`, `@scene-<id>`, `@sound-designer`, `@qa-verifier`) using [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md).
