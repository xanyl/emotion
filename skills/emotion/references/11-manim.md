# 11 — Manim Community Edition (`packages/manim-studio`)

Use **`manim`** (Manim CE via `uv run --python 3.12 --with manim`) for mathematical derivations (`MathTex`), vector geometry, coordinate plots, matrices, physics simulations, and algorithm visualizations.

## Free & Open-Source Stack

- `manim` CE + `tectonic` (fast self-contained LaTeX engine) + `ffmpeg` — 100% local and free.
- Studio runner: `packages/manim-studio/render_manim.py` and `packages/manim-studio/scenes.py`.

## Running & Dual-Aspect Support (`16:9` and `9:16`)

```bash
uv run --python 3.12 --with manim python packages/manim-studio/render_manim.py \
  --scene EmotionShowcaseScene \
  --ratio 16:9 \
  --quality l \
  --out /tmp/manim-out.mp4
```

- Always pass `--ratio 16:9` (`1920x1080` at `-qh`) or `--ratio 9:16` (`1080x1920` at `-qh`) so `render_manim.py` and `scenes.py` configure native resolution and camera framing before constructing objects.
- Keep `9:16` equations stacked vertically with generous scaling (`font_size` / `.scale_to_fit_width(config.frame_width * 0.85)`) so terms never clip side edges or collide with bottom captions.

## Manim Best Practices & Audio Muxing

- **Readable Pacing:** Set `run_time` on `Create`, `Write`, `Transform`, and `ReplacementTransform` to match the narration cue durations from `captions.json`.
- **LaTeX & Safe Fallback:** Guard `MathTex` with `has_latex_toolchain()` when LaTeX/Tectonic isn't installed in minimal environments so scenes fall back cleanly to styled `Text`.
- **Dynamic Links:** Use `ValueTracker` + `always_redraw` for tangent lines, moving vectors, and live numeric readouts.
- **eMotion Color Palette (`EMOTION_PALETTE`):** Use `#090E1A` (`bg`), `#111827` (`surface`), `#38BDF8` (`primary`), `#A855F7` (`secondary`), `#22C55E` (`emerald`), `#FACC15` (`amber`), `#F43F5E` (`coral`), and `#F8FAFC` (`text`) so Manim clips blend cleanly in `hybrid` Remotion edits.
- **Audio + Captions Muxing:** Pass `--audio mix.wav --srt captions.srt` (and optionally `--burn-subtitles`) to `render_manim.py` so the output clip already satisfies audio and caption checks before Visual QA.
