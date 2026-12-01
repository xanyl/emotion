#!/usr/bin/env node
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCaptions, validateCaptionCues, getActiveCaptionAt } from './captions.mjs';
import {
  probeMedia,
  measureLoudness,
  extractSampledFrames,
  parseFps,
  formatAspectRatio,
} from './media.mjs';
import {
  analyzeFrames,
  analyzeFrameBuffer,
  compareFrameBuffers,
  computeSafeAreaBox,
  relativeLuminance,
  contrastRatio,
} from './pixel_analysis.mjs';
import { buildContactSheet, formatTimestamp } from './contact_sheet.mjs';

export {
  parseCaptions,
  validateCaptionCues,
  getActiveCaptionAt,
  probeMedia,
  measureLoudness,
  extractSampledFrames,
  parseFps,
  formatAspectRatio,
  analyzeFrames,
  analyzeFrameBuffer,
  compareFrameBuffers,
  computeSafeAreaBox,
  relativeLuminance,
  contrastRatio,
  buildContactSheet,
  formatTimestamp,
};

const ASPECT_RATIOS = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:3': 4 / 3,
};

/**
 * Evaluate all media, loudness, visual, and subtitle checks against thresholds.
 * @param {{
 *   media: Awaited<ReturnType<typeof probeMedia>>,
 *   audio: Awaited<ReturnType<typeof measureLoudness>>,
 *   visual: Awaited<ReturnType<typeof analyzeFrames>>,
 *   captions: Awaited<ReturnType<typeof parseCaptions>>|null,
 *   options: Record<string, any>
 * }} ctx
 */
