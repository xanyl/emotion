# DEEPSEEK.md — eMotion Video Studio for DeepSeek & OpenCode

Guide for using **eMotion** with **DeepSeek** (100% free local **Ollama `qwen2.5:3b` / `deepseek-r1:7b` / `qwen2.5:14b`**, **DeepSeek Chat / Web / R1 / V3**, **OpenCode**, **Cline**, and **Roo Code**).

## 1. Installing the `emotion` Skill

```bash
./install.sh --deepseek
# or include OpenCode (~/.config/opencode/skills/emotion):
./install.sh --deepseek --opencode
# or install across Codex, Muse AI, Gemini/Antigravity, Claude Code, and DeepSeek:
./install.sh
```

Installs [`skills/emotion/`](skills/emotion/) into:
- `${DEEPSEEK_HOME:-$HOME/.deepseek}/skills/emotion`
- `${OPENCODE_HOME:-$HOME/.config/opencode}/skills/emotion` (with `--opencode` or `--all`)
- `${AGENTS_HOME:-$HOME/.agents}/skills/emotion` (with default / `--muse` / `--all`)

Verify anytime:

```bash
node skills/emotion/scripts/install.mjs --verify --deepseek
```

## 2. Prompt-to-YouTube via Local Free Ollama or Retention Director (Zero Paid APIs)

### Option A — Autonomous Retention Director (`emotion expand`)

Inspect your hardware (`emotion profile` recommends `qwen2.5:3b` or `deepseek-r1:7b` for 4 GB VRAM like Dell G5 5587 GTX 1050 Ti, or `qwen2.5:14b` for `>= 8 GB` VRAM), expand even a 2–3 word prompt into a 10-archetype Cinema Scene `manifest.json` (with automatic offline heuristic fallback when Ollama isn't running), render, and generate the YouTube Growth package:

```bash
# 1. Check OS, GPU/VRAM encoder & recommended Ollama model
node bin/emotion.mjs profile

# 2. Expand short prompt into a retention-engineered Cinema Scene manifest.json
node bin/emotion.mjs expand "why rockets use stages" --out project/manifest.json

# 3. Cache free offline neural voices (Kokoro-ONNX v1.0 & Piper ONNX) once
node bin/emotion.mjs setup-voices

# 4. Run zero-touch end-to-end video creation + Visual QA
node bin/emotion.mjs run project/manifest.json --out project/final-16x9.mp4 --auto-heal

# 5. Generate 1280x720 thumbnail.png, SEO metadata/chapters & native 9:16 Short
node bin/emotion.mjs youtube project/manifest.json --out project/
```

Or run a curated daily series (`emotion series init|add|list` + `emotion daily ./series.json`) into `outbox/YYYY-MM-DD-epXX-<slug>/` with `scripts/schedule-windows.ps1`, `scripts/schedule-linux.sh`, or `scripts/schedule-macos.sh`.

### Option B — Direct DeepSeek / Ollama Manifest Converter

Convert any natural-language video idea directly into a validated eMotion `manifest.json` using [`skills/emotion/deepseek/manifest_from_deepseek.py`](skills/emotion/deepseek/manifest_from_deepseek.py) (zero third-party Python dependencies; defaults to `http://localhost:11434/v1` with `deepseek-r1`):

```bash
# 1. Start local Ollama DeepSeek (100% free & offline; use qwen2.5:3b or deepseek-r1:7b on 4 GB VRAM)
ollama pull deepseek-r1

# 2. Generate a validated eMotion manifest.json from your prompt
python3 skills/emotion/deepseek/manifest_from_deepseek.py \
  --prompt "30s 16:9 explainer on how springs beat linear tweens with Nova and Chalk" \
  --ratio 16:9 \
  --engine hybrid \
  --out project/manifest.json
```

### Using DeepSeek API (Optional)

If you prefer the hosted DeepSeek endpoint (`https://api.deepseek.com/v1`), export `DEEPSEEK_API_KEY` and pass `--provider api`:

```bash
DEEPSEEK_API_KEY=... python3 skills/emotion/deepseek/manifest_from_deepseek.py \
  --provider api \
  --model deepseek-chat \
  --prompt "15s 9:16 short explaining Fourier transforms with Manim and Nova" \
  --ratio 9:16 \
  --out project/manifest.json
```

`manifest_from_deepseek.py` automatically strips DeepSeek-R1 `<think>...</think>` blocks and markdown code fences, validates `ratio`, `fps`, `engine`, `character`, `speaker`, `emotion`, `archetype`, `transition`, and `sfx` names (including retention SFX `riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`), and can also validate existing manifests offline via `--validate path/to/manifest.json`.

## 3. DeepSeek Web / Cline / Roo Code / OpenCode Prompt & Tool Schema

- **Copy-Paste Prompt Bundle:** [`skills/emotion/deepseek/DEEPSEEK_SKILL_PROMPT.md`](skills/emotion/deepseek/DEEPSEEK_SKILL_PROMPT.md)
- **OpenAI-Compatible Function Tool & Manifest Schema:** [`skills/emotion/deepseek/deepseek.json`](skills/emotion/deepseek/deepseek.json)
- **Skill Entrypoint, Series Automation & `/swarm` Guide:** [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md), [`skills/emotion/references/14-youtube-series-automation.md`](skills/emotion/references/14-youtube-series-automation.md), and [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md)
