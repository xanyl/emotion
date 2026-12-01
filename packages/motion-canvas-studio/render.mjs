#!/usr/bin/env node
/**
 * Headless deterministic Motion Canvas renderer.
 * Spins up an ephemeral Vite server + headless Chromium via playwright-core,
 * captures deterministic PNG frames via @motion-canvas/core Renderer,
 * and encodes a crisp H.264 MP4 via FFmpeg with zero GUI clicks.
 */

import {spawn} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import motionCanvas from '@motion-canvas/vite-plugin';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function findChromeExecutable() {
  const envBin = process.env.CHROME_EXECUTABLE || process.env.REMOTION_BROWSER_EXECUTABLE;
  if (envBin && fs.existsSync(envBin)) {
    return envBin;
  }

  const systemCandidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  for (const candidate of systemCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  const pwCache = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  if (fs.existsSync(pwCache)) {
    const dirs = fs
      .readdirSync(pwCache)
      .filter((d) => d.startsWith('chromium-') || d.startsWith('chromium_headless_shell-'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const bins = [
        path.join(pwCache, dir, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        path.join(pwCache, dir, 'chrome-mac', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        path.join(pwCache, dir, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'),
        path.join(pwCache, dir, 'chrome-linux', 'chrome'),
      ];
      for (const bin of bins) {
        if (fs.existsSync(bin)) {
          return bin;
        }
      }
    }
  }

  throw new Error(
    'No local Chromium/Chrome binary found. Set CHROME_EXECUTABLE or install Google Chrome / Playwright Chromium.',
  );
}

function parseArgs(argv) {
  const opts = {
    out: '/tmp/mc-smoke.mp4',
    project: './src/project.ts',
    ratio: '16:9',
    fps: 30,
    duration: null,
    audio: '',
    srt: '',
    props: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for ${arg}`);
      }
      return argv[++i];
    };
    switch (arg) {
      case '--out':
        opts.out = next();
        break;
      case '--project':
        opts.project = next();
        break;
      case '--ratio':
        opts.ratio = next();
        break;
      case '--fps':
        opts.fps = Number(next());
        break;
      case '--duration':
        opts.duration = Number(next());
        break;
      case '--audio':
        opts.audio = next();
        break;
      case '--srt':
        opts.srt = next();
        break;
      case '--props': {
        const raw = next();
        if (fs.existsSync(raw)) {
          opts.props = JSON.parse(fs.readFileSync(raw, 'utf8'));
        } else {
          opts.props = JSON.parse(raw);
        }
        break;
      }
      case '-h':
      case '--help':
        console.log(`Usage: node packages/motion-canvas-studio/render.mjs [options]
  --out <path.mp4>      Output MP4 path (default: /tmp/mc-smoke.mp4)
  --project <path.ts>   Motion Canvas project file (default: ./src/project.ts)
  --ratio <16:9|9:16>   Aspect ratio (default: 16:9)
  --fps <num>           Framerate (default: 30)
  --duration <sec>      Render duration in seconds (default: 3)
  --audio <path>        Optional WAV/MP3 audio track to mux
  --srt <path>          Optional SRT subtitle file to mux
  --props <json|file>   Optional JSON props / Motion Canvas variables`);
        process.exit(0);
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, {stdio: ['ignore', 'pipe', 'pipe']});
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited ${code}:\n${stderr}`));
      }
    });
  });
}

