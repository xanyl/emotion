# 14 — YouTube Series Automation, Cinema Scenes & Hardware Tuning

Turn a 2–3 word prompt (e.g. `"black holes"` or `"why startups fail"`) into a curated daily YouTube episode package — **100% free & offline** across **Windows 11**, **Linux**, and **macOS**, including low-VRAM laptops like the **Dell G5 5587 (4 GB GTX 1050 Ti)**.

---

## 1. Cross-Platform Hardware Auto-Tuning (`packages/core/src/hardware.mjs`)

Inspect host hardware, GPU encoder capability, safe Remotion concurrency, and recommended local Ollama model before rendering:

```bash
node bin/emotion.mjs profile
node bin/emotion.mjs profile --json
```

`detectHardwareProfile()` + `selectVideoEncoder(profile, preference)` probe `win32`, `linux`, and `darwin` (`nvidia-smi`, Windows `Win32_VideoController`, Apple Silicon VideoToolbox, Linux `/dev/dri/renderD*` VAAPI, and `ffmpeg -encoders`):

| Hardware Profile | Video Encoder (`fallback: libx264`) | Remotion Concurrency | Recommended Ollama Model |
| :--- | :--- | :---: | :--- |
| **Windows / Linux NVIDIA <= 4 GB VRAM** (e.g. Dell G5 5587 GTX 1050 Ti) | `h264_nvenc` (low-surface Pascal/Turing flags: `-preset fast -cq 21 -maxrate 10M -bufsize 14M`) | `<= 2` (1 if `<= 4.5 GB` RAM or `<= 2` cores) | `qwen2.5:3b` (alt: `deepseek-r1:7b`) |
| **Windows / Linux NVIDIA >= 8 GB VRAM** | `h264_nvenc` (`-preset fast -cq 19 -maxrate 18M`) | `min(8, floor(cores * 0.75))` | `qwen2.5:14b` (alt: `deepseek-r1:14b`, `deepseek-r1:7b`) |
| **macOS Apple Silicon** | `h264_videotoolbox` (`-q:v 65 -allow_sw 1`) | Scales safely with RAM/cores | `qwen2.5:14b` (when unified RAM supports >= 8 GB effective VRAM) |
| **Linux Intel/AMD VAAPI** (`/dev/dri/renderD*`) | `h264_vaapi` (`-vaapi_device ...`, `format=nv12,hwupload`) | Scales with RAM/cores (`<= 2` if `<= 8.5 GB` RAM) | `deepseek-r1:7b` / `qwen2.5:3b` |
| **CPU-Only / Headless CI** | `libx264` (`-preset veryfast` on low RAM, else `medium`, `-crf 18`) | `<= 2` on `<= 8.5 GB` RAM | `deepseek-r1:7b` (>=16 GB RAM) / `qwen2.5:3b` |

- **Automatic Fallback:** `emotion render` and `emotion run` attempt the hardware encoder (`h264_nvenc`, `h264_videotoolbox`, `h264_vaapi`, `h264_qsv`, `h264_amf`) and automatically retry with `libx264` if hardware encoding fails (missing driver, headless VM, or session limit).
- **Concurrency Safety:** `packages/remotion-studio/remotion.config.ts` (`resolveHardwareSafeConcurrency()`) caps Remotion worker tabs (`<= 2` on `<= 4 GB` discrete VRAM or `<= 8.5 GB` RAM) and honors `--concurrency` or `EMOTION_REMOTION_CONCURRENCY` / `REMOTION_CONCURRENCY`.

---

## 2. Free API-Keyless Media Asset Fetcher (`packages/core/src/assets_fetcher.mjs`)

For `broll_kenburns` scenes or icon overlays without paid stock subscriptions:

- `fetchFreeMediaAsset({ query, kind, outDir, offline })` queries **Wikimedia Commons** (`image` / `broll`) or **Iconify** (`icon` / `svg`) with zero API keys, caches assets locally (`path` + `dataUrl`), and falls back deterministically to `buildOfflineSvgFallback(query, kind)` when offline.

---

## 3. Vague Prompt -> Intent & Retention Director (`packages/director/`)

Turn a 2–3 word topic into a retention-engineered `manifest.json` using free local Ollama (`http://localhost:11434/v1`), OpenAI-compatible env, or the built-in deterministic offline heuristic expander:

```bash
node bin/emotion.mjs expand "black holes" --out project/manifest.json
node bin/emotion.mjs expand "why rockets use stages" --series "Space Bites" --episode 1 --offline --out project/manifest.json
# Or directly via packages/director:
node packages/director/src/cli.mjs --prompt "why startups fail" --format 16:9 --out project/manifest.json
```

