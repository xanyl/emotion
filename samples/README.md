# eMotion Showcase Samples

All showcase samples below were generated **100% locally and free** using `node bin/emotion.mjs` (`run` / `daily` with `--backend kokoro`), combining multi-speaker **Kokoro-ONNX v1.0** human voices with expressive emotion prosody, spectral Preston Blair lip-sync, procedural Foley + auto-ducked music beds, and automated Visual QA.

---

## 1. Drawn Rig & Multi-Speaker Lip-Sync (`samples/01-emotion-rig-lipsync/`)

- **Engine:** `drawn` (`packages/core/` `CharacterRig2D` + 2-Bone IK + hand-drawn line boil + paper grain)
- **Format:** `1920x1080` (`16:9`), `30 fps`, `15.77s` (`2.0 MB`)
- **Cast & Emotions:** `nova` (`curious`, `excited`), `atlas` (`skeptical`, `warm`), `spark` (`surprised`)
- **Audio & QA:** `-16.3 LUFS`, `-1.4 dBTP`, `0` blank/frozen frames — **Visual QA: PASS**
- **Files:** [manifest.json](01-emotion-rig-lipsync/manifest.json) · [final.mp4](01-emotion-rig-lipsync/out/final.mp4) · [captions.srt](01-emotion-rig-lipsync/out/audio/captions.srt) · [qa-report.json](01-emotion-rig-lipsync/out/qa/qa-report.json)

![Sample 01 Preview](01-emotion-rig-lipsync/preview.gif)

![Sample 01 Contact Sheet](01-emotion-rig-lipsync/out/qa/contact-sheet.png)

Re-render locally:
```bash
node bin/emotion.mjs run samples/01-emotion-rig-lipsync/manifest.json --out samples/01-emotion-rig-lipsync/out
```

---

## 2. Native Portrait Remotion + Lottie + Rive (`samples/02-remotion-lottie-motion/`)

- **Engine:** `remotion` (`@remotion/cli` v4.0.548 + `@remotion/lottie` + `@rive-app/canvas` + SVG Preston Blair lip-sync)
- **Format:** `1080x1920` (`9:16` native portrait), `30 fps`, `14.55s` (`8.0 MB`)
- **Cast & Emotions:** `spark` (`excited`, `curious`), `narrator` (`warm`, `happy`)
- **Audio & QA:** `-16.3 LUFS`, `-4.5 dBTP`, `0` blank/frozen frames — **Visual QA: PASS**
- **Files:** [manifest.json](02-remotion-lottie-motion/manifest.json) · [badge.lottie.json](02-remotion-lottie-motion/badge.lottie.json) · [final.mp4](02-remotion-lottie-motion/out/final.mp4) · [captions.srt](02-remotion-lottie-motion/out/audio/captions.srt) · [qa-report.json](02-remotion-lottie-motion/out/qa/qa-report.json)

![Sample 02 Preview](02-remotion-lottie-motion/preview.gif)

![Sample 02 Contact Sheet](02-remotion-lottie-motion/out/qa/contact-sheet.png)

Re-render locally:
```bash
node bin/emotion.mjs run samples/02-remotion-lottie-motion/manifest.json --out samples/02-remotion-lottie-motion/out
```

---

## 3. Hybrid Motion Canvas + Manim CE Explainer (`samples/03-manim-motioncanvas-explainer/`)

- **Engine:** `hybrid` (**Motion Canvas v3.17.2** + **Manim Community v0.22.1** stitched cleanly via FFmpeg)
- **Format:** `1920x1080` (`16:9`), `30 fps`, `13.28s` (`1.9 MB`)
- **Cast & Emotions:** `sage` (`curious`, `thinking`), `nova` (`excited`, `happy`)
- **Audio & QA:** `-16.1 LUFS`, `-1.5 dBTP`, `0` blank/frozen frames — **Visual QA: PASS**
- **Files:** [manifest.json](03-manim-motioncanvas-explainer/manifest.json) · [final.mp4](03-manim-motioncanvas-explainer/out/final.mp4) · [captions.srt](03-manim-motioncanvas-explainer/out/audio/captions.srt) · [qa-report.json](03-manim-motioncanvas-explainer/out/qa/qa-report.json)

![Sample 03 Preview](03-manim-motioncanvas-explainer/preview.gif)

