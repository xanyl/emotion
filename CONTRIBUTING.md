# Contributing to eMotion

Thank you for helping grow **eMotion** — the 100% free, open-source AI animation & video studio!

## Non-Negotiable Principles

1. **Zero Paid Media APIs:** Never add dependencies or scripts that require paid TTS, video, or image API keys (ElevenLabs, Sora, Runway, Veo, HeyGen, Midjourney). Everything in `packages/` must run locally and free.
2. **Audio-First Lip-Sync:** Always synthesize voice WAV, `visemes.json`, and captions before locking scene durations.
3. **Visual QA Gate:** Any renderer or template change must pass `node packages/qa/src/visual_qa.mjs` (`passed: true`) with zero blank/frozen frames and readable safe-area captions.

## Great Ways to Contribute

- **New Character Rigs:** Add an original SVG/Canvas character preset to `packages/core/src/rig.mjs` with `EMOTIONS` and Preston Blair `VISEMES` support.
- **New Procedural SFX & Music Moods:** Add synthesized NumPy/SciPy sound effects or harmonic beds in `packages/audio/sound_design.py`.
- **New Engine Templates:** Add reusable scenes to `packages/remotion-studio/`, `packages/motion-canvas-studio/`, or `packages/manim-studio/`.
- **Community Showcases:** Render a short video with `emotion run` and open a **Showcase Submission** issue or PR!

## Local Verification Before Opening a PR

```bash
npm test
uv run --python 3.12 --with numpy --with scipy --with pytest pytest packages/audio/tests/
python3 ~/.codex/skills/.system/skill-creator/scripts/quick_validate.py skills/emotion || true
node skills/emotion/scripts/install.mjs --dry-run
```