export function evaluateChecks({ media, audio, visual, captions, options }) {
  const checks = {};
  const warnings = [];
  const failures = [];

  const record = (key, passed, message, extra = {}) => {
    checks[key] = { passed, message, ...extra };
    if (!passed) {
      failures.push(`${key}: ${message}`);
    }
  };

  // 1. Video stream & codec
  const v = media.video;
  const videoOk = v.present && Boolean(v.codec) && v.width > 0 && v.height > 0 && v.width % 2 === 0 && v.height % 2 === 0;
  record(
    'video_stream',
    videoOk,
    videoOk
      ? `Video stream OK (${v.codec}, ${v.width}x${v.height}, ${v.pixFmt || 'unknown'})`
      : `Invalid or missing video stream (${v.present ? `${v.width}x${v.height} ${v.codec}` : 'absent'})`,
  );

  // 2. Resolution, FPS & frame count
  const resIssues = [];
  if (options.expectedWidth && v.width !== options.expectedWidth) {
    resIssues.push(`width ${v.width} !== expected ${options.expectedWidth}`);
  }
  if (options.expectedHeight && v.height !== options.expectedHeight) {
    resIssues.push(`height ${v.height} !== expected ${options.expectedHeight}`);
  }
  if (options.expectedRatio) {
    const targetRatio = ASPECT_RATIOS[options.expectedRatio];
    const actualRatio = v.width / Math.max(1, v.height);
    if (targetRatio && Math.abs(actualRatio - targetRatio) > 0.03) {
      resIssues.push(`aspect ratio ${v.aspectRatio} does not match expected ${options.expectedRatio}`);
    }
  }
  const expectedFps = options.expectedFps ?? captions?.declaredFps ?? null;
  if (!v.fps || v.fps <= 0) {
    resIssues.push('invalid FPS');
  } else if (expectedFps && Math.abs(v.fps - expectedFps) > 0.15) {
    resIssues.push(`FPS ${v.fps} !== expected ${expectedFps}`);
  }
  if (!v.frameCount || v.frameCount <= 0) {
    resIssues.push('zero frame count');
  } else if (v.fps && media.duration > 0) {
    const expectedCount = v.fps * media.duration;
    const countTolerance = Math.max(3, expectedCount * 0.06);
    if (Math.abs(v.frameCount - expectedCount) > countTolerance) {
      resIssues.push(`frame count ${v.frameCount} inconsistent with ${v.fps}fps * ${media.duration.toFixed(2)}s`);
    }
  }
  record(
    'resolution_fps',
    resIssues.length === 0,
    resIssues.length === 0
      ? `Resolution & timing OK (${v.width}x${v.height} ${v.aspectRatio} @ ${v.fps} fps, ${v.frameCount} frames)`
      : resIssues.join('; '),
  );

  // 3. Duration match (container, streams, expected duration, captions)
  const durationTol = options.durationTolerance ?? 0.5;
  const durIssues = [];
  if (!media.duration || media.duration <= 0) {
    durIssues.push('media duration is 0s');
  } else {
    if (options.expectedDuration != null && Math.abs(media.duration - options.expectedDuration) > durationTol) {
      durIssues.push(`duration ${media.duration.toFixed(2)}s deviates from expected ${options.expectedDuration.toFixed(2)}s`);
    }
    if (captions?.declaredDuration != null && Math.abs(media.duration - captions.declaredDuration) > durationTol) {
      durIssues.push(`duration ${media.duration.toFixed(2)}s deviates from captions duration ${captions.declaredDuration.toFixed(2)}s`);
    }
    if (captions?.cues?.length && captions.maxCueEnd > media.duration + 0.35) {
      durIssues.push(`last caption cue ends at ${captions.maxCueEnd.toFixed(2)}s after video ends at ${media.duration.toFixed(2)}s`);
    }
    if (v.duration && media.audio.present && media.audio.duration) {
      if (Math.abs(v.duration - media.audio.duration) > 0.75) {
        warnings.push(`Video (${v.duration.toFixed(2)}s) and audio (${media.audio.duration.toFixed(2)}s) stream durations differ.`);
      }
    }
  }
  record(
    'duration_match',
    durIssues.length === 0,
    durIssues.length === 0
      ? `Duration verified (${media.duration.toFixed(2)}s)`
      : durIssues.join('; '),
  );

  // 4. Audio stream & loudness checks
  const requireAudio = options.requireAudio !== false;
  const maxTruePeak = options.maxTruePeak ?? -1.0;
  const minLufs = options.minLufs ?? -36.0;
  const maxLufs = options.maxLufs ?? -5.0;

  if (!media.audio.present) {
    if (requireAudio) {
      record('audio_stream', false, 'Missing audio stream');
      record('audio_no_clipping', false, 'Cannot verify true peak: no audio stream');
      record('audio_voice_audible', false, 'Cannot verify voice loudness: no audio stream');
    } else {
      warnings.push('Audio checks skipped (no audio stream and allowNoAudio enabled).');
      record('audio_stream', true, 'Skipped (no audio allowed)', { skipped: true });
      record('audio_no_clipping', true, 'Skipped (no audio allowed)', { skipped: true });
      record('audio_voice_audible', true, 'Skipped (no audio allowed)', { skipped: true });
    }
  } else {
    const a = media.audio;
    const audioStreamOk = Boolean(a.codec) && (a.sampleRate ?? 0) > 0 && (a.channels ?? 0) > 0;
    record(
      'audio_stream',
      audioStreamOk,
      audioStreamOk
        ? `Audio stream OK (${a.codec}, ${a.sampleRate} Hz, ${a.channels}ch)`
        : 'Invalid audio stream metadata',
    );

    const noClipping = audio.truePeakDbfs !== null && audio.truePeakDbfs <= maxTruePeak;
    record(
      'audio_no_clipping',
      noClipping,
      audio.truePeakDbfs !== null
        ? `True Peak ${audio.truePeakDbfs.toFixed(2)} dBTP (limit <= ${maxTruePeak.toFixed(1)} dBTP)`
        : 'Unable to parse ebur128 true peak',
    );

    const voiceAudible =
      audio.integratedLufs !== null &&
      audio.integratedLufs >= minLufs &&
      audio.integratedLufs <= maxLufs;
    record(
      'audio_voice_audible',
      voiceAudible,
      audio.integratedLufs !== null
        ? `Integrated loudness ${audio.integratedLufs.toFixed(2)} LUFS (audible range ${minLufs}..${maxLufs} LUFS)`
        : 'Unable to parse ebur128 integrated loudness',
    );

    if (voiceAudible && (audio.integratedLufs < -24.0 || audio.integratedLufs > -10.0)) {
      warnings.push(
        `Loudness ${audio.integratedLufs.toFixed(1)} LUFS is audible but outside ideal web mastering band (-24 to -10 LUFS).`,
      );
    }
  }

  // 5. Blank / solid-color frames
  const maxBlankFrames = options.maxBlankFrames ?? 0;
  const blankCount = visual.blankFrames.length;
  const blankPassed = blankCount <= maxBlankFrames;
  record(
    'no_blank_frames',
    blankPassed,
    blankPassed
      ? `No blank/solid-color frames across ${visual.frames.length} sampled frames`
      : `Detected ${blankCount} blank/solid-color frame(s) (timestamps: ${visual.blankFrames.map((f) => `${f.timestamp.toFixed(2)}s`).join(', ')})`,
  );

  // 6. Frozen / static intervals > 2.5s
  const maxStaticSeconds = options.maxStaticSeconds ?? 2.5;
  const frozenCount = visual.frozenIntervals.length;
  const frozenPassed = frozenCount === 0;
  record(
    'no_frozen_intervals',
    frozenPassed,
    frozenPassed
      ? `Motion verified (max static stretch ${visual.maxStaticStretchSec.toFixed(2)}s <= ${maxStaticSeconds.toFixed(1)}s)`
      : `Detected ${frozenCount} frozen/static stretch(es) > ${maxStaticSeconds.toFixed(1)}s (${visual.frozenIntervals.map((iv) => `${iv.start.toFixed(2)}s-${iv.end.toFixed(2)}s [${iv.duration.toFixed(2)}s]`).join(', ')})`,
  );

  // 7. Subtitle safe-area & contrast
  const sub = visual.subtitleSafety;
  for (const issue of sub.captionCueIssues) {
    if (issue.type !== 'invalid_timing') {
      warnings.push(`Caption readability: ${issue.message}`);
    }
  }
  const subIssues = [];
  if (sub.lowContrastFrames.length > 0) {
    subIssues.push(
      `${sub.lowContrastFrames.length} frame(s) have low subtitle-area contrast (< ${(options.minSubtitleContrast ?? 3.0).toFixed(1)}:1, min ${sub.minObservedContrastRatio}:1)`,
    );
  }
  if (sub.unsafeMarginFrames.length > 0) {
    subIssues.push(`${sub.unsafeMarginFrames.length} frame(s) place dense text strokes inside unsafe outer margin`);
  }
  const invalidTimingCues = sub.captionCueIssues.filter((i) => i.type === 'invalid_timing');
  if (invalidTimingCues.length > 0) {
    subIssues.push(`${invalidTimingCues.length} caption cue(s) have invalid timing`);
  }
  record(
    'subtitle_safe_area_contrast',
    subIssues.length === 0,
    subIssues.length === 0
      ? `Subtitle safe-area & contrast OK${sub.minObservedContrastRatio ? ` (min edge contrast ${sub.minObservedContrastRatio}:1)` : ''}`
      : subIssues.join('; '),
  );

  return {
    passed: failures.length === 0,
    checks,
    warnings,
    failures,
  };
}

