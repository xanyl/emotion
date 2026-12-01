# 09 — Automated & Agent Visual QA Gate (`packages/qa/src/visual_qa.mjs`)

Every video MUST pass both automated checks and direct visual inspection of `contact-sheet.png` before final delivery.

## Running Automated Visual QA

```bash
node packages/qa/src/visual_qa.mjs \
  --video out/final.mp4 \
  --captions out/captions.srt \
  --out-dir out/qa
```

## Automated Checks Performed

1. **Stream & Timing Integrity (`ffprobe`):**
   - Verifies H.264/video stream, exact resolution (`1920x1080` or `1080x1920`), FPS, total frame count, audio stream presence, and duration alignment against captions/manifest.
2. **Broadcast Audio Loudness (`ffmpeg -af ebur128`):**
   - Extracts **Integrated LUFS** (target ~`-16.0 LUFS`, audible voice level) and **True Peak dBTP** (must be `<= -1.0 dBTP` — fails on digital clipping).
3. **Frame Pixel Diagnostics (`sharp`):**
   - **Blank / Solid-Color Frame Check:** Flags frames with near-zero luminance variance (accidental black/white/blank renders).
   - **Frozen / Static Stretch Check:** Computes frame-to-frame pixel deltas across sampled timestamps and flags static intervals exceeding `2.5s`.
   - **Subtitle Safe-Area & Contrast Check:** Evaluates bottom/safe caption band luminance contrast and checks that captions stay inside `16:9` / `9:16` safe margins.

## Artifacts Generated

- `out/qa/contact-sheet.png` — High-resolution labeled grid of evenly spaced frames with timestamps.
- `out/qa/qa-report.json` — Machine-readable pass/fail metrics (`streams`, `loudness`, `blankFrames`, `frozenIntervals`, `warnings`, `passed`).
- `out/qa/qa-summary.md` — Concise Markdown QA checklist.

## Agent-in-the-Loop Visual Inspection & Repair Loop

1. Always open `out/qa/contact-sheet.png` (e.g., via `read_file`) and inspect every cell for:
   - Clipped titles or captions colliding with `9:16` platform UI rails
   - Frozen mouths during speech or misaligned emotion expressions
   - Detached IK joints, unreadable contrast, or abrupt dead frames
2. If any check fails or looks visually off, fix only the affected scene/audio range, re-render, and re-run `visual_qa.mjs` until `passed: true` and the contact sheet looks clean.
