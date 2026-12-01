# Using `emotion` with Muse Code & Meta Muse AI

`skills/emotion` works natively across **Muse Code** (Meta's terminal coding agent), the shared **`.agents/skills/`** convention, and the **Meta Muse consumer app**.

## Option 1: One-Command Install (Recommended)

From the repository root:

```bash
./install.sh --muse
# or install for Codex, Muse AI, Gemini CLI, and Antigravity at once:
./install.sh
```

This copies `skills/emotion/` to:
- `${MUSE_HOME:-$HOME/.config/muse}/skills/emotion`
- `${AGENTS_HOME:-$HOME/.agents}/skills/emotion`

## Option 2: Import Directly from Codex in Muse Code

If you already installed `emotion` into Codex (`~/.codex/skills/emotion`), Muse Code can import it directly:

```bash
muse skills import --from codex
```

Or install/validate straight from this repository:

```bash
muse skills validate ./skills/emotion
muse skills install ./skills/emotion --scope user
```

## Option 3: Project-Scoped Installation

To bundle the skill inside a video workspace so Muse Code, Codex, and Antigravity pick it up automatically:

```bash
node skills/emotion/scripts/install.mjs --project /path/to/your-video-project
```

This creates `/path/to/your-video-project/.agents/skills/emotion/`.

## Option 4: Meta Muse Consumer App (No CLI)

In Meta Muse web/desktop/mobile environments without filesystem skill folders, paste the prompt bundle from [MUSE_SKILL_PROMPT.md](MUSE_SKILL_PROMPT.md) into your custom instructions or project system prompt.

## Verification

```bash
node skills/emotion/scripts/install.mjs --verify --muse
```

See [muse.json](muse.json) for the machine-readable Muse capability manifest and [../../MUSE.md](../../MUSE.md) for the full Muse workflow guide.
