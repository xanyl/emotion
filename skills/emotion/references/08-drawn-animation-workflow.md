# 08 — Hand-Drawn Cel Animation Workflow (`packages/core/src/drawn.mjs`)

Create warm, organic hand-drawn animation purely in Node.js (`@napi-rs/canvas`) with zero paid illustration or video generation APIs.

## Helpers in `packages/core/src/drawn.mjs`

- **Deterministic Line Boil (Twos & Threes):** Hold pose geometry while cycling deterministic micro-jitter every `2` frames (`12fps` on `24fps`) or `3` frames (`8fps` on `24fps`, `10fps` on `30fps`). Always derive jitter from a seeded PRNG `(seed, boilStep)` so renders are 100% reproducible.
- **`wobbleLine(ctx, x1, y1, x2, y2, opts)`:** Subdivides straight edges into organic pencil/ink segments with subtle normal perturbation.
- **`sketchPoly(ctx, points, opts)` & `sketchEllipse(ctx, cx, cy, rx, ry, opts)`:** Hand-inked polygons and ellipses with subtle double-pass ink variance.
- **`createPaperGrain(width, height, seed)`:** Reusable monochrome tactile paper texture composited over the frame at low opacity (`0.04–0.08`) to unify flat vector fills.
- **`celShade(ctx, shapeFn, lightDir)`:** Crisp two-tone cel shadow clipping without muddy soft blurs.
- **`drawProgressPath(ctx, points, progress, opts)`:** Progressive chalk/ink reveal synchronized to narration or `chalk` SFX bursts.
- **`onionSkinOverlay(ctx, prevFrame, nextFrame, opts)`:** Debug helper rendering faint tinted ghost frames during motion authoring.

## Whole-Pose & Contact Integrity Rules

1. **No Disconnected Limbs:** When pairing `CharacterRig2D` (`chalk` preset) with `drawn.mjs`, verify shoulders/elbows/wrists and hips/knees/ankles connect continuously on every boiled frame.
2. **Ground Contacts:** Anchor feet and resting props to explicit floor/table baselines; never let characters float during line boil.
3. **Readable Silhouette:** Keep ink stroke weights consistent relative to head width across shots, and leave breathing room around characters so paper grain + boil stay crisp at `1080p`.
