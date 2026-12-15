# 01 — Remotion Agent Skills (`packages/remotion-studio`)

Use the **`remotion`** engine (or **`hybrid`** with Remotion as final compositor) for React/TypeScript compositions, Cinema Scene Grammar (10 dedicated React scene components + hybrid Manim/Motion Canvas slots), word-by-word highlight captions, procedural `@remotion/lottie` badges, SVG character lip-sync, and multi-scene assembly.

## Free & Open-Source Stack

- `remotion`, `@remotion/cli`, `@remotion/lottie`, `@rive-app/canvas`, `react`, `react-dom`
- Headless Chromium rendering (`npx --prefix packages/remotion-studio remotion render`) — zero cloud render SaaS required.

## Core Remotion Composition Rules

1. **Frame-Driven Determinism:** Derive every animation value from `useCurrentFrame()` and `fps` (`useVideoConfig()`). Never use CSS `@keyframes`, `setTimeout`, `requestAnimationFrame`, `Date.now()`, or unseeded `Math.random()`.
2. **Audio-First Duration via `calculateMetadata`:** Read `visemes.json` / `captions.json` / audio duration in `calculateMetadata` (or infer from `scenes` fallback in `Root.tsx`) so `durationInFrames = Math.ceil(durationSeconds * fps)` matches the exact audio master.
3. **Native Dual-Aspect Props (`--props`):** Pass `{ ratio: "16:9" | "9:16", visemes, captions, audioSrc, scenes, ... }` via `--props` rather than hardcoding `1920x1080`. Let `Root.tsx` resolve `1920x1080` (`16:9`) or `1080x1920` (`9:16`).
4. **Clamped Interpolation & Springs:** Always clamp `interpolate(frame, [a, b], [x, y], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })`, and use `spring({ frame, fps, config: { damping, stiffness, mass } })` for entrances and kinetic text.
5. **Local Assets with `staticFile()`:** Reference local WAVs, fonts (`assets/fonts/*.ttf`), or rendered sub-clips via `staticFile()` inside `public/` or explicit file/data-URL imports bundled by Remotion.
6. **Hardware-Safe Concurrency (`remotion.config.ts`):** `resolveHardwareSafeConcurrency()` sets `Config.setConcurrency(...)` automatically, capping `<= 2` on `<= 4 GB` NVIDIA VRAM (e.g. Dell G5 5587 GTX 1050 Ti) or `<= 8.5 GB` RAM, and honoring `REMOTION_CONCURRENCY`, `EMOTION_REMOTION_CONCURRENCY`, or CLI `--concurrency`.

## Cinema Scene Grammar (`packages/remotion-studio/src/scenes/`)

`EmotionComposition.tsx` dispatches cleanly on `activeScene.archetype` (`SceneArchetype` in `src/types.ts`) and applies scene-entry transitions (`cut`, `zoom_punch`, `slide_left`, `flash`):

- `hook_kinetic` -> `HookKineticScene.tsx` (staggered punch-in headline, rotating radial rays, floating sparks, `badge`)
- `dialogue_stage` -> `DialogueStageScene.tsx` (dual `CharacterAvatar` speakers side-by-side or stacked in `9:16` with active spotlight, equalizer bars, and dimmed listener)
- `data_chart` -> `DataChartScene.tsx` (animated SVG bar/line/area charts from `chartData` with decimal-aware ticks & spring value labels)
- `vs_split` -> `VsSplitScene.tsx` (Left vs Right comparison cards from `vsData` with animated `VS` badge)
- `code_terminal` -> `CodeTerminalScene.tsx` (dark terminal/IDE window from `codeSnippet` with deterministic line-by-line typing reveal, syntax coloring, highlighted lines & output drawer)
- `timeline_flow` -> `TimelineFlowScene.tsx` (horizontal/vertical `timelineSteps` nodes connected by a traveling gradient progress beam)
- `callout_stat` -> `CalloutStatScene.tsx` (giant animated count-up `statValue` + `statLabel` + `@remotion/lottie` pulse badge)
- `broll_kenburns` -> `BrollKenBurnsScene.tsx` (smooth Ken Burns zoom/pan over `brollImage` or rich procedural SVG backdrop + spotlight vignette)
- `manim_math` -> `ManimMathScene.tsx` (animated mathematical curve plotter & derivation card from `formula`, `curveType` (`exponential | logarithm | sine | parabola | logistic`), `variables` (`[{ symbol, label, highlight }]`), `derivationSteps`, and `axisLabels`)
- `motion_diagram` -> `MotionDiagramScene.tsx` (animated Bezier node-graph DAG with active spotlight, directional edge pulses, and feedback arcs from `nodes` (`[{ id, label, sublabel, role }]`) and `edges` (`[{ from, to, label }]`), with fallback to `steps` / `timelineSteps` / `bullets`)

## Word-Highlight Captions, Lip-Sync & Lottie

- **Word-by-Word Highlight Captions (`WordHighlightCaptions.tsx`):** Renders MrBeast/Vox-style active-word highlight pills inside `16:9` and `9:16` safe areas using `cue.words` (`{ word, start, end }`) with automatic balanced proportional fallback (`buildBalancedWordTimings`).
- **Lip-Sync:** Drive SVG character mouth layers directly from `visemes.json` by indexing `frames[Math.min(frame, frames.length - 1)]` to switch Preston Blair shapes (`X, A, B, C, D, E, F, G, H`) and `mouthOpen`.
- **Lottie:** Embed procedural Lottie badges/waveforms built with `packages/core/src/lottie.mjs` using `<Lottie animationData={lottieJson} />` from `@remotion/lottie`.

## Render & Smoke Verification

Composition IDs exported by `packages/remotion-studio/src/Root.tsx`: `EmotionMain`, `EmotionLandscape`, and `EmotionPortrait`.

```bash
# Typecheck
npx --prefix packages/remotion-studio tsc -p packages/remotion-studio/tsconfig.json --noEmit

# Fast 1-frame still sanity check
npx --prefix packages/remotion-studio remotion still packages/remotion-studio/src/index.ts EmotionMain /tmp/remotion-still.png --frame=24 --props '{"ratio":"16:9"}'

# Full MP4 render (H.264 + AAC)
npx --prefix packages/remotion-studio remotion render packages/remotion-studio/src/index.ts EmotionMain out/video.mp4 --props ./project/props.json
```
