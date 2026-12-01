# Visual QA Summary — PASS

- **Video**: `/Users/xanyl/Storage/Study/Projects/video_creater/emotion/samples/02-remotion-lottie-motion/out/final.mp4`
- **Captions**: `/Users/xanyl/Storage/Study/Projects/video_creater/emotion/samples/02-remotion-lottie-motion/out/audio/captions.json`
- **Contact Sheet**: `/Users/xanyl/Storage/Study/Projects/video_creater/emotion/samples/02-remotion-lottie-motion/out/qa/contact-sheet.png`
- **Generated**: 2026-12-01T15:59:32.425Z

## Automated QA Checklist

- [x] **`video_stream`** — Video stream OK (h264, 1080x1920, yuvj420p)
- [x] **`resolution_fps`** — Resolution & timing OK (1080x1920 9:16 @ 30 fps, 436 frames)
- [x] **`duration_match`** — Duration verified (14.55s)
- [x] **`audio_stream`** — Audio stream OK (aac, 48000 Hz, 2ch)
- [x] **`audio_no_clipping`** — True Peak -4.50 dBTP (limit <= -1.0 dBTP)
- [x] **`audio_voice_audible`** — Integrated loudness -16.30 LUFS (audible range -36..-5 LUFS)
- [x] **`no_blank_frames`** — No blank/solid-color frames across 29 sampled frames
- [x] **`no_frozen_intervals`** — Motion verified (max static stretch 0.00s <= 2.5s)
- [x] **`subtitle_safe_area_contrast`** — Subtitle safe-area & contrast OK (min edge contrast 6.14:1)

## Stream & Loudness Metrics

| Metric | Value |
| --- | --- |
| Resolution / Aspect | 1080x1920 (9:16) |
| Video Codec / Pixel Format | h264 / yuvj420p |
| FPS / Frame Count | 30 fps / 436 (header) |
| Duration | 14.55s |
| Audio Stream | aac 48000 Hz 2ch |
| Integrated Loudness | -16.30 LUFS |
| True Peak | -4.50 dBTP |
| Sampled Frames | 29 (every ~0.5s) |
| Blank Frames | 0 |
| Frozen Stretches (>2.5s) | 0 (max stretch: 0.00s) |
| Min Edge Contrast | 6.14:1 |

## Agent-in-the-Loop Visual Inspection Checklist

Open `contact-sheet.png` and inspect every tile for:
- [ ] Character proportions, expressions, and lip-sync mouth shapes align with audio emotion
- [ ] Motion pacing feels natural with no unintended jump cuts or clipping elements
- [ ] Text, callouts, and subtitles remain inside the cyan safe-area dashed guide with crisp contrast
- [ ] Color palette, typography, and brand styling remain consistent across scenes
