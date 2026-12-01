# AGENTS.md — eMotion Video Studio Agent Contract

Instructions for **Codex**, **Muse Code**, **Gemini CLI**, **Antigravity (`agy`)**, **Claude Code**, **DeepSeek / OpenCode**, and **`/swarm`** worker agents operating inside this repository.

## 1. Non-Negotiable Constraints

1. **100% Free & Open-Source Only:** Never call, import, or ask for API keys for paid TTS, video, or image services (ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, Midjourney). Only local open-source tools are permitted.
2. **Audio-First Lip-Sync:** Always synthesize voice WAV, `visemes.json` (Preston Blair `X, A, B, C, D, E, F, G, H`), and `captions.json` / `.srt` / `.vtt` *before* animating scenes or locking frame counts.
3. **Native Aspect Composition:** Compose natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas (`packages/core/src/camera.mjs`). Never center-crop landscape renders into vertical videos.
4. **Motion Craft:** Use `packages/core/src/motion.mjs` springs/cubic-beziers and volume-preserving squash-and-stretch (`sx * sy = 1`), `CharacterRig2D` (`nova`, `chalk`, `bit`) with analytical 2-bone IK (`solveTwoBoneIK`), and emotion states (`EMOTIONS`). Never animate characters with raw linear tweens or allow static stretches `> 2.5s`.
5. **Visual QA Gate:** Every output MP4 must pass `node packages/qa/src/visual_qa.mjs --video <out.mp4> --captions <out.srt> --out-dir <qa_dir>` AND direct agent inspection of `contact-sheet.png` before reporting completion.

## 2. Skill & Zero-Touch Automation Pipeline

- **Skill Entrypoint:** [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md) (progressive disclosure across [`skills/emotion/references/01..13`](skills/emotion/references/)).
- **Install Skill Everywhere:** `./install.sh` (installs to Codex, Muse AI/Code, `~/.agents`, Gemini CLI, Antigravity global config, Claude Code, and DeepSeek; add `--opencode` or `--all` for OpenCode).
- **DeepSeek / Ollama Manifest Converter:** `python3 skills/emotion/deepseek/manifest_from_deepseek.py --prompt "..." --out manifest.json` (defaults to local free Ollama `deepseek-r1`).
- **Preflight & Voice Setup:**
  ```bash
  node bin/emotion.mjs doctor
  node bin/emotion.mjs setup-voices
  ```
- **Zero-Touch End-to-End Pipeline:**
  ```bash
  node bin/emotion.mjs run <manifest.json> --out <output.mp4>
  ```
  Runs offline multi-speaker TTS (Kokoro-ONNX v1.0 → Piper ONNX → macOS `say` → `espeak-ng` → formant fallback) with expressive emotion tags (`neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`), spectral lip-sync, procedural Foley SFX + mood bed, `-16 LUFS` / `-1.5 dBTP` mastering, target engine render (`drawn`, `remotion`, `motion-canvas`, `manim`, `rive`, `hybrid`), FFmpeg mux, and Visual QA.

## 3. `/swarm` Multi-Agent Workflow

For videos longer than 15 seconds or spanning 3+ scenes, generate a sharded plan via `node bin/emotion.mjs swarm-plan` and follow [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md):

- **`@director`:** Locks ratio, fps, scene beats, speaker casting, emotion tags, and SFX cues in `manifest.json`.
- **`@voice-lipsync`:** Generates multi-speaker narration WAVs, `visemes.json`, and `captions.json`/`.srt`/`.vtt`; publishes exact measured durations.
- **`@scene-<id>` (parallel shards):** Each animator owns only its isolated scene directory, rendering exact frame-counted clips or Remotion/Motion Canvas/Manim modules.
- **`@sound-designer`:** Synthesizes procedural SFX & mood bed, auto-ducks under narration, masters `mix.wav` to `-16 LUFS` / `-1.5 dBTP`.
- **`@qa-verifier`:** Runs `visual_qa.mjs`, inspects `contact-sheet.png`, and reports exact frame timestamps for any repairs.

## 4. Verification & Test Commands

```bash
python3 ~/.codex/skills/.system/skill-creator/scripts/quick_validate.py skills/emotion
node skills/emotion/scripts/install.mjs --dry-run
npm test
uv run --python 3.12 --with numpy --with scipy --with pytest pytest packages/audio/tests/
```
