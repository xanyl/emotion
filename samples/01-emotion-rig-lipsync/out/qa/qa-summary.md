# Visual QA Summary — PASS

- **Video**: `/Users/xanyl/Storage/Study/Projects/video_creater/emotion/samples/01-emotion-rig-lipsync/out/final.mp4`
- **Captions**: `/Users/xanyl/Storage/Study/Projects/video_creater/emotion/samples/01-emotion-rig-lipsync/out/audio/captions.json`
- **Contact Sheet**: `/Users/xanyl/Storage/Study/Projects/video_creater/emotion/samples/01-emotion-rig-lipsync/out/qa/contact-sheet.png`
- **Generated**: 2026-12-01T17:29:55.033Z

## Automated QA Checklist

- [x] **`video_stream`** — Video stream OK (h264, 1920x1080, yuv420p)
- [x] **`resolution_fps`** — Resolution & timing OK (1920x1080 16:9 @ 30 fps, 473 frames)
- [x] **`duration_match`** — Duration verified (15.77s)
- [x] **`audio_stream`** — Audio stream OK (aac, 24000 Hz, 1ch)
- [x] **`audio_no_clipping`** — True Peak -1.40 dBTP (limit <= -1.0 dBTP)
- [x] **`audio_voice_audible`** — Integrated loudness -16.30 LUFS (audible range -36..-5 LUFS)
- [x] **`no_blank_frames`** — No blank/solid-color frames across 32 sampled frames
- [x] **`no_frozen_intervals`** — Motion verified (max static stretch 0.00s <= 2.5s)
- [x] **`subtitle_safe_area_contrast`** — Subtitle safe-area & contrast OK (min edge contrast 18.42:1)

## Stream & Loudness Metrics

| Metric | Value |
| --- | --- |
| Resolution / Aspect | 1920x1080 (16:9) |
| Video Codec / Pixel Format | h264 / yuv420p |
| FPS / Frame Count | 30 fps / 473 (header) |
| Duration | 15.77s |
| Audio Stream | aac 24000 Hz 1ch |
| Integrated Loudness | -16.30 LUFS |
| True Peak | -1.40 dBTP |
| Sampled Frames | 32 (every ~0.5s) |
| Blank Frames | 0 |
| Frozen Stretches (>2.5s) | 0 (max stretch: 0.00s) |
| Min Edge Contrast | 18.42:1 |

## Agent-in-the-Loop Visual Inspection Checklist

Open `contact-sheet.png` and inspect every tile for:
- [ ] Character proportions, expressions, and lip-sync mouth shapes align with audio emotion
- [ ] Motion pacing feels natural with no unintended jump cuts or clipping elements
- [ ] Text, callouts, and subtitles remain inside the cyan safe-area dashed guide with crisp contrast
- [ ] Color palette, typography, and brand styling remain consistent across scenes
