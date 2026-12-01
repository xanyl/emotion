# 12 — Rive & Open State Machines (`packages/core/src/rive_bridge.mjs`)

Use **`rive`** when an animation benefits from reactive state machines — characters switching emotions/speaking states on triggers, animated badges responding to energy inputs, or interactive-style UI widgets.

## Open State Machine + `@rive-app/canvas` Bridge

`packages/core/src/rive_bridge.mjs` provides:
1. **`OpenStateMachine`, `validateOpenStateMachine`, `createEmotionStateMachine`:** Pure-JS deterministic state machine evaluating states, transitions, conditions, and inputs (`boolean`, `number`, `trigger`) at any frame/timestamp.
2. **`RiveBridge` & `createRiveBridge` (`@rive-app/canvas` Runtime Wrapper):** Loads and advances genuine `.riv` files when supplied by the user/project.
3. **Zero-Cost Canvas2D Fallback:** When no `.riv` binary exists, `rive_bridge.mjs` executes the exact same `OpenStateMachine` state graph and renders crisp procedural Canvas2D character/widget visuals automatically — zero paid Rive Pro subscriptions or proprietary asset bottlenecks required.

## Designing State Graphs for Video

- **Inputs Driven by Audio & Cues:**
  - `speaking` (boolean): driven by `visemes.json` (`viseme !== "X"`)
  - `mouthOpen` (number `0..1`): continuous vocal energy
  - `emotion` (state/enum or numeric index): driven by `captions.json` cue emotions
  - `accent` (trigger): fired on SFX beats (`pop`, `sparkle`, `bell`)
- **Deterministic Frame Stepping:** Always advance the state machine by fixed `dt = 1 / fps` per frame from `frame = 0` so multi-pass renders and Visual QA frames stay 100% reproducible.
- **Combining with Remotion:** Use `@rive-app/canvas` inside Remotion components or pre-bake Canvas2D frames via `rive_bridge.mjs` for fast deterministic compositing.
