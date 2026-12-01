# 01 — Remotion Agent Skills (`packages/remotion-studio`)

Use the **`remotion`** engine (or **`hybrid`** with Remotion as final compositor) for React/TypeScript compositions, kinetic typography, semantic captions, procedural `@remotion/lottie` badges, SVG character lip-sync, and multi-scene assembly.

## Free & Open-Source Stack

- `remotion`, `@remotion/cli`, `@remotion/lottie`, `@rive-app/canvas`, `react`, `react-dom`
- Headless Chromium rendering (`npx --prefix packages/remotion-studio remotion render`) — zero cloud render SaaS required.

## Core Remotion Composition Rules

1. **Frame-Driven Determinism:** Derive every animation value from `useCurrentFrame()` and `fps` (`useVideoConfig()`). Never use CSS `@keyframes`, `setTimeout`, `requestAnimationFrame`, `Date.now()`, or unseeded `Math.random()`.
2. **Audio-First Duration via `calculateMetadata`:** Read `visemes.json` / `captions.json` / audio duration in `calculateMetadata` so `durationInFrames = Math.ceil(durationSeconds * fps)` matches the exact audio master.
3. **Native Dual-Aspect Props (`--props`):** Pass `{ ratio: "16:9" | "9:16", visemes, captions, audioSrc, ... }` via `--props` rather than hardcoding `1920x1080`. Let `Root.tsx` resolve `1920x1080` (`16:9`) or `1080x1920` (`9:16`).
4. **Clamped Interpolation & Springs:** Always clamp `interpolate(frame, [a, b], [x, y], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })`, and use `spring({ frame, fps, config: { damping, stiffness, mass } })` for entrances and kinetic text.
5. **Local Assets with `staticFile()`:** Reference local WAVs, fonts (`assets/fonts/*.ttf`), or rendered sub-clips via `staticFile()` inside `public/` or explicit file imports bundled by Remotion.

## Lip-Sync & Lottie Integration

- Drive SVG character mouth layers directly from `visemes.json` by indexing `frames[Math.min(frame, frames.length - 1)]` to switch Preston Blair shapes (`X, A, B, C, D, E, F, G, H`) and `mouthOpen`.
- Embed procedural Lottie badges/waveforms built with `packages/core/src/lottie.mjs` using `<Lottie animationData={lottieJson} />` from `@remotion/lottie`.

## Render & Smoke Verification

Composition IDs exported by `packages/remotion-studio/src/Root.tsx`: `EmotionMain`, `EmotionLandscape`, and `EmotionPortrait`.

```bash
# Fast 1-frame still sanity check
npx --prefix packages/remotion-studio remotion still src/index.ts EmotionMain /tmp/remotion-still.png --props '{"ratio":"16:9"}'

# Full MP4 render (H.264 + AAC)
npx --prefix packages/remotion-studio remotion render src/index.ts EmotionMain out/video.mp4 --props ./project/props.json
```