/**
 * Render a human- and agent-readable Markdown QA checklist & summary.
 * @param {any} report
 * @returns {string}
 */
export function formatQaMarkdown(report) {
  const { media, audio, visual, checks, warnings, failures, passed } = report;
  const statusBadge = passed ? 'PASS' : 'FAIL';

  const checkRows = Object.entries(checks)
    .map(([name, c]) => {
      const box = c.passed ? '[x]' : '[ ]';
      return `- ${box} **\`${name}\`** — ${c.message}`;
    })
    .join('\n');

  const lines = [
    `# Visual QA Summary — ${statusBadge}`,
    '',
    `- **Video**: \`${report.videoPath}\``,
    `- **Captions**: ${report.captionsPath ? `\`${report.captionsPath}\`` : '_none_'}`,
    `- **Contact Sheet**: \`${report.artifacts.contactSheet}\``,
    `- **Generated**: ${report.generatedAt}`,
    '',
    '## Automated QA Checklist',
    '',
    checkRows,
    '',
    '## Stream & Loudness Metrics',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Resolution / Aspect | ${media.video.width}x${media.video.height} (${media.video.aspectRatio}) |`,
    `| Video Codec / Pixel Format | ${media.video.codec || 'n/a'} / ${media.video.pixFmt || 'n/a'} |`,
    `| FPS / Frame Count | ${media.video.fps ?? 'n/a'} fps / ${media.video.frameCount ?? 'n/a'} (${media.video.frameCountSource}) |`,
    `| Duration | ${media.duration.toFixed(2)}s |`,
    `| Audio Stream | ${media.audio.present ? `${media.audio.codec} ${media.audio.sampleRate} Hz ${media.audio.channels}ch` : 'none'} |`,
    `| Integrated Loudness | ${audio.integratedLufs !== null ? `${audio.integratedLufs.toFixed(2)} LUFS` : 'n/a'} |`,
    `| True Peak | ${audio.truePeakDbfs !== null ? `${audio.truePeakDbfs.toFixed(2)} dBTP` : 'n/a'} |`,
    `| Sampled Frames | ${visual.sampledFrameCount} (every ~${visual.sampleIntervalSec}s) |`,
    `| Blank Frames | ${visual.blankFrames.length} |`,
    `| Frozen Stretches (>2.5s) | ${visual.frozenIntervals.length} (max stretch: ${visual.maxStaticStretchSec.toFixed(2)}s) |`,
    `| Min Edge Contrast | ${visual.subtitleSafety.minObservedContrastRatio !== null ? `${visual.subtitleSafety.minObservedContrastRatio}:1` : 'n/a (no burned text edges)'} |`,
    '',
  ];

  if (failures.length > 0) {
    lines.push('## Failures', '');
    for (const f of failures) {
      lines.push(`- ${f}`);
    }
    lines.push('');
  }

  if (warnings.length > 0) {
    lines.push('## Warnings', '');
    for (const w of warnings) {
      lines.push(`- ${w}`);
    }
    lines.push('');
  }

  lines.push(
    '## Agent-in-the-Loop Visual Inspection Checklist',
    '',
    `Open \`${path.basename(report.artifacts.contactSheet)}\` and inspect every tile for:`,
    '- [ ] Character proportions, expressions, and lip-sync mouth shapes align with audio emotion',
    '- [ ] Motion pacing feels natural with no unintended jump cuts or clipping elements',
    '- [ ] Text, callouts, and subtitles remain inside the cyan safe-area dashed guide with crisp contrast',
    '- [ ] Color palette, typography, and brand styling remain consistent across scenes',
    '',
  );

  return lines.join('\n');
}