`expandPromptToManifest()` + `enforceRetentionRules()` (`packages/director/src/{intent_director.mjs,retention_rules.mjs}`):
- Locks a **0–5 s cold-open hook** (`archetype: "hook_kinetic"`), curiosity gap, conversational phrasing, and micro-payoffs.
- Paces scene beats every **2.5–4.0 s** (`BEAT_MIN_SECONDS = 2.5`, `BEAT_MAX_SECONDS = 4.0`) and wraps captions to `<= 44` chars/line (`MAX_CAPTION_CHARS_PER_LINE = 44`).
- Populates structured scene props (`chartData`, `vsData`, `codeSnippet`, `timelineSteps`, `statValue`, `statLabel`, `secondaryCharacter`, `secondarySpeaker`, `brollQuery`, `formula`, `curveType`, `variables`, `derivationSteps`, `axisLabels`, `nodes`, `edges`, `transition`), retention SFX (`riser`, `swoosh_hit`, `type_tick`, `boom_sub`, `ui_click`), `shortRange` for 9:16 extraction, and `youtube` SEO metadata seeds (`titles`, `description`, `tags`, `chapters`, `pinnedCommentHook` / `pinnedComment`).

---

## 4. Cinema Scene Grammar (10 Archetypes + Word Highlight Captions + Retention SFX)

All **10 cinema archetypes** (`CINEMA_ARCHETYPES` in `packages/director/src/retention_rules.mjs`):

| Archetype | Renderer | Visual Purpose & Props |
| :--- | :--- | :--- |
| `hook_kinetic` | `HookKineticScene.tsx` | 0–5 s cold-open punch-in headline, radial rays, floating sparks, `badge` |
| `dialogue_stage` | `DialogueStageScene.tsx` | Dual `CharacterAvatar` speakers (`character` + `secondaryCharacter`) with active spotlight & equalizer |
| `data_chart` | `DataChartScene.tsx` | Animated SVG bar/line/area chart (`chartData`) with spring value labels |
| `vs_split` | `VsSplitScene.tsx` | Side-by-side comparison cards (`vsData`) with animated `VS` badge |
| `code_terminal` | `CodeTerminalScene.tsx` | Dark terminal/IDE spotlight (`codeSnippet`) with line-by-line typing & output drawer |
| `timeline_flow` | `TimelineFlowScene.tsx` | Sequential step nodes (`timelineSteps`) connected by a traveling progress beam |
| `callout_stat` | `CalloutStatScene.tsx` | Giant animated count-up metric (`statValue`, `statLabel`) + `@remotion/lottie` pulse badge |
| `broll_kenburns` | `BrollKenBurnsScene.tsx` | Smooth Ken Burns zoom/pan over `brollImage` or procedural SVG backdrop + spotlight vignette |
| `manim_math` | `ManimMathScene.tsx` (or `packages/manim-studio`) | Animated curve plotter & derivation card (`formula`, `curveType`, `variables`, `derivationSteps`, `axisLabels`) |
| `motion_diagram` | `MotionDiagramScene.tsx` (or `packages/motion-canvas-studio`) | Bezier node-graph DAG with directional pulses & feedback arcs (`nodes`, `edges`, fallback `timelineSteps`/`steps`) |

- **Scene Transitions (`SceneTransition`):** `cut`, `zoom_punch`, `slide_left`, `flash`.
- **Word-by-Word Highlight Captions (`WordHighlightCaptions.tsx`):** Consumes `cue.words` (`[{ word, start, end }]`) generated by `packages/audio/tts_lipsync.py` using character/syllable weighting + local speech RMS energy envelope (with proportional timing fallback), rendering crisp high-contrast active-word pills inside `16:9` and `9:16` safe areas.
- **Retention SFX (`packages/audio/sound_design.py`):** Trigger `riser`, `swoosh_hit`, `type_tick`, `boom_sub`, and `ui_click` alongside `whoosh`, `pop`, `tap`, `chalk`, `paper`, `footstep`, `sparkle`, `thud`, `bell`, `chime`.

---

## 5. YouTube Growth Factory (`packages/youtube/`)

Generate the full YouTube publishing bundle from a rendered project (`manifest.json` + `audio/`):

```bash
node bin/emotion.mjs youtube project/manifest.json --out project/youtube-pack
```

