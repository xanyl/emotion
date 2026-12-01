# 04 — Procedural SVG & Lottie Animation (`packages/core/src/lottie.mjs`)

Generate crisp, resolution-independent vector motion graphics and procedural Lottie v5.7+ animations with zero After Effects licenses or paid Lottie marketplaces.

## Procedural Lottie Builder (`packages/core/src/lottie.mjs`)

Use the pure-JS Lottie v5.7+ builder to emit valid JSON playable in `@remotion/lottie` and `lottie-web`:

- `createLottie({ width, height, fps, frames, name })` — initializes a valid Lottie root payload (`v: "5.7.0"`).
- `addShapeLayer(lottie, options)` — adds animated rectangle/ellipse/path layers with keyframed position, scale, rotation, and opacity.
- `addPulseRing(lottie, options)` — concentric expanding/fading highlight rings for UI callouts and beat accents.
- `addWaveformBars(lottie, options)` — multi-bar audio-reactive or periodic visualizer synchronized to speech energy or scene BPM.
- `validateLottie(lottie)` & `exportLottieJson(lottie)` — validates structure and serializes clean Lottie JSON for saving to `assets/*.json` or passing straight into `<Lottie />`.

## Embedding in Remotion & Canvas2D

- **In Remotion (`packages/remotion-studio`):**
  ```tsx
  import { Lottie } from "@remotion/lottie";
  <Lottie animationData={badgeJson} style={{ width: 220, height: 220 }} />
  ```
- **In Canvas2D (`drawn` / standalone renders):** Drive equivalent vector shapes via `drawProgressPath` or SVG-to-Canvas path helpers when headless browser compositing is not needed.

## SVG Path Reveal & Morphing Best Practices

- **Stroke Reveal (`stroke-dasharray` / `stroke-dashoffset`):** Match `dasharray` to exact path length (`pathLength="100"` simplifies normalized `0 -> 100` reveals across engines).
- **Shape Morphing:** Keep identical vertex counts and winding order between start/end SVG paths so interpolated shapes never twist mid-transition.
- **Font Consistency:** Embed open-license fonts bundled in `assets/fonts/` (`Anton.ttf`, `ArchivoBlack.ttf`, `Caveat.ttf`, `Nunito.ttf`, `NotoSans.ttf`) rather than relying on arbitrary system fonts.
