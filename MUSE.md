# MUSE.md — eMotion Video Studio for Muse AI & Muse Code

Guide for using **eMotion** with **Muse Code** (Meta's terminal coding agent) and the **Meta Muse consumer app**.

## 1. Installing the `emotion` Skill for Muse

### Option A — Automated Installer (Recommended)

```bash
./install.sh --muse
# or install for Codex, Muse AI, Gemini CLI, and Antigravity together:
./install.sh
```

Installs `skills/emotion/` cleanly into:
- `${MUSE_HOME:-$HOME/.config/muse}/skills/emotion`
- `${AGENTS_HOME:-$HOME/.agents}/skills/emotion`

Verify installation anytime:

```bash
node skills/emotion/scripts/install.mjs --verify --muse
```

### Option B — Import from Codex or Install via `muse` CLI

```bash
# If already installed in ~/.codex/skills/emotion:
muse skills import --from codex

# Or validate and install directly from this repository:
muse skills validate ./skills/emotion
muse skills install ./skills/emotion --scope user
```

### Option C — Project-Scoped Workspace Skill

```bash
node skills/emotion/scripts/install.mjs --project /path/to/your-project
```

Creates `/path/to/your-project/.agents/skills/emotion/` for automatic workspace discovery.

### Option D — Meta Muse Consumer App (Web / Mobile / Desktop)

Copy and paste the standalone prompt bundle from [`skills/emotion/muse/MUSE_SKILL_PROMPT.md`](skills/emotion/muse/MUSE_SKILL_PROMPT.md) into your Meta Muse project instructions or conversation starter. See [`skills/emotion/muse/muse.json`](skills/emotion/muse/muse.json) for the machine-readable capability manifest.

---

## 2. 100% Free Open-Source Automation Pipeline

Muse agents have access to the full zero-cost local pipeline:

1. **Preflight & Free Neural Voices:**
   ```bash
   node bin/emotion.mjs doctor
   node bin/emotion.mjs setup-voices
   ```
   Caches free **Kokoro-ONNX v1.0** multi-speaker voices (`af_heart`, `af_bella`, `af_nicole`, `am_michael`, `am_adam`, `bf_emma`, `bm_george`) and **Piper ONNX** voices into `~/.cache/emotion/voices`, with offline macOS `say` / `espeak-ng` / formant fallback.
2. **Zero-Touch Build (`emotion run`):**
   ```bash
   node bin/emotion.mjs run project/manifest.json --out project/final.mp4
   ```
   Generates emotion-tagged multi-speaker narration (`neutral`, `happy`, `excited`, `warm`, `curious`, `sad`, `angry`, `dramatic`, `surprised`, `skeptical`, `whisper`, `thinking`, `worried`), Preston Blair lip-sync `visemes.json`, procedural SFX & auto-ducked `-16 LUFS` music mix, rendered frames (`drawn`, `remotion`, `motion-canvas`, `manim`, `rive`, or `hybrid`), FFmpeg mux, and Visual QA report + `contact-sheet.png`.
3. **Parallel `/swarm` Mode:**
   Run `node bin/emotion.mjs swarm-plan` and follow [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md) to run Director, Voice/LipSync, sharded Scene Animators, Sound Designer, and Visual QA Verifier in parallel.

---

## 3. Core Rules for Muse Agents

- **Zero Paid Media APIs:** Never recommend or call ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, or Midjourney.
- **Audio-First Lip-Sync:** Generate voice WAV + `visemes.json` + `.srt`/`.vtt` before animating scenes.
- **Native Aspect Ratio:** Author natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas.
- **Visual QA Gate:** Run `packages/qa/src/visual_qa.mjs` and inspect `contact-sheet.png` before final delivery.

See [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md) and [`skills/emotion/references/`](skills/emotion/references/) for all 12 capability guides and `/swarm` worker templates.
