# eMotion Showcase Samples

All three sample videos below were generated **100% locally and free** using `node bin/emotion.mjs run <manifest.json> --out <dir> --backend kokoro`, combining multi-speaker **Kokoro-ONNX v1.0** human voices with expressive emotion prosody, spectral Preston Blair lip-sync, procedural Foley + auto-ducked music beds, and automated Visual QA.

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
