# 05 — Virtual Camera, Parallax & Composition (`packages/core/src/camera.mjs`)

Treat the 2D canvas as a staged film camera using `Camera2D` in `packages/core/src/camera.mjs` rather than moving every background asset manually.

## `Camera2D` Features

- **Keyframed Pan, Zoom & Rotation:** Interpolate `(x, y, zoom, rotation)` between shot keyframes using easing functions from `motion.mjs`. Keep pan/zoom finite and motivated by narrative focus (e.g., wide establishing shot -> medium waist-up -> tight reaction insert).
- **Trauma-Based Deterministic Camera Shake:** Drive shake from a decaying `trauma` (`0..1`) value (`intensity = trauma * trauma`) paired with seeded trigonometric/noise offsets per frame — never unseeded `Math.random()`.
- **Multi-Plane Parallax (`applyLayerTransform`):** Assign depth factors per layer:
  - Sky / far backdrop: `0.15 – 0.30`
  - Midground props / architecture: `0.60 – 0.75`
  - Hero stage / character plane: `1.00`
  - Foreground framing elements: `1.20 – 1.35`

## Native Aspect Safe Areas (`getSafeAreas` & `drawGuides`: `16:9` vs `9:16`)

Always compute and enforce `getSafeAreas({ aspect })` before placing characters or captions (and use `drawGuides()` during draft previews):

### `16:9` Landscape (`1920x1080`)
- **Action Safe:** `5%` margin (`96px` horizontal, `54px` vertical).
- **Title / Caption Safe:** `10%` horizontal margin; reserve bottom `120–160px` (`y >= 900`) for clean 1–2 line captions without covering character hands or props.
- **Rule of Thirds:** Place presenter at `x = 1/3` (`640px`) when a diagram/equation occupies the right `2/3` (`x = 760..1760`).

### `9:16` Portrait (`1080x1920`)
- **Platform HUD Exclusions (Shorts / Reels / TikTok):**
  - **Top HUD zone (`0..260px`):** Keep clear of critical titles/faces (notch + search/follow header).
  - **Right Edge (`x > 910px`, lower half):** Keep clear of like/comment/share rail.
  - **Bottom HUD zone (`y > 1480px`):** Reserved for platform description/controls; place stylized semantic captions around `y = 1280..1460px` with high-contrast backing or outline.
  - **Hero Stage (`y = 320..1240px`):** Frame characters waist-up or centered cleanly inside this window.