export async function renderMotionCanvas(rawOpts = {}) {
  const props = rawOpts.props || {};
  const ratio = rawOpts.ratio || props.ratio || '16:9';
  const fps = Number(rawOpts.fps || props.fps || 30);
  const durationSeconds = Number(
    rawOpts.duration ??
      props.durationSeconds ??
      props.captions?.duration ??
      3,
  );

  const isPortrait = ratio === '9:16';
  const width = isPortrait ? 1080 : 1920;
  const height = isPortrait ? 1920 : 1080;

  const outPath = path.resolve(rawOpts.out || '/tmp/mc-smoke.mp4');
  await fsp.mkdir(path.dirname(outPath), {recursive: true});

  const projectRel = rawOpts.project || './src/project.ts';
  const mcPluginFactory =
    typeof motionCanvas === 'function' ? motionCanvas : motionCanvas.default;

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-mc-'));
  const framesDir = path.join(tmpDir, 'frames');
  await fsp.mkdir(framesDir, {recursive: true});

  let server;
  let browser;
  try {
    server = await createServer({
      root: __dirname,
      configFile: false,
      logLevel: 'silent',
      server: {
        host: '127.0.0.1',
        port: 0,
        strictPort: false,
      },
      plugins: [
        mcPluginFactory({
          project: projectRel,
          editor: path.resolve(__dirname, 'src/headless-editor/index.ts'),
        }),
      ],
    });
    await server.listen();
    const addr = server.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 9000;
    const baseUrl = `http://127.0.0.1:${port}/`;

    const executablePath = findChromeExecutable();
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const page = await browser.newPage({
      viewport: {width: 1280, height: 720},
    });

    const consoleErrors = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    let savedFrames = 0;
    await page.exposeFunction('__emotionSaveFrame', async (frameIndex, dataUrl) => {
      const comma = dataUrl.indexOf(',');
      const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
      const buf = Buffer.from(b64, 'base64');
      const file = path.join(framesDir, `frame-${String(frameIndex).padStart(6, '0')}.png`);
      await fsp.writeFile(file, buf);
      savedFrames += 1;
    });

    await page.goto(baseUrl, {waitUntil: 'networkidle'});
    await page.waitForFunction(() => Boolean(window.__emotionReady), {timeout: 30000});

    // Extract optional first caption text for scene variable display
    let captionText = props.captionText;
    if (!captionText) {
      const cues = Array.isArray(props.captions)
        ? props.captions
        : props.captions?.cues || [];
      if (cues.length > 0) {
        captionText = cues.map((c) => c.text).join(' ');
      }
    }

    const variables = {
      ...props,
      ratio,
      durationSeconds,
      ...(captionText ? {captionText} : {}),
    };

    const renderRes = await page.evaluate(
      async (cfg) => {
        return await window.__emotionRender(cfg);
      },
      {width, height, fps, durationSeconds, variables},
    );

    if (renderRes.result !== 0 || savedFrames === 0) {
      throw new Error(
        `Motion Canvas render failed (result=${renderRes.result}, frames=${savedFrames}, pageErrors=${consoleErrors.join('; ')})`,
      );
    }

    const ffmpegArgs = [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      path.join(framesDir, 'frame-%06d.png'),
    ];

    const audioPath = rawOpts.audio ? path.resolve(rawOpts.audio) : '';
    const srtPath = rawOpts.srt ? path.resolve(rawOpts.srt) : '';
    if (audioPath) {
      ffmpegArgs.push('-i', audioPath);
    }
    if (srtPath) {
      ffmpegArgs.push('-i', srtPath);
    }

    ffmpegArgs.push('-map', '0:v:0');
    if (audioPath) {
      ffmpegArgs.push('-map', '1:a:0');
    }
    if (srtPath) {
      ffmpegArgs.push('-map', `${audioPath ? 2 : 1}:0`, '-c:s', 'mov_text');
    }

    ffmpegArgs.push(
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
    );
    if (audioPath) {
      ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
    }
    ffmpegArgs.push(outPath);

    await runFfmpeg(ffmpegArgs);

    const summary = {
      ok: true,
      engine: 'motion-canvas',
      ratio,
      width,
      height,
      fps,
      frames: savedFrames,
      durationSeconds: Number((savedFrames / fps).toFixed(3)),
      output: outPath,
    };
    return summary;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (server) {
      await server.close().catch(() => {});
    }
    await fsp.rm(tmpDir, {recursive: true, force: true}).catch(() => {});
  }
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  renderMotionCanvas(opts)
    .then((summary) => {
      console.log(JSON.stringify(summary));
    })
    .catch((err) => {
      console.error(`[motion-canvas-studio] Error: ${err?.stack || err}`);
      process.exitCode = 1;
    });
}
