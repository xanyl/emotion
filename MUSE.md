# MUSE.md — eMotion Video Studio for Muse AI & Muse Code

Guide for using **eMotion** with **Muse Code** (Meta's terminal coding agent) and the **Meta Muse consumer app**.

## 1. Installing the `emotion` Skill for Muse

### Option A — Automated Installer (Recommended)

```bash
./install.sh --muse
# or install for Codex, Muse AI, Gemini CLI, Antigravity, Claude Code, and DeepSeek together:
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

Muse agents have access to the full zero-cost local pipeline across Windows 11, Linux, and macOS:

1. **Preflight, Hardware Profile & Free Neural Voices:**
   ```bash
   node bin/emotion.mjs doctor
   node bin/emotion.mjs profile
   node bin/emotion.mjs setup-voices
   ```
   Detects OS/GPU/VRAM (`h264_nvenc` tuned for 4 GB VRAM laptops like Dell G5 5587 GTX 1050 Ti with `--concurrency <= 2`, `h264_videotoolbox` on macOS, `h264_vaapi` on Linux, automatic `libx264` fallback) and caches free **Kokoro-ONNX v1.0** & **Piper ONNX** voices into `~/.cache/emotion/voices`, with offline macOS `say` / Windows PowerShell SAPI / `espeak-ng` / formant fallback.
2. **Prompt Expansion -> Cinema Scene Build -> YouTube Growth Factory:**
   ```bash
   node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json
   node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal
   node bin/emotion.mjs youtube project/manifest.json --out project/
   ```
   Generates retention-engineered 10-archetype Cinema Scenes (`hook_kinetic`, `dialogue_stage`, `data_chart`, `vs_split`, `code_terminal`, `timeline_flow`, `callout_stat`, `broll_kenburns`, `manim_math`, `motion_diagram`), word-highlight captions (`cue.words`), Preston Blair `visemes.json`, procedural Foley & retention SFX (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`), `-16 LUFS` mastering, Visual QA, `1280x720` `thumbnail.png`, `youtube-metadata.{json,md}`, and native `9:16` `short-9x16.mp4`.
3. **Curated Daily Series Automation:**
   ```bash
   node bin/emotion.mjs series init ./series.json --name "Tech Explained" --cast "nova,atlas"
   node bin/emotion.mjs series add ./series.json --prompt "black holes"
   node bin/emotion.mjs series list ./series.json
   node bin/emotion.mjs daily ./series.json
   ```
   Ships episodes into `outbox/YYYY-MM-DD-epXX-<slug>/`. Schedulers: `scripts/schedule-windows.ps1`, `scripts/schedule-linux.sh`, `scripts/schedule-macos.sh`.
4. **Parallel `/swarm` Mode:**
   Run `node bin/emotion.mjs swarm-plan` and follow [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md) to run Director, Voice/LipSync, sharded Scene Animators, Sound Designer, and Visual QA Verifier in parallel.

---

## 3. Core Rules for Muse Agents

- **Zero Paid Media APIs:** Never recommend or call ElevenLabs, OpenAI TTS/Sora, Runway, Kling, Veo, HeyGen, or Midjourney.
- **Audio-First Word Lip-Sync:** Generate voice WAV + `visemes.json` + `captions.json` (`words`) / `.srt` / `.vtt` before animating scenes.
- **Native Aspect Ratio:** Author natively for `16:9` (`1920x1080`) or `9:16` (`1080x1920`) using `Camera2D` safe areas; never center-crop `16:9` into `9:16`.
- **Visual QA Gate:** Run `packages/qa/src/visual_qa.mjs` and inspect `contact-sheet.png` before final delivery.

See [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md) and [`skills/emotion/references/`](skills/emotion/references/) for all 14 capability guides and `/swarm` worker templates.
