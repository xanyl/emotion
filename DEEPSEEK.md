# DEEPSEEK.md — eMotion Video Studio for DeepSeek & OpenCode

Guide for using **eMotion** with **DeepSeek** (100% free local **Ollama `deepseek-r1` / `deepseek-coder`**, **DeepSeek Chat / Web / R1 / V3**, **OpenCode**, **Cline**, and **Roo Code**).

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

## 2. Prompt-to-Video via Local Free Ollama DeepSeek (Zero Paid APIs)

Convert any natural-language video idea directly into a validated eMotion `manifest.json` using [`skills/emotion/deepseek/manifest_from_deepseek.py`](skills/emotion/deepseek/manifest_from_deepseek.py) (zero third-party Python dependencies; defaults to `http://localhost:11434/v1` with `deepseek-r1`):

```bash
# 1. Start local Ollama DeepSeek (100% free & offline)
ollama pull deepseek-r1

# 2. Generate a validated eMotion manifest.json from your prompt
python3 skills/emotion/deepseek/manifest_from_deepseek.py \
  --prompt "30s 16:9 explainer on how springs beat linear tweens with Nova and Chalk" \
  --ratio 16:9 \
  --engine hybrid \
  --out project/manifest.json

# 3. Cache free offline neural voices (Kokoro-ONNX v1.0 & Piper ONNX) once
node bin/emotion.mjs setup-voices

# 4. Run zero-touch end-to-end video creation + Visual QA
node bin/emotion.mjs run project/manifest.json --out project/final.mp4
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

`manifest_from_deepseek.py` automatically strips DeepSeek-R1 `<think>...</think>` blocks and markdown code fences, validates `ratio`, `fps`, `engine`, `character`, `speaker`, `emotion`, and `sfx` names, and can also validate existing manifests offline via `--validate path/to/manifest.json`.

## 3. DeepSeek Web / Cline / Roo Code / OpenCode Prompt & Tool Schema

- **Copy-Paste Prompt Bundle:** [`skills/emotion/deepseek/DEEPSEEK_SKILL_PROMPT.md`](skills/emotion/deepseek/DEEPSEEK_SKILL_PROMPT.md)
- **OpenAI-Compatible Function Tool & Manifest Schema:** [`skills/emotion/deepseek/deepseek.json`](skills/emotion/deepseek/deepseek.json)
- **Skill Entrypoint & `/swarm` Guide:** [`skills/emotion/SKILL.md`](skills/emotion/SKILL.md) and [`skills/emotion/references/13-swarm-workflow.md`](skills/emotion/references/13-swarm-workflow.md)
