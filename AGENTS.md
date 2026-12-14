# AGENTS.md — eMotion Video Studio Agent Contract

Instructions for **Codex**, **Muse Code**, **Gemini CLI**, **Antigravity (`agy`)**, **Claude Code**, **DeepSeek / OpenCode**, and **`/swarm`** worker agents operating inside this repository.

## 1. Non-Negotiable Constraints

1. **100% Free & Open-Source Only:** Never call, import, or ask for API keys for paid TTS, video, or image services (ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, Midjourney). Only local open-source tools and API-keyless Wikimedia/Iconify asset lookups (`packages/core/src/assets_fetcher.mjs`) are permitted.
2. **Audio-First Word Lip-Sync:** Always synthesize voice WAV, `visemes.json` (Preston Blair `X, A, B, C, D, E, F, G, H`), and `captions.json` (with monotonic energy-aligned `words` timestamps) / `.srt` / `.vtt` *before* animating scenes or locking frame counts.
3. **Native Aspect Composition:** Compose natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas (`packages/core/src/camera.mjs`). Never center-crop landscape renders into vertical videos (`packages/youtube/src/shorts_extractor.mjs` re-renders natively in `9:16`).
4. **Hardware-Safe Encoding & Concurrency:** Respect `packages/core/src/hardware.mjs` (`node bin/emotion.mjs profile`): use detected hardware encoder (`h264_nvenc` / `h264_videotoolbox` / `h264_vaapi` with automatic `libx264` fallback) and cap Remotion concurrency (`<= 2` on `<= 4 GB` VRAM hosts like Dell G5 5587 GTX 1050 Ti).
5. **Motion Craft & Cinema Scenes:** Use `packages/core/src/motion.mjs` springs/cubic-beziers and volume-preserving squash-and-stretch (`sx * sy = 1`), `CharacterRig2D` (`nova`, `chalk`, `bit`) with analytical 2-bone IK (`solveTwoBoneIK`), `EMOTIONS`, and the 10 Cinema Scene archetypes (`hook_kinetic`, `dialogue_stage`, `data_chart`, `vs_split`, `code_terminal`, `timeline_flow`, `callout_stat`, `broll_kenburns`, `manim_math`, `motion_diagram`). Never animate characters with raw linear tweens or allow static stretches `> 2.5s`.
6. **Visual QA Gate:** Every output MP4 must pass `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>` AND direct agent inspection of `contact-sheet.png` before reporting completion.

## 2. Skill, Prompt Expansion & Series Automation Pipeline

- **Skill Entrypoint:** [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md) (progressive disclosure across [`skills/emotion/references/01..14`](skills/emotion/references/)).
- **Install Skill Everywhere:** `./install.sh` (installs to Codex, Muse AI/Code, `~/.agents`, Gemini CLI, Antigravity global config, Claude Code, and DeepSeek; add `--opencode` or `--all` for OpenCode).
- **Hardware & Preflight:**
  ```bash
  node bin/emotion.mjs doctor
  node bin/emotion.mjs profile
  node bin/emotion.mjs setup-voices
  ```
- **Prompt -> Retention Manifest -> Video -> YouTube Growth Pack:**
  ```bash
  node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json
  node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal
  node bin/emotion.mjs youtube project/manifest.json --out project/
  ```
  Or via DeepSeek / Ollama converter: `python3 skills/emotion/deepseek/manifest_from_deepseek.py --prompt "..." --out manifest.json`.
  `emotion run` executes offline multi-speaker TTS (Kokoro-ONNX v1.0 → Piper ONNX → macOS `say` → Windows PowerShell SAPI → `espeak-ng` → formant fallback) with expressive emotion tags (`neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`), spectral lip-sync + `cue.words`, procedural Foley & retention SFX (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`), `-16 LUFS` / `-1.5 dBTP` mastering, target engine render, FFmpeg mux, and Visual QA.
- **Curated Daily Series Automation (`packages/automation/`):**
  ```bash
  node bin/emotion.mjs series init ./series.json --name "Tech Explained" --cast "nova,atlas"
  node bin/emotion.mjs series add ./series.json --prompt "black holes"
  node bin/emotion.mjs series list ./series.json
  node bin/emotion.mjs daily ./series.json
  ```
  Produces `outbox/YYYY-MM-DD-epXX-<slug>/` (`final-16x9.mp4`, `short-9x16.mp4`, `thumbnail.png`, `youtube-metadata.json`, `youtube-metadata.md`). Cross-platform schedulers: `scripts/schedule-windows.ps1`, `scripts/schedule-linux.sh`, `scripts/schedule-macos.sh`.

## 3. `/swarm` Multi-Agent Workflow

For videos longer than 15 seconds or spanning 3+ scenes, generate a sharded plan via `node bin/emotion.mjs swarm-plan` and follow [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md):

- **`@director`:** Locks ratio, fps, 0–5 s `hook_kinetic` cold open, 2.5–4.0 s beat pacing across Cinema archetypes, speaker casting, emotion tags, and retention SFX cues in `manifest.json`.
- **`@voice-lipsync`:** Generates multi-speaker narration WAVs, `visemes.json`, and `captions.json` (with monotonic `words`)/`.srt`/`.vtt`; publishes exact measured durations.
- **`@scene-<id>` (parallel shards):** Each animator owns only its isolated scene directory, rendering exact frame-counted clips or Remotion/Motion Canvas/Manim modules.
- **`@sound-designer`:** Synthesizes procedural Foley + retention SFX & mood bed, auto-ducks under narration, masters `mix.wav` to `-16 LUFS` / `-1.5 dBTP`.
- **`@qa-verifier`:** Runs `visual_qa.mjs`, inspects `contact-sheet.png` (and `thumbnail.png`), and reports exact frame timestamps for any repairs.

## 4. Verification & Test Commands

```bash
python3 ~/.codex/skills/.system/skill-creator/scripts/quick_validate.py skills/emotion
node skills/emotion/scripts/install.mjs --dry-run
npm test
node --test packages/director/tests/*.test.mjs packages/youtube/tests/*.test.mjs packages/automation/tests/*.test.mjs
uv run --python 3.12 --with numpy --with scipy --with pytest pytest packages/audio/tests/
```