/**
 * Run the full Visual QA pipeline on a rendered MP4 and write artifacts to outDir.
 * @param {{
 *   videoPath: string,
 *   captionsPath?: string|null,
 *   outDir?: string,
 *   expectedDuration?: number|null,
 *   durationTolerance?: number,
 *   expectedWidth?: number|null,
 *   expectedHeight?: number|null,
 *   expectedRatio?: string|null,
 *   expectedFps?: number|null,
 *   sampleIntervalSec?: number,
 *   maxSampleFrames?: number,
 *   maxStaticSeconds?: number,
 *   blankVarianceThreshold?: number,
 *   staticMeanDeltaThreshold?: number,
 *   staticChangedRatioThreshold?: number,
 *   minLufs?: number,
 *   maxLufs?: number,
 *   maxTruePeak?: number,
 *   minSubtitleContrast?: number,
 *   requireAudio?: boolean,
 *   keepFrames?: boolean,
 *   showSafeAreaGuides?: boolean,
 *   maxContactTiles?: number
 * }} options
 */
export async function runVisualQa(options) {
  if (!options?.videoPath) {
    throw new Error('videoPath is required for runVisualQa()');
  }

  const absVideo = path.resolve(options.videoPath);
  const absCaptions = options.captionsPath ? path.resolve(options.captionsPath) : null;
  const outDir = options.outDir
    ? path.resolve(options.outDir)
    : path.join(path.dirname(absVideo), 'qa');

  await fs.mkdir(outDir, { recursive: true });

  const captions = absCaptions ? await parseCaptions(absCaptions) : null;
  const media = await probeMedia(absVideo);

  const audio = media.audio.present
    ? await measureLoudness(absVideo)
    : { hasAudio: false, integratedLufs: null, truePeakDbfs: null, loudnessRangeLu: null };

  const keepFrames = Boolean(options.keepFrames);
  const framesDir = keepFrames
    ? path.join(outDir, 'frames')
    : await fs.mkdtemp(path.join(os.tmpdir(), 'emotion-qa-frames-'));

  try {
    const extraction = await extractSampledFrames(
      absVideo,
      media.duration,
      media.video.fps || 30,
      framesDir,
      {
        sampleIntervalSec: options.sampleIntervalSec,
        maxSampleFrames: options.maxSampleFrames,
      },
    );

    const visual = await analyzeFrames(extraction.frames, {
      maxStaticSeconds: options.maxStaticSeconds,
      blankVarianceThreshold: options.blankVarianceThreshold,
      staticMeanDeltaThreshold: options.staticMeanDeltaThreshold,
      staticChangedRatioThreshold: options.staticChangedRatioThreshold,
      minSubtitleContrast: options.minSubtitleContrast,
      captions,
    });

    const evalResult = evaluateChecks({
      media,
      audio,
      visual,
      captions,
      options,
    });

    const contactSheetPath = path.join(outDir, 'contact-sheet.png');
    const reportJsonPath = path.join(outDir, 'qa-report.json');
    const summaryMdPath = path.join(outDir, 'qa-summary.md');

    const visualSummary = {
      sampledFrameCount: visual.frames.length,
      sampleIntervalSec: extraction.sampleIntervalSec,
      blankFrames: visual.blankFrames,
      frozenIntervals: visual.frozenIntervals,
      maxStaticStretchSec: visual.maxStaticStretchSec,
      subtitleSafety: visual.subtitleSafety,
      frames: visual.frames.map((f) => ({
        index: f.index,
        timestamp: f.timestamp,
        meanLuminance: f.meanLuminance,
        luminanceVariance: f.luminanceVariance,
        luminanceStdDev: f.luminanceStdDev,
        dynamicRange: f.dynamicRange,
        isBlank: f.isBlank,
        deltaFromPrev: f.deltaFromPrev,
        subtitle: f.subtitle,
        flags: f.flags,
        ...(keepFrames ? { path: f.path } : {}),
      })),
    };

    const contactSheetMeta = await buildContactSheet({
      frameResults: visual.frames,
      media,
      audio: {
        ...audio,
        noClipping: evalResult.checks.audio_no_clipping.passed,
        voiceAudible: evalResult.checks.audio_voice_audible.passed,
      },
      visual: visualSummary,
      passed: evalResult.passed,
      videoPath: absVideo,
      outPath: contactSheetPath,
      showSafeAreaGuides: options.showSafeAreaGuides !== false,
      maxTiles: options.maxContactTiles ?? 16,
    });

    const report = {
      schemaVersion: '1.0.0',
      generatedAt: new Date().toISOString(),
      passed: evalResult.passed,
      videoPath: absVideo,
      captionsPath: absCaptions,
      outDir,
      artifacts: {
        contactSheet: contactSheetPath,
        reportJson: reportJsonPath,
        summaryMd: summaryMdPath,
      },
      contactSheet: contactSheetMeta,
      media,
      audio: {
        ...audio,
        noClipping: evalResult.checks.audio_no_clipping.passed,
        voiceAudible: evalResult.checks.audio_voice_audible.passed,
        withinMasteringTarget:
          audio.integratedLufs !== null &&
          audio.integratedLufs >= -24.0 &&
          audio.integratedLufs <= -10.0,
      },
      visual: visualSummary,
      checks: evalResult.checks,
      warnings: evalResult.warnings,
      failures: evalResult.failures,
    };

    const markdown = formatQaMarkdown(report);
    await fs.writeFile(reportJsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await fs.writeFile(summaryMdPath, markdown, 'utf8');

    return report;
  } finally {
    if (!keepFrames) {
      await fs.rm(framesDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

/**
 * Parse CLI arguments for visual_qa.mjs.
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  const opts = {
    help: false,
    json: false,
    failExit: true,
    requireAudio: true,
    keepFrames: false,
    showSafeAreaGuides: true,
  };

  const readVal = (idx, flag) => {
    if (idx + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
    return argv[idx + 1];
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--video':
        opts.videoPath = readVal(i, arg);
        i += 1;
        break;
      case '--captions':
        opts.captionsPath = readVal(i, arg);
        i += 1;
        break;
      case '--out-dir':
        opts.outDir = readVal(i, arg);
        i += 1;
        break;
      case '--expected-duration':
        opts.expectedDuration = Number(readVal(i, arg));
        i += 1;
        break;
      case '--duration-tolerance':
        opts.durationTolerance = Number(readVal(i, arg));
        i += 1;
        break;
      case '--expected-width':
        opts.expectedWidth = Number(readVal(i, arg));
        i += 1;
        break;
      case '--expected-height':
        opts.expectedHeight = Number(readVal(i, arg));
        i += 1;
        break;
      case '--ratio':
        opts.expectedRatio = readVal(i, arg);
        i += 1;
        break;
      case '--expected-fps':
        opts.expectedFps = Number(readVal(i, arg));
        i += 1;
        break;
      case '--sample-interval':
        opts.sampleIntervalSec = Number(readVal(i, arg));
        i += 1;
        break;
      case '--max-static-seconds':
        opts.maxStaticSeconds = Number(readVal(i, arg));
        i += 1;
        break;
      case '--min-lufs':
        opts.minLufs = Number(readVal(i, arg));
        i += 1;
        break;
      case '--max-lufs':
        opts.maxLufs = Number(readVal(i, arg));
        i += 1;
        break;
      case '--max-true-peak':
        opts.maxTruePeak = Number(readVal(i, arg));
        i += 1;
        break;
      case '--min-contrast':
        opts.minSubtitleContrast = Number(readVal(i, arg));
        i += 1;
        break;
      case '--allow-no-audio':
        opts.requireAudio = false;
        break;
      case '--keep-frames':
        opts.keepFrames = true;
        break;
      case '--no-safe-guides':
        opts.showSafeAreaGuides = false;
        break;
      case '--no-fail-exit':
        opts.failExit = false;
        break;
      case '--json':
        opts.json = true;
        break;
      default:
        if (!arg.startsWith('-') && !opts.videoPath) {
          opts.videoPath = arg;
        } else {
          throw new Error(`Unknown CLI argument: ${arg}`);
        }
        break;
    }
  }

  return opts;
}

function printHelp() {
  console.log(`eMotion Visual QA & Verification

Usage:
  node packages/qa/src/visual_qa.mjs --video <path.mp4> [options]

Options:
  --video <path>              Path to rendered MP4 video (required)
  --captions <path>           Optional captions file (.json, .srt, .vtt)
  --out-dir <dir>             Output directory (default: <video-dir>/qa)
  --expected-duration <sec>   Expected duration in seconds
  --duration-tolerance <sec>  Duration tolerance (default: 0.5)
  --expected-width <px>       Expected video width
  --expected-height <px>      Expected video height
  --ratio <16:9|9:16|1:1|4:3> Expected aspect ratio
  --expected-fps <fps>        Expected frame rate
  --sample-interval <sec>     Frame sampling interval (default: 0.5)
  --max-static-seconds <sec>  Max frozen/static stretch allowed (default: 2.5)
  --min-lufs <lufs>           Min audible integrated loudness (default: -36.0)
  --max-lufs <lufs>           Max integrated loudness (default: -5.0)
  --max-true-peak <dbtp>      Max allowed true peak dBTP (default: -1.0)
  --min-contrast <ratio>      Min WCAG contrast for burned-in subtitle text (default: 3.0)
  --allow-no-audio            Do not fail if video has no audio stream
  --keep-frames               Keep extracted PNG frames in <out-dir>/frames
  --no-safe-guides            Omit cyan safe-area guide overlays on contact-sheet.png
  --no-fail-exit              Exit 0 even when QA checks fail
  --json                      Print full JSON report to stdout
  -h, --help                  Show help
`);
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (!opts.videoPath) {
    printHelp();
    process.exitCode = 1;
    return;
  }

  const report = await runVisualQa(opts);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatQaMarkdown(report));
  }

  if (!report.passed && opts.failExit) {
    process.exitCode = 1;
  }
}

const isEntrypoint = (() => {
  if (!process.argv[1]) return false;
  try {
    return fsSync.realpathSync(process.argv[1]) === fsSync.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[visual_qa] Error: ${err?.message || err}`);
    process.exitCode = 1;
  });
}
