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
- **Progressive References:** Read only the relevant guide(s) in [`skills/emotion/references/`](skills/emotion/references/) (`01` Remotion Cinema Scenes, `02` Motion/Easing, `03` Character Rigging, `04` SVG/Lottie, `05` Camera/Safe Areas, `06` Sound & Retention SFX, `07` Offline Lip-Sync & Word Captions, `08` Drawn Cel Workflow, `09` Visual QA, `10` Motion Canvas, `11` Manim CE, `12` Rive/OpenStateMachine, `13` `/swarm` Workflow, `14` YouTube Series Automation & Hardware).

## 3. Zero-Touch & YouTube Series Production Pipeline

1. **Preflight, Hardware Profile & Voice Setup:**
   ```bash
   node bin/emotion.mjs doctor
   node bin/emotion.mjs profile
   node bin/emotion.mjs setup-voices
   ```
   Detects OS/GPU/VRAM (`h264_nvenc` tuned for 4 GB VRAM laptops like Dell G5 5587 GTX 1050 Ti with `--concurrency <= 2`, `h264_videotoolbox` on macOS, `h264_vaapi` on Linux, automatic `libx264` fallback) and caches free **Kokoro-ONNX v1.0** & **Piper ONNX** voices in `~/.cache/emotion/voices` (falls back to macOS `say`, Windows PowerShell SAPI, `espeak-ng`, or formant synth).
2. **Prompt -> Cinema Scene Manifest -> Video -> YouTube Pack:**
   ```bash
   node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json
   node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal
   node bin/emotion.mjs youtube project/manifest.json --out project/
   ```
   Expands short prompts into 10 Cinema Scene archetypes (`hook_kinetic`, `dialogue_stage`, `data_chart`, `vs_split`, `code_terminal`, `timeline_flow`, `callout_stat`, `broll_kenburns`, `manim_math`, `motion_diagram`) with word-highlight captions (`cue.words`), retention SFX (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`), `-16 LUFS` mastering, `1280x720` `thumbnail.png`, `youtube-metadata.{json,md}`, and native `9:16` `short-9x16.mp4`.
3. **Curated Daily Series Automation:**
   ```bash
   node bin/emotion.mjs series init ./series.json --name "Tech Explained" --cast "nova,atlas"
   node bin/emotion.mjs series add ./series.json --prompt "black holes"
   node bin/emotion.mjs series list ./series.json
   node bin/emotion.mjs daily ./series.json
   ```
   Outputs to `outbox/YYYY-MM-DD-epXX-<slug>/`. Daily scheduler scripts: `scripts/schedule-windows.ps1`, `scripts/schedule-linux.sh`, `scripts/schedule-macos.sh`.

## 4. Non-Negotiable Constraints

- **100% Free & Open-Source Only:** Never call or request keys for paid TTS, video, or image APIs (ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, Midjourney).
- **Audio-First Word Lip-Sync:** Always build voice audio + `visemes.json` + `captions.json` (with `words`) before locking scene frame counts.
- **Native Aspect Composition:** Render natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas — never center-crop `16:9` into `9:16`.
- **Visual QA Gate:** Always run `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>` and inspect `contact-sheet.png` directly before reporting completion.

## 5. Parallel `/swarm` Production

For multi-scene videos (`>15s` or `3+` scenes), generate a sharded scene plan via `node bin/emotion.mjs swarm-plan` and coordinate parallel workers (`@director`, `@voice-lipsync`, `@scene-<id>`, `@sound-designer`, `@qa-verifier`) using [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md).
