# 10 — Motion Canvas Studio (`packages/motion-canvas-studio`)

Use **`motion-canvas`** (`@motion-canvas/core` + `@motion-canvas/2d`) for code walkthroughs, architecture diagrams, sequential node/arrow explainers, and stateful technical motion graphics.

## Headless Deterministic Render (Zero Manual GUI Clicks)

`packages/motion-canvas-studio/render.mjs` boots Vite + headless Chromium/Playwright, drives deterministic frame stepping, captures PNG frames, and encodes H.264/AAC MP4 cleanly via `ffmpeg`:

```bash
node packages/motion-canvas-studio/render.mjs --out /tmp/mc-out.mp4 --ratio 16:9
```

## Authoring Generator Timelines (`src/scenes/*.tsx`)

Motion Canvas expresses choreography with imperative JavaScript generators (`function*`) so parallel and staggered animations stay readable:

- **`yield* all(a, b)`:** Run multiple node animations simultaneously (e.g., highlight code line while moving pointer).
- **`yield* sequence(0.08, ...items)`:** Clean staggered reveal across diagram cards, tokens, or list items.
- **`yield* chain(a, b)`:** Sequential cause-and-effect steps.
- **`yield* waitFor(seconds)`:** Hold exact pauses aligned to narration beat timestamps in `captions.json`.
- **Signals & Refs:** Use `createRef<Rect>()` / `createSignal(0)` to bind live reactive geometry (arrows following moving boxes, progress gauges, value counters).

## Timing & Audio Alignment

- Keep generator durations locked to the spoken segment length from `captions.json` (`segment.end - segment.start`).
- Never leave static holds longer than `2.5s` without cursor motion, subtle pulse, or camera zoom to pass Visual QA freeze detection.
- Compose natively for `1920x1080` (`16:9`) or `1080x1920` (`9:16`) by reading viewport dimensions from `view.size()`.
