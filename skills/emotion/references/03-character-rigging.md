# 03 — Character Rigging & Emotion Engine (`packages/core/src/rig.mjs`)

Use `CharacterRig2D` in `packages/core/src/rig.mjs` to drive expressive 2D characters in both Canvas2D (`@napi-rs/canvas`) and SVG (`remotion`).

## Built-In Preset Characters

- **`nova`**: Clean geometric modern presenter — ideal for explainers, product demos, and Remotion hybrids.
- **`chalk`**: Sketchy line-art stick/whiteboard host — pairs naturally with `drawn.mjs` line boil and paper grain.
- **`bit`**: Expressive blocky tech mascot — great for developer tutorials, Motion Canvas explainers, and Rive state machines.

## Emotion Engine (`EMOTIONS`)

Pass an emotion string (matching cue metadata in `captions.json`) to smoothly interpolate facial geometry and posture:

- `neutral`, `happy`, `excited`, `sad`, `angry`, `surprised`, `thinking`, `skeptical`, `worried`

Each emotion preset drives:
- **Eyebrows:** vertical offset, inner/outer tilt angle (`angry` inward furrow, `sad` upward inner tilt, `surprised` high arc, `skeptical` asymmetric brow).
- **Eyes & Pupils:** upper/lower eyelid aperture, pupil scale, directional gaze vector, and deterministic natural blink cycles (every ~3.5s, ~4-frame close/open curve).
- **Posture & Head Lean:** torso lean angle, shoulder shrug, and head tilt.

## Analytical 2-Bone IK (`solveTwoBoneIK`)

Use `solveTwoBoneIK(root, target, len1, len2, flip)` for arms and legs so hands touch props and feet stay locked to floor baselines without stretching bones:
- Always keep the `flip` bend sign consistent within a shot to avoid sudden elbow/knee inversion.
- Clamp reach distance slightly below `len1 + len2` (`0.995 * (len1 + len2)`) to prevent hyperextension locking.

## Mouth Viseme Binding

Feed each frame's `{ viseme, mouthOpen }` from `visemes.json` directly into the rig renderer:
- Supports Preston Blair shapes `X, A, B, C, D, E, F, G, H`.
- When rendering to SVG (`remotion`), emit deterministic `<g>` groups so React/Remotion updates smoothly at 24/30/60 fps.