Produces inside `--out`:
1. **`thumbnail.png` (`1280x720` via `thumbnail.mjs`):** `@napi-rs/canvas` backdrop, expressive `CharacterRig2D` close-up pose, bold 2–4 word outlined hook text, contrast badge, and series episode pill.
2. **`youtube-metadata.json` & `youtube-metadata.md` (`metadata.mjs`):** 3 A/B/C high-CTR title options, SEO description with deduplicated hashtags (`<= 15`), `00:00` chapter timestamps, keyword tags, `pinnedComment` engagement CTA (plus `## Pinned Comment CTA` in Markdown), `shortsPitch`, and series playlist link.
3. **`short-9x16.mp4` (`shorts_extractor.mjs`):** Native `9:16` (`1080x1920`) highlight cut from `shortRange` (or `--short-range 0-25`) or automatically selected hook + climax beats. **Never center-crops `16:9`:** re-renders natively in `9:16`, slices/re-masters matching audio (`atrim` + `concat` + `-16 LUFS` `loudnorm`), and rebases `captions.json`, `.srt`, `cue.words`, and `visemes`.

---

## 6. Curated Series Daily Automation (`packages/automation/` & `scripts/`)

Maintain a curated topic backlog in `series.json` (`pending` -> `done` | `failed`) and automatically produce one complete episode per day into `outbox/YYYY-MM-DD-epXX-<slug>/`:

```bash
# 1. Initialize a curated series backlog
node bin/emotion.mjs series init ./series.json --name "Tech Explained" --cast "nova,atlas" --style cinema-dark --engine remotion

# 2. Queue episodes (short prompts work!)
node bin/emotion.mjs series add ./series.json --prompt "why rockets use stages"
node bin/emotion.mjs series add ./series.json --prompt "how HTTPS handshakes work"

# 3. Inspect queue status
node bin/emotion.mjs series list ./series.json

# 4. Run next pending episode (or --episode ep-01)
node bin/emotion.mjs daily ./series.json
```

Each `emotion daily` run executes:
`expandPromptToManifest()` -> `manifest.json` -> `emotion run --auto-heal` (`final-16x9.mp4` + Visual QA `qa-report.json` & `contact-sheet.png`) -> `generateThumbnail()` (`thumbnail.png`) -> `generateYoutubeMetadata()` (`youtube-metadata.json` & `.md`) -> `extractShort()` (`short-9x16.mp4`) -> updates `series.json`.

### Cross-Platform Daily Scheduler Scripts

- **Windows 11 (e.g. Dell G5 5587 GTX 1050 Ti) — Task Scheduler:**
  ```powershell
  .\scripts\schedule-windows.ps1 -SeriesPath ".\series.json" -Time "09:00"
  # Preview or remove:
  .\scripts\schedule-windows.ps1 -DryRun
  .\scripts\schedule-windows.ps1 -Unregister
  ```
- **Linux — `systemd --user` timer (with `cron` fallback):**
  ```bash
  ./scripts/schedule-linux.sh --series ./series.json --time 09:00
  # Options: --systemd | --cron | --dry-run | --uninstall
  ```
- **macOS — `launchd` user agent (`~/Library/LaunchAgents/com.emotion.daily.plist`):**
  ```bash
  ./scripts/schedule-macos.sh --series ./series.json --time 09:00
  # Options: --dry-run | --uninstall
  ```

---

## 7. Local Studio Dashboard (`emotion preview --series --outbox`)

Inspect `series.json`, browse `outbox/*` episodes, stream `16:9` and `9:16` MP4s (with HTTP `Range` 206 seeking), preview `thumbnail.png` and `qa/contact-sheet.png`, expand new prompts, and test character rigs in a zero-dependency local web UI:

```bash
node bin/emotion.mjs preview --series ./series.json --outbox ./outbox --port 4173 --host 127.0.0.1
```

Dashboard tabs & endpoints (`bin/preview_server.mjs`):
1. **Studio & Outbox Inspector:** `GET /api/studio`, `GET /api/series`, `GET /api/outbox`, `POST /api/series/init`, `POST /api/series/add`, `POST /api/expand`, plus path-traversal-safe `/outbox/*` media & metadata previews.
2. **Hardware & Voice Telemetry:** `GET /api/profile` showing detected OS, GPU/VRAM, FFmpeg encoder, Remotion concurrency, and recommended local Ollama model.
3. **Rig, Emotion & Viseme Workbench:** Interactive `CharacterAvatar` stage testing all 13 emotion profiles and Preston Blair `X, A-H` mouth visemes.
