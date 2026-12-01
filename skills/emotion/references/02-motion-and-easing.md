# 02 — Motion, Easing & the 12 Principles (`packages/core/src/motion.mjs`)

Never animate characters, cameras, or typography with raw linear interpolation. Use `packages/core/src/motion.mjs` so every transition carries physical weight, anticipation, and settle.

## Primitives Available in `packages/core/src/motion.mjs`

- **Cubic-Bezier & Named Easings:**
  - `cubicBezier(x1, y1, x2, y2)` — deterministic Newton-Raphson / bisection solver.
  - `EASINGS`, `easeInOutCubic`, `easeOutBack`, `easeOutElastic`, `easeOutBounce`, `remap`, `interpolateKeyframes`.
- **Spring Physics (`spring`, `springDuration`, `SPRING_PRESETS`):** `spring({ frame, fps, stiffness, damping, mass })`
  - Snappy UI pop: `{ stiffness: 220, damping: 18, mass: 1 }`
  - Heavy character settle: `{ stiffness: 120, damping: 16, mass: 1.4 }`
  - Gentle drift: `{ stiffness: 80, damping: 20, mass: 1.2 }`
- **Volume-Preserving Squash & Stretch (`squashAndStretch`, `impactSquash`):**
  - Enforces `scaleX * scaleY === 1` so characters never grow or shrink unnaturally during impacts, jumps, or speaking accents.
  - Anchor transforms at the contact pivot (e.g., character feet or floor baseline) rather than geometric center so feet stay planted.
- **Stagger Helpers (`stagger`, `staggerValues`):**
  - Offset sequential items (`3–5` frames at 30fps) so bullet points, waveform bars, and diagram nodes ripple purposefully instead of popping simultaneously.

## Applying the 12 Principles in Code

| Principle | Code Implementation |
| :--- | :--- |
| **Anticipation** | Micro-dip (`-6%` Y or `scaleY: 0.92`) for `3–5` frames before an upward leap or slide-in. |
| **Squash & Stretch** | Drive `squashStretch(amount)` from vertical velocity/impact impulse with `sx * sy = 1`. |
| **Follow-Through** | Delay secondary props (hair, scarf, badge, shadow) by `2–4` frames behind root torso motion. |
| **Slow In / Slow Out** | Use `easeInOutCubic` or critically damped springs for every pose-to-pose transition. |
| **Arcs** | Pair horizontal easing with a parabolic Y arc (`4 * t * (1 - t) * height`) on throws/jumps. |
| **Staging & Timing** | Hold key hero poses long enough for readability (`>= 12` frames), and never freeze >2.5s without ambient motion (blink, breathing, line boil, or camera drift). |
