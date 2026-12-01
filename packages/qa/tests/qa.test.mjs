import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import {
  runVisualQa,
  parseCaptions,
  analyzeFrameBuffer,
} from '../src/visual_qa.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VISUAL_QA_CLI = path.resolve(__dirname, '../src/visual_qa.mjs');

async function synthMp4({ videoFilter, audioFilter, duration, outPath }) {
  await execFileAsync('ffmpeg', [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-f', 'lavfi',
    '-i', videoFilter,
    '-f', 'lavfi',
    '-i', audioFilter,
    '-t', String(duration),
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-preset', 'ultrafast',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-shortest',
    outPath,
  ], { maxBuffer: 16 * 1024 * 1024 });
}

describe('packages/qa visual_qa', () => {
  test('passes all checks for animated test MP4 with motion, audible audio, and captions', async (t) => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'emotion-qa-pass-'));
    t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const videoPath = path.join(tmpDir, 'animated.mp4');
    const captionsPath = path.join(tmpDir, 'captions.json');
    const outDir = path.join(tmpDir, 'qa-out');

    await synthMp4({
      videoFilter: 'testsrc2=size=640x360:rate=30:duration=4',
      audioFilter: 'sine=frequency=440:duration=4,volume=6dB',
      duration: 4,
      outPath: videoPath,
    });

    await fs.writeFile(captionsPath, JSON.stringify({
      duration: 4.0,
      fps: 30,
      cues: [
        { start: 0.2, end: 1.8, text: 'Hello from eMotion Visual QA!', emotion: 'happy' },
        { start: 2.0, end: 3.7, text: 'Motion, audio, and safe margins check.', emotion: 'neutral' },
      ],
    }, null, 2));

    const report = await runVisualQa({
      videoPath,
      captionsPath,
      outDir,
      expectedWidth: 640,
      expectedHeight: 360,
      expectedRatio: '16:9',
      expectedFps: 30,
    });

    assert.equal(report.passed, true, `Expected QA to pass, failures: ${report.failures.join('; ')}`);
    assert.equal(report.failures.length, 0);
    assert.equal(report.media.video.width, 640);
    assert.equal(report.media.video.height, 360);
    assert.ok(Math.abs(report.media.video.fps - 30) < 0.1);
    assert.ok(report.media.video.frameCount >= 115);
    assert.equal(report.media.audio.present, true);
    assert.ok(report.audio.integratedLufs > -22 && report.audio.integratedLufs < -10);
    assert.ok(report.audio.truePeakDbfs <= -1.0);
    assert.equal(report.visual.blankFrames.length, 0);
    assert.equal(report.visual.frozenIntervals.length, 0);

    const sheetPath = path.join(outDir, 'contact-sheet.png');
    const jsonPath = path.join(outDir, 'qa-report.json');
    const mdPath = path.join(outDir, 'qa-summary.md');

    const [sheetStat, jsonRaw, mdRaw] = await Promise.all([
      fs.stat(sheetPath),
      fs.readFile(jsonPath, 'utf8'),
      fs.readFile(mdPath, 'utf8'),
    ]);
    assert.ok(sheetStat.size > 10_000, 'contact-sheet.png should be non-trivial');
    const sheetMeta = await sharp(sheetPath).metadata();
    assert.equal(sheetMeta.format, 'png');
    assert.ok(sheetMeta.width >= 1200, `Expected high-res contact sheet width, got ${sheetMeta.width}`);

    const parsedJson = JSON.parse(jsonRaw);
    assert.equal(parsedJson.passed, true);
    assert.match(mdRaw, /Visual QA Summary — PASS/);
  });

  test('detects synthetic blank / solid-color and frozen video failure', async (t) => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'emotion-qa-blank-'));
    t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const videoPath = path.join(tmpDir, 'blank-frozen.mp4');
    const outDir = path.join(tmpDir, 'qa-out');

    await synthMp4({
      videoFilter: 'color=c=black:s=640x360:r=30:d=4',
      audioFilter: 'sine=frequency=440:duration=4,volume=6dB',
      duration: 4,
      outPath: videoPath,
    });

    const report = await runVisualQa({ videoPath, outDir });

    assert.equal(report.passed, false);
    assert.equal(report.checks.no_blank_frames.passed, false);
    assert.ok(report.visual.blankFrames.length >= 6);
    assert.equal(report.checks.no_frozen_intervals.passed, false);
    assert.ok(report.visual.frozenIntervals.length >= 1);
    assert.ok(report.visual.maxStaticStretchSec > 2.5);

    const [sheetStat, jsonStat, mdRaw] = await Promise.all([
      fs.stat(path.join(outDir, 'contact-sheet.png')),
      fs.stat(path.join(outDir, 'qa-report.json')),
      fs.readFile(path.join(outDir, 'qa-summary.md'), 'utf8'),
    ]);
    assert.ok(sheetStat.size > 5_000);
    assert.ok(jsonStat.size > 100);
    assert.match(mdRaw, /Visual QA Summary — FAIL/);
  });

  test('detects non-blank frozen/static video stretch > 2.5s (SMPTE static bars)', async (t) => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'emotion-qa-frozen-'));
    t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const videoPath = path.join(tmpDir, 'static-bars.mp4');
    const outDir = path.join(tmpDir, 'qa-out');

    await synthMp4({
      videoFilter: 'smptebars=s=640x360:r=30:d=4',
      audioFilter: 'sine=frequency=440:duration=4,volume=6dB',
      duration: 4,
      outPath: videoPath,
    });

    const report = await runVisualQa({ videoPath, outDir });

    assert.equal(report.passed, false);
    assert.equal(report.checks.no_blank_frames.passed, true, 'Static SMPTE bars should not be flagged as blank');
    assert.equal(report.checks.no_frozen_intervals.passed, false, 'Static SMPTE bars for 4s must trigger frozen interval > 2.5s');
    assert.ok(report.visual.maxStaticStretchSec > 2.5);
  });

  test('detects audio clipping (> -1.0 dBTP) and silent/inaudible audio tracks', async (t) => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'emotion-qa-audio-'));
    t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const clippedPath = path.join(tmpDir, 'clipped.mp4');
    const silentPath = path.join(tmpDir, 'silent.mp4');

    await synthMp4({
      videoFilter: 'testsrc2=size=320x180:rate=30:duration=2',
      audioFilter: 'sine=frequency=440:duration=2,volume=22dB',
      duration: 2,
      outPath: clippedPath,
    });
    await synthMp4({
      videoFilter: 'testsrc2=size=320x180:rate=30:duration=2',
      audioFilter: 'anullsrc=r=44100:cl=mono',
      duration: 2,
      outPath: silentPath,
    });

    const [clippedReport, silentReport] = await Promise.all([
      runVisualQa({ videoPath: clippedPath, outDir: path.join(tmpDir, 'qa-clipped') }),
      runVisualQa({ videoPath: silentPath, outDir: path.join(tmpDir, 'qa-silent') }),
    ]);

    assert.equal(clippedReport.passed, false);
    assert.equal(clippedReport.checks.audio_no_clipping.passed, false);
    assert.ok(clippedReport.audio.truePeakDbfs > -1.0);

    assert.equal(silentReport.passed, false);
    assert.equal(silentReport.checks.audio_voice_audible.passed, false);
    assert.ok(silentReport.audio.integratedLufs < -36.0);
  });

  test('detects low-contrast subtitle pixels vs crisp high-contrast subtitle pixels', async () => {
    const width = 320;
    const height = 180;

    const makeFrameWithSubtitleBand = (bgRgb, fgRgb) => {
      const buf = Buffer.alloc(width * height * 3);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const p = (y * width + x) * 3;
          // Draw synthetic background gradient outside subtitle band so frame isn't blank
          if (y < 120) {
            buf[p] = (x + y) % 255;
            buf[p + 1] = 80;
            buf[p + 2] = 140;
          } else {
            buf[p] = bgRgb[0];
            buf[p + 1] = bgRgb[1];
            buf[p + 2] = bgRgb[2];
          }
        }
      }
      // Draw glyph-like crisp stripes in the subtitle safe area (y: 138..154, x: 60..260)
      for (let y = 138; y < 154; y += 2) {
        for (let x = 60; x < 260; x += 4) {
          const p = (y * width + x) * 3;
          buf[p] = fgRgb[0];
          buf[p + 1] = fgRgb[1];
          buf[p + 2] = fgRgb[2];
          buf[p + 3] = fgRgb[0];
          buf[p + 4] = fgRgb[1];
          buf[p + 5] = fgRgb[2];
        }
      }
      return buf;
    };

    const lowContrastBuf = makeFrameWithSubtitleBand([26, 26, 26], [66, 66, 66]);
    const highContrastBuf = makeFrameWithSubtitleBand([26, 26, 26], [248, 250, 252]);

    const lowResult = analyzeFrameBuffer(lowContrastBuf, width, height);
    const highResult = analyzeFrameBuffer(highContrastBuf, width, height);

    assert.equal(lowResult.isBlank, false);
    assert.equal(lowResult.subtitle.hasTextEdges, true);
    assert.equal(lowResult.subtitle.lowContrastDetected, true);
    assert.ok(lowResult.subtitle.localEdgeContrastP90 < 3.0);

    assert.equal(highResult.subtitle.hasTextEdges, true);
    assert.equal(highResult.subtitle.lowContrastDetected, false);
    assert.ok(highResult.subtitle.localEdgeContrastP90 >= 10.0);

    // Also test real SVG-rendered typography contrast
    const svgLowImg = await sharp(Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="240" fill="#0f172a"/><rect y="240" width="640" height="120" fill="#1e293b"/><circle cx="320" cy="120" r="70" fill="#38bdf8"/><text x="320" y="305" text-anchor="middle" fill="#3b475a" font-size="26" font-weight="700" font-family="sans-serif">Low Contrast Caption</text></svg>',
    )).removeAlpha().raw().toBuffer({ resolveWithObject: true });

    const svgLowResult = analyzeFrameBuffer(svgLowImg.data, svgLowImg.info.width, svgLowImg.info.height);
    assert.equal(svgLowResult.isBlank, false);
    assert.equal(svgLowResult.subtitle.lowContrastDetected, true);
    assert.ok(svgLowResult.subtitle.localEdgeContrastP90 < 3.0);
  });

  test('supports 9:16 portrait video and WebVTT captions', async (t) => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'emotion-qa-portrait-'));
    t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const videoPath = path.join(tmpDir, 'portrait.mp4');
    const vttPath = path.join(tmpDir, 'captions.vtt');
    const outDir = path.join(tmpDir, 'qa-portrait');

    await synthMp4({
      videoFilter: 'testsrc2=size=360x640:rate=30:duration=3',
      audioFilter: 'sine=frequency=440:duration=3,volume=6dB',
      duration: 3,
      outPath: videoPath,
    });

    await fs.writeFile(vttPath, [
      'WEBVTT',
      '',
      '00:00.100 --> 00:01.400',
      'Vertical 9:16 safe area',
      '',
      '00:01.500 --> 00:02.800',
      'Above social UI chrome',
      '',
    ].join('\n'));

    const report = await runVisualQa({
      videoPath,
      captionsPath: vttPath,
      outDir,
      expectedRatio: '9:16',
      expectedWidth: 360,
      expectedHeight: 640,
      expectedFps: 30,
    });

    assert.equal(report.passed, true, `Portrait QA failures: ${report.failures.join('; ')}`);
    assert.equal(report.media.video.aspectRatio, '9:16');
    assert.equal(report.visual.subtitleSafety.safeBoxNormalized.yMax, 0.85);
    const meta = await sharp(path.join(outDir, 'contact-sheet.png')).metadata();
    assert.equal(meta.format, 'png');
    assert.ok(meta.height > 800);
  });

  test('parses SRT/VTT captions and executes visual_qa.mjs CLI with expected exit codes', async (t) => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'emotion-qa-cli-'));
    t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

    const srtPath = path.join(tmpDir, 'test.srt');
    await fs.writeFile(srtPath, [
      '1',
      '00:00:00,100 --> 00:00:01,500',
      'First caption line',
      '',
      '2',
      '00:00:01,600 --> 00:00:02,800',
      'Second caption line',
      '',
    ].join('\n'));

    const parsedSrt = await parseCaptions(srtPath);
    assert.equal(parsedSrt.format, 'srt');
    assert.equal(parsedSrt.cues.length, 2);
    assert.ok(Math.abs(parsedSrt.cues[0].start - 0.1) < 1e-6);
    assert.ok(Math.abs(parsedSrt.maxCueEnd - 2.8) < 1e-6);

    const goodMp4 = path.join(tmpDir, 'good.mp4');
    const badMp4 = path.join(tmpDir, 'bad.mp4');
    await synthMp4({
      videoFilter: 'testsrc2=size=320x180:rate=30:duration=3',
      audioFilter: 'sine=frequency=440:duration=3,volume=6dB',
      duration: 3,
      outPath: goodMp4,
    });
    await synthMp4({
      videoFilter: 'color=c=blue:s=320x180:r=30:d=3',
      audioFilter: 'sine=frequency=440:duration=3,volume=6dB',
      duration: 3,
      outPath: badMp4,
    });

    const { stdout } = await execFileAsync('node', [
      VISUAL_QA_CLI,
      '--video', goodMp4,
      '--captions', srtPath,
      '--out-dir', path.join(tmpDir, 'cli-good-qa'),
      '--json',
    ]);
    const cliReport = JSON.parse(stdout);
    assert.equal(cliReport.passed, true);

    await assert.rejects(
      () => execFileAsync('node', [
        VISUAL_QA_CLI,
        '--video', badMp4,
        '--out-dir', path.join(tmpDir, 'cli-bad-qa'),
      ]),
      (err) => err.code === 1,
    );
  });
});