![Sample 03 Contact Sheet](03-manim-motioncanvas-explainer/out/qa/contact-sheet.png)

Re-render locally:
```bash
node bin/emotion.mjs run samples/03-manim-motioncanvas-explainer/manifest.json --out samples/03-manim-motioncanvas-explainer/out
```

---

## 4. Transformer Attention Explainer (`samples/04-attention-explainer/`)

- **Engine:** `hybrid` (Motion Canvas + Manim CE)
- **Format:** `1920x1080` (`16:9`), `30 fps`, `13.02s` (`1.9 MB`)
- **Cast & Emotions:** `sage` (`curious`, `thinking`), `nova` (`excited`, `happy`)
- **Audio & QA:** `-16.10 LUFS`, `-1.50 dBTP`, `0` blank/frozen frames — **Visual QA: PASS**
- **Files:** [manifest.json](04-attention-explainer/manifest.json) · [final.mp4](04-attention-explainer/out/final.mp4) · [captions.srt](04-attention-explainer/out/audio/captions.srt) · [qa-report.json](04-attention-explainer/out/qa/qa-report.json)

![Sample 04 Preview](04-attention-explainer/preview.gif)

![Sample 04 Contact Sheet](04-attention-explainer/out/qa/contact-sheet.png)

Re-render locally:
```bash
node bin/emotion.mjs run samples/04-attention-explainer/manifest.json --out samples/04-attention-explainer/out
```

---

## 5. eMotion v3 Cinema Scene Grammar + YouTube Growth Pack (`samples/05-cinema-youtube-growth/`)

End-to-end zero-touch output of `series init` → `series add "attention transformers"` → `daily`, showcasing all **10 Remotion Cinema Scene archetypes** (including dedicated `ManimMathScene` with `formula`/`curveType`/`variables`/`derivationSteps`/`axisLabels` and `MotionDiagramScene` with `nodes`/`edges`), `WordHighlightCaptions`, `1280x720` thumbnail, `pinnedComment` SEO metadata, and native `9:16` Short extraction:

- **Engine:** `remotion` (`EmotionMain` + `EmotionPortrait` across all 10 Cinema Scene components)
- **Format:** `1920x1080` (`16:9`, `30 fps`, `41.00s`) + native `1080x1920` (`9:16` Short, `30 fps`, `29.31s`)
- **Cast & Emotions:** `nova` (`excited`, `curious`, `happy`), `atlas` (`surprised`, `skeptical`), `sage` (`warm`, `thinking`, `dramatic`), `spark` (`excited`)
- **Audio & QA:** `16:9` (`-16.3 LUFS`, `-4.3 dBTP`, min edge contrast `7.7:1`) & `9:16` Short (`-16.30 LUFS`, `-4.40 dBTP`, min edge contrast `7.62:1`), `0` blank/frozen frames — **Visual QA: PASS**
- **Files:** [manifest.json](05-cinema-youtube-growth/manifest.json) · [series.example.json](05-cinema-youtube-growth/series.example.json) · [thumbnail.png](05-cinema-youtube-growth/thumbnail.png) · [youtube-metadata.md](05-cinema-youtube-growth/youtube-metadata.md) · [youtube-metadata.json](05-cinema-youtube-growth/youtube-metadata.json) · [qa-contact-sheet.png](05-cinema-youtube-growth/qa-contact-sheet.png)

| `16:9` Landscape Preview (`720x405`) | `9:16` Native Short Preview (`360x640`) | `1280x720` YouTube Thumbnail |
| :---: | :---: | :---: |
| ![Sample 05 16:9 Preview](05-cinema-youtube-growth/preview.gif) | ![Sample 05 9:16 Short Preview](05-cinema-youtube-growth/short-preview.gif) | ![Sample 05 Thumbnail](05-cinema-youtube-growth/thumbnail.png) |

![Sample 05 Visual QA Contact Sheet](05-cinema-youtube-growth/qa-contact-sheet.png)

Reproduce and inspect in the Local Studio Dashboard:
```bash
node bin/emotion.mjs series init ./series.json --name "AI Architecture" --cast "nova,atlas" --style cinema-dark --engine remotion
node bin/emotion.mjs series add ./series.json --prompt "attention transformers"
node bin/emotion.mjs daily ./series.json
node bin/emotion.mjs preview --series ./series.json --outbox ./outbox
```
