#!/usr/bin/env node
/**
 * eMotion Video Studio — Unified 100% Free & Open-Source CLI
 *
 * Subcommands:
 *   doctor        Verify Node, FFmpeg, FFprobe, Python/uv, Manim, Piper/Kokoro, Remotion, Motion Canvas
 *   init          Scaffold a runnable eMotion project manifest
 *   setup-voices  Download/inspect free offline Kokoro-ONNX & Piper neural voices
 *   swarm-plan    Generate a /swarm scene-sharded execution manifest (swarm-manifest.json)
 *   render        Dispatch a render directly to remotion | motion-canvas | manim | drawn | rive | hybrid
 *   run           End-to-end automation: audio/TTS/lip-sync -> video render -> FFmpeg mux -> Visual QA gate
 *   qa            Run automated Visual QA & contact sheet inspection
 *   install-skill Install the eMotion skill into Codex, Muse AI/Code, Gemini/Antigravity, or Claude Code
 */

import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {
  detectHardwareProfile,
  formatHardwareSummary,
  selectVideoEncoder,
} from '../packages/core/src/hardware.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const REMOTION_DIR = path.join(REPO_ROOT, 'packages', 'remotion-studio');
const MC_DIR = path.join(REPO_ROOT, 'packages', 'motion-canvas-studio');
const MANIM_DIR = path.join(REPO_ROOT, 'packages', 'manim-studio');
const QA_SCRIPT = path.join(REPO_ROOT, 'packages', 'qa', 'src', 'visual_qa.mjs');
const SKILL_INSTALLER = path.join(REPO_ROOT, 'skills', 'emotion', 'scripts', 'install.mjs');

function runSyncCapture(cmd, args, cwd = REPO_ROOT) {
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    timeout: 15000,
  });
  return {
    ok: res.status === 0 && !res.error,
    code: res.status,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
    error: res.error ? res.error.message : null,
  };
}

function runStreaming(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, {
      cwd: options.cwd || REPO_ROOT,
      env: options.env || process.env,
      stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    });
    let stdout = '';
    let stderr = '';
    if (options.capture) {
      proc.stdout.on('data', (d) => {
        stdout += d.toString();
      });
      proc.stderr.on('data', (d) => {
        stderr += d.toString();
      });
    }
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0 || options.allowNonZero) {
        resolve({code: code ?? 0, stdout, stderr});
      } else {
        reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}\n${stderr || stdout}`));
      }
    });
  });
}

function findChromeBinary() {
  const envPath = process.env.CHROME_EXECUTABLE || process.env.REMOTION_BROWSER_EXECUTABLE;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    ...(process.platform === 'win32'
      ? [
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        ]
      : []),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  const pwRoots = [
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright'),
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'ms-playwright'),
  ];
  for (const pwCache of pwRoots) {
    if (!fs.existsSync(pwCache)) continue;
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
        path.join(pwCache, dir, 'chrome-win', 'chrome.exe'),
        path.join(pwCache, dir, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
      ];
      for (const bin of bins) {
        if (fs.existsSync(bin)) return bin;
      }
    }
  }
  return null;
}

export function resolveHardwareRuntime(opts = {}) {
  if (opts.encoder && typeof opts.encoder === 'object' && opts.encoder.codec) {
    const concurrency = opts.concurrency ? Number(opts.concurrency) : opts.encoder.remotionConcurrency;
    return {profile: opts.hardwareProfile || null, encoder: opts.encoder, remotionConcurrency: concurrency};
  }
  const profile = opts.hardwareProfile || detectHardwareProfile();
  const encoder = selectVideoEncoder(profile, typeof opts.encoder === 'string' ? opts.encoder : 'auto');
  const remotionConcurrency = opts.concurrency ? Math.max(1, Number(opts.concurrency)) : encoder.remotionConcurrency;
  return {profile, encoder, remotionConcurrency};
}

async function runFfmpegEncodeWithFallback({inputArgs, vf, postArgs = [], outFile, encoder}) {
  const tryHw = Boolean(encoder?.hardwareAccelerated && Array.isArray(encoder?.ffmpegArgs));
  if (tryHw) {
    const hwVf = encoder.vfPrefix ? (vf ? `${vf},${encoder.vfPrefix}` : encoder.vfPrefix) : vf;
    const hwArgs = [
      '-y',
      ...(encoder.preInputArgs || []),
      ...inputArgs,
      ...(hwVf ? ['-vf', hwVf] : []),
      ...encoder.ffmpegArgs,
      ...postArgs,
      outFile,
    ];
    try {
      await runStreaming('ffmpeg', hwArgs, {capture: true});
      return encoder.codec;
    } catch (err) {
      console.error(`[emotion] Hardware encoder "${encoder.codec}" failed (${err.message.split('\n')[0]}), falling back to libx264...`);
    }
  }

  const fbArgs = [
    '-y',
    ...inputArgs,
    ...(vf ? ['-vf', vf] : []),
    ...(encoder?.fallbackArgs || ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p']),
    ...postArgs,
    outFile,
  ];
  await runStreaming('ffmpeg', fbArgs);
  return 'libx264';
}

function parseFlags(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (a === '-h') {
      flags.help = true;
    } else {
      positional.push(a);
    }
  }
  return {flags, positional};
}

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function resolveJsonOrFile(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  if (fs.existsSync(raw)) {
    return JSON.parse(fs.readFileSync(raw, 'utf8'));
  }
  return JSON.parse(raw);
}

function uvAudioArgs(subArgs) {
  return [
    'run',
    '--python',
    '3.12',
    '--with',
    'numpy',
    '--with',
    'scipy',
    '--with',
    'piper-tts',
    '--with',
    'kokoro-onnx',
    '--with',
    'soundfile',
    'python',
    '-m',
    'packages.audio.cli',
    ...subArgs,
  ];
}

// ---------------------------------------------------------------------------
// 1. doctor
// ---------------------------------------------------------------------------
async function cmdDoctor(argv) {
  const {flags} = parseFlags(argv);
  const checks = [];

  const add = (name, ok, detail, required = true) => {
    checks.push({name, ok, required, detail});
  };

  // Node
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  add('node', nodeMajor >= 20, `v${process.versions.node} (${process.execPath})`, true);

  // FFmpeg / FFprobe
  const ff = runSyncCapture('ffmpeg', ['-version']);
  add('ffmpeg', ff.ok, ff.ok ? ff.stdout.split('\n')[0] : 'ffmpeg not found on PATH', true);
  const fp = runSyncCapture('ffprobe', ['-version']);
  add('ffprobe', fp.ok, fp.ok ? fp.stdout.split('\n')[0] : 'ffprobe not found on PATH', true);

  // uv + Python 3.12
  const uv = runSyncCapture('uv', ['--version']);
  add('uv', uv.ok, uv.ok ? uv.stdout : 'uv not found on PATH', true);
  const py = uv.ok
    ? runSyncCapture('uv', ['run', '--python', '3.12', 'python', '--version'])
    : {ok: false, stdout: ''};
  add('python3.12', py.ok, py.ok ? py.stdout : 'Python 3.12 unavailable via uv', true);

  // Manim
  const manim = uv.ok
    ? runSyncCapture('uv', ['run', '--python', '3.12', '--with', 'manim', 'manim', '--version'])
    : {ok: false, stdout: ''};
  const manimLine = manim.stdout.split('\n').filter(Boolean).pop() || manim.stderr.split('\n').pop() || '';
  add('manim', manim.ok, manim.ok ? manimLine : 'Manim CE unavailable via uv', false);

  // Piper & Offline TTS voices
  const piperCheck = uv.ok
    ? runSyncCapture('uv', ['run', '--python', '3.12', '--with', 'piper-tts', 'python', '-c', 'import piper; print("piper-tts installed")'])
    : {ok: false, stdout: ''};
  const kokoroCheck = uv.ok
    ? runSyncCapture('uv', ['run', '--python', '3.12', '--with', 'kokoro-onnx', 'python', '-c', 'import kokoro_onnx; print("kokoro-onnx installed")'])
    : {ok: false, stdout: ''};
  const voiceCacheDir = path.join(os.homedir(), '.cache', 'emotion', 'voices');
  const cachedOnnx = fs.existsSync(voiceCacheDir)
    ? fs.readdirSync(voiceCacheDir).filter((f) => f.endsWith('.onnx') || f.endsWith('.bin'))
    : [];
  const sayCheck = process.platform === 'darwin' ? runSyncCapture('which', ['say']) : {ok: false};
  const winSapiCheck =
    process.platform === 'win32' ? runSyncCapture('where', ['powershell']) : {ok: false};
  const espeakCheck = runSyncCapture(process.platform === 'win32' ? 'where' : 'which', ['espeak-ng']);
  const ttsSummary = [
    piperCheck.ok ? 'piper-tts' : null,
    kokoroCheck.ok ? 'kokoro-onnx' : null,
    sayCheck.ok ? 'macOS say' : null,
    winSapiCheck.ok ? 'Windows SAPI' : null,
    espeakCheck.ok ? 'espeak-ng' : null,
    cachedOnnx.length > 0 ? `${cachedOnnx.length} cached model(s)` : '0 cached models (run setup-voices)',
  ]
    .filter(Boolean)
    .join(', ');
  add('piper-tts / offline-tts', piperCheck.ok || sayCheck.ok || winSapiCheck.ok || espeakCheck.ok, ttsSummary, true);

  // Chrome / Chromium
  const chromeBin = findChromeBinary();
  add('chromium', Boolean(chromeBin), chromeBin || 'No local Chrome/Chromium found', true);

  // Remotion
  const remotionPkg = readJsonIfExists(path.join(REMOTION_DIR, 'package.json'));
  const remotionInstalled = fs.existsSync(path.join(REMOTION_DIR, 'node_modules', '@remotion', 'cli'));
  let remotionVer = remotionPkg?.dependencies?.remotion || '';
  if (remotionInstalled) {
    const rInstalledPkg = readJsonIfExists(
      path.join(REMOTION_DIR, 'node_modules', 'remotion', 'package.json'),
    );
    if (rInstalledPkg?.version) remotionVer = `v${rInstalledPkg.version}`;
  }
  add(
    'remotion',
    remotionInstalled && Boolean(chromeBin),
    remotionInstalled ? `@remotion/cli ${remotionVer} (installed)` : 'Run npm install --prefix packages/remotion-studio',
    true,
  );

  // Motion Canvas
  const mcInstalled =
    fs.existsSync(path.join(MC_DIR, 'node_modules', '@motion-canvas', 'core')) &&
    fs.existsSync(path.join(MC_DIR, 'node_modules', '@motion-canvas', '2d')) &&
    fs.existsSync(path.join(MC_DIR, 'node_modules', 'vite'));
  const mcCorePkg = readJsonIfExists(
    path.join(MC_DIR, 'node_modules', '@motion-canvas', 'core', 'package.json'),
  );
  add(
    'motion-canvas',
    mcInstalled && Boolean(chromeBin),
    mcInstalled
      ? `@motion-canvas/core v${mcCorePkg?.version || '?'} + vite + headless exporter`
      : 'Run npm install --prefix packages/motion-canvas-studio',
    true,
  );

  // Internal packages
  const coreOk = fs.existsSync(path.join(REPO_ROOT, 'packages', 'core', 'src', 'index.mjs'));
  const audioOk = fs.existsSync(path.join(REPO_ROOT, 'packages', 'audio', 'cli.py'));
  const qaOk = fs.existsSync(QA_SCRIPT);
  add('packages/core+audio+qa', coreOk && audioOk && qaOk, `core=${coreOk} audio=${audioOk} qa=${qaOk}`, true);

  // Hardware profile & encoder selection
  const hwProfile = detectHardwareProfile();
  const hwEncoder = selectVideoEncoder(hwProfile, flags.encoder || 'auto');
  add(
    'hardware-encoder',
    true,
    `${hwEncoder.codec} (fallback=${hwEncoder.fallbackCodec}, remotionConcurrency=${hwEncoder.remotionConcurrency}, ollama=${hwEncoder.recommendedOllamaModel}, tier=${hwEncoder.profileTier})`,
    false,
  );

  const requiredFailed = checks.filter((c) => c.required && !c.ok);
  const allOk = requiredFailed.length === 0;

  if (flags.json) {
    console.log(JSON.stringify({ok: allOk, checks, hardware: {profile: hwProfile, encoder: hwEncoder}}, null, 2));
  } else {
    console.log('eMotion Video Studio — Environment Doctor\n');
    for (const c of checks) {
      const tag = c.ok ? '[OK]' : c.required ? '[FAIL]' : '[WARN]';
      console.log(`${tag.padEnd(7)} ${c.name.padEnd(24)} ${c.detail}`);
    }
    console.log('');
    console.log(
      allOk
        ? 'All core open-source rendering engines and tools are ready.'
        : `Missing required dependencies: ${requiredFailed.map((c) => c.name).join(', ')}`,
    );
  }

  if (!allOk && flags.strict) {
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------------------
// 2. init
// ---------------------------------------------------------------------------
async function cmdInit(argv) {
  const {flags, positional} = parseFlags(argv);
  const targetDir = path.resolve(String(flags.dir || positional[0] || './emotion-project'));
  const engine = String(flags.engine || 'remotion');
  const ratio = flags.ratio === '9:16' ? '9:16' : '16:9';
  const title = String(flags.name || flags.title || path.basename(targetDir) || 'eMotion Explainer');
  const speaker = String(flags.speaker || 'nova');
  const emotion = String(flags.emotion || 'excited');
  const fps = Number(flags.fps || 30);

  await fsp.mkdir(targetDir, {recursive: true});

  const manifest = {
    title,
    subtitle: 'Created with eMotion Open-Source Video Studio',
    engine,
    ratio,
    fps,
    character: 'nova',
    speaker,
    emotion,
    music: {
      mood: 'auto',
      bpm: 112,
      gainDb: -15,
      duckDb: -10,
    },
    scenes: [
      {
        id: 'hook',
        title,
        subtitle: '100% Free Open-Source Video Pipeline',
        text: 'Offline speech and lip-sync in action!',
        speaker,
        emotion,
        engine,
        sfx: [{name: 'whoosh', time: 0.0, intensity: 0.7}],
      },
      {
        id: 'payoff',
        title: 'Zero Paid APIs',
        subtitle: 'Remotion · Motion Canvas · Manim · Drawn',
        text: 'Every frame passes automated visual QA.',
        speaker,
        emotion: 'happy',
        engine,
        sfx: [{name: 'chime', time: 0.1, intensity: 0.65}],
      },
    ],
  };

  const manifestPath = path.join(targetDir, 'manifest.json');
  await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const readmePath = path.join(targetDir, 'README.md');
  await fsp.writeFile(
    readmePath,
    `# ${title}

Generated by \`emotion init\`.

## Quick Start

\`\`\`bash
# Render full video (offline TTS + lip-sync + music/SFX + render + Visual QA)
node ${path.relative(process.cwd(), __filename) || 'bin/emotion.mjs'} run ${manifestPath} --out ${path.join(targetDir, 'out', 'final.mp4')}

# Generate a /swarm scene-sharded plan
node ${path.relative(process.cwd(), __filename) || 'bin/emotion.mjs'} swarm-plan --manifest ${manifestPath}
\`\`\`
`,
    'utf8',
  );

  console.log(JSON.stringify({ok: true, dir: targetDir, manifest: manifestPath, engine, ratio}, null, 2));
}

// ---------------------------------------------------------------------------
// 3. setup-voices
// ---------------------------------------------------------------------------
async function cmdSetupVoices(argv) {
  const {flags} = parseFlags(argv);
  const args = ['setup-voices'];
  if (flags.provider) args.push('--provider', String(flags.provider));
  if (flags['cache-dir']) args.push('--cache-dir', String(flags['cache-dir']));
  if (flags['piper-voices']) args.push('--piper-voices', String(flags['piper-voices']));
  if (flags.list) args.push('--list');
  await runStreaming('uv', uvAudioArgs(args));
}

// ---------------------------------------------------------------------------
// 4. swarm-plan
// ---------------------------------------------------------------------------
async function cmdSwarmPlan(argv) {
  const {flags, positional} = parseFlags(argv);
  const manifestPath = flags.manifest || positional[0];
  let manifest = manifestPath ? JSON.parse(await fsp.readFile(path.resolve(String(manifestPath)), 'utf8')) : null;

  if (!manifest) {
    const count = Math.max(1, Number(flags.scenes || 3));
    manifest = {
      title: String(flags.title || 'eMotion Swarm Film'),
      engine: String(flags.engine || 'hybrid'),
      ratio: flags.ratio === '9:16' ? '9:16' : '16:9',
      fps: Number(flags.fps || 30),
      speaker: String(flags.speaker || 'nova'),
      emotion: String(flags.emotion || 'excited'),
      scenes: Array.from({length: count}, (_, i) => ({
        id: `scene-${i + 1}`,
        title: `Scene ${i + 1}`,
        text: `Scene ${i + 1} narration beat.`,
        speaker: String(flags.speaker || 'nova'),
        emotion: String(flags.emotion || 'excited'),
        engine: String(flags.engine && flags.engine !== 'hybrid' ? flags.engine : i === 1 ? 'manim' : 'remotion'),
      })),
    };
  }

  const ratio = manifest.ratio === '9:16' ? '9:16' : '16:9';
  const fps = Number(manifest.fps || 30);
  const scenes = Array.isArray(manifest.scenes) && manifest.scenes.length > 0
    ? manifest.scenes
    : [
        {
          id: 'scene-1',
          title: manifest.title || 'Main Scene',
          text: manifest.text || 'eMotion narration',
          speaker: manifest.speaker || 'nova',
          emotion: manifest.emotion || 'excited',
          engine: manifest.engine || 'remotion',
        },
      ];

  const baseDir = manifestPath ? path.dirname(path.resolve(String(manifestPath))) : process.cwd();
  const outPath = path.resolve(String(flags.out || path.join(baseDir, 'swarm-manifest.json')));

  const workers = [
    {
      name: 'director',
      role: 'Story & Timing Director',
      owns: ['manifest.json', 'storyboard.json'],
      dependsOn: [],
      brief: `Finalize ratio (${ratio}), ${fps}fps, scene beats, speaker casting, emotion tags, and SFX cues in manifest.json. Post scene count and cue map to @voice-lipsync.`,
    },
    {
      name: 'voice-lipsync',
      role: 'Offline TTS & Preston Blair Lip-Sync',
      owns: ['audio/'],
      dependsOn: ['director'],
      brief: `Run \`uv run --python 3.12 --with numpy --with scipy --with piper-tts --with kokoro-onnx python -m packages.audio.cli build --manifest manifest.json --out audio/\`. Post exact measured duration, visemes.json, and captions.json paths to @scene-* and @sound-designer.`,
    },
    ...scenes.map((sc, idx) => {
      const sid = sc.id || `scene-${idx + 1}`;
      const eng = sc.engine || manifest.engine || 'remotion';
      return {
        name: `animator-${sid}`.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 24),
        role: `Scene Animator (${eng})`,
        sceneId: sid,
        engine: eng,
        owns: [`scenes/${sid}/`],
        dependsOn: ['voice-lipsync'],
        brief: `Own ONLY scenes/${sid}/. Wait for @voice-lipsync cue timestamps & visemes.json. Render scenes/${sid}/clip.mp4 natively in ${ratio} @ ${fps}fps using \`${eng}\` (emotion=${sc.emotion || manifest.emotion || 'excited'}, speaker=${sc.speaker || manifest.speaker || 'nova'}).`,
      };
    }),
    {
      name: 'sound-designer',
      role: 'Procedural SFX & -16 LUFS Master',
      owns: ['mix/'],
      dependsOn: ['voice-lipsync'],
      brief: `Synthesize procedural SFX + mood bed, auto-duck under audio/narration.wav, master to -16 LUFS / -1.5 dBTP at mix/mix.wav, and report ebur128 metrics.`,
    },
    {
      name: 'qa-verifier',
      role: 'Automated + Visual QA Gate',
      owns: ['qa/'],
      dependsOn: ['sound-designer', ...scenes.map((sc, idx) => `animator-${sc.id || `scene-${idx + 1}`}`.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 24))],
      brief: `Run \`node packages/qa/src/visual_qa.mjs --video final.mp4 --captions audio/captions.json --out-dir qa/ --ratio ${ratio} --expected-fps ${fps}\`. Inspect qa/contact-sheet.png directly and post PASS or exact failing timestamps.`,
    },
  ];

  const plan = {
    version: 1,
    generatedAt: new Date().toISOString(),
    title: manifest.title || 'eMotion Swarm Video',
    ratio,
    fps,
    engine: manifest.engine || 'hybrid',
    sceneCount: scenes.length,
    workers,
    handoffOrder: [
      'director -> voice-lipsync',
      'voice-lipsync -> [scene animators in parallel, sound-designer]',
      'scene animators + sound-designer -> coordinator mux -> qa-verifier',
    ],
  };

  await fsp.mkdir(path.dirname(outPath), {recursive: true});
  await fsp.writeFile(outPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ok: true, swarmManifest: outPath, workerCount: workers.length, sceneCount: scenes.length}, null, 2));
}

// ---------------------------------------------------------------------------
// Engine dispatch helpers (shared by `render` and `run`)
// ---------------------------------------------------------------------------
async function renderWithRemotion(opts) {
  const outMp4 = path.resolve(opts.out);
  await fsp.mkdir(path.dirname(outMp4), {recursive: true});

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-remotion-'));
  try {
    const publicDir = path.join(tmpDir, 'public');
    await fsp.mkdir(publicDir, {recursive: true});

    const props = {...(opts.props || {})};
    props.ratio = opts.ratio || props.ratio || '16:9';
    props.fps = Number(opts.fps || props.fps || 30);
    if (opts.durationSeconds) props.durationSeconds = Number(opts.durationSeconds);
    if (opts.speaker) props.speaker = opts.speaker;
    if (opts.emotion) props.emotion = opts.emotion;
    if (opts.visemes) props.visemes = opts.visemes;
    if (opts.captions) props.captions = opts.captions;

    if (opts.audio && fs.existsSync(opts.audio)) {
      const audioName = path.basename(opts.audio);
      await fsp.copyFile(opts.audio, path.join(publicDir, audioName));
      props.audioSrc = audioName;
    }

    const propsFile = path.join(tmpDir, 'props.json');
    await fsp.writeFile(propsFile, JSON.stringify(props), 'utf8');

    const remotionBin = path.join(REMOTION_DIR, 'node_modules', '.bin', 'remotion');
    const cmd = fs.existsSync(remotionBin) ? remotionBin : 'npx';
    const baseArgs = fs.existsSync(remotionBin) ? [] : ['remotion'];
    const chromeBin = findChromeBinary();
    const hw = resolveHardwareRuntime(opts);

    const args = [
      ...baseArgs,
      'render',
      'src/index.ts',
      String(opts.composition || 'EmotionMain'),
      outMp4,
      '--props',
      propsFile,
      '--public-dir',
      publicDir,
      '--concurrency',
      String(hw.remotionConcurrency),
      '--overwrite',
    ];
    if (chromeBin) {
      args.push('--browser-executable', chromeBin);
    }

    await runStreaming(cmd, args, {
      cwd: REMOTION_DIR,
      env: {
        ...process.env,
        EMOTION_REMOTION_CONCURRENCY: String(hw.remotionConcurrency),
        REMOTION_CONCURRENCY: String(hw.remotionConcurrency),
      },
    });

    // Optionally attach soft mov_text SRT subtitle stream without re-encoding video
    if (opts.srt && fs.existsSync(opts.srt)) {
      const muxedTmp = path.join(tmpDir, 'with-subs.mp4');
      await runStreaming('ffmpeg', [
        '-y',
        '-i',
        outMp4,
        '-i',
        path.resolve(opts.srt),
        '-map',
        '0',
        '-map',
        '1:0',
        '-c',
        'copy',
        '-c:s',
        'mov_text',
        muxedTmp,
      ]);
      await fsp.copyFile(muxedTmp, outMp4);
    }

    return {
      ok: true,
      engine: 'remotion',
      output: outMp4,
      ratio: props.ratio,
      fps: props.fps,
      concurrency: hw.remotionConcurrency,
    };
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true}).catch(() => {});
  }
}

async function renderWithMotionCanvas(opts) {
  const outMp4 = path.resolve(opts.out);
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-mc-props-'));
  try {
    const props = {...(opts.props || {})};
    if (opts.speaker) props.speaker = opts.speaker;
    if (opts.emotion) props.emotion = opts.emotion;
    if (opts.captions) props.captions = opts.captions;
    if (opts.visemes) props.visemes = opts.visemes;
    if (opts.durationSeconds) props.durationSeconds = Number(opts.durationSeconds);

    const propsFile = path.join(tmpDir, 'props.json');
    await fsp.writeFile(propsFile, JSON.stringify(props), 'utf8');

    const args = [
      path.join(MC_DIR, 'render.mjs'),
      '--out',
      outMp4,
      '--ratio',
      opts.ratio || '16:9',
      '--fps',
      String(opts.fps || 30),
      '--props',
      propsFile,
    ];
    if (opts.durationSeconds) {
      args.push('--duration', String(opts.durationSeconds));
    }
    if (opts.audio && fs.existsSync(opts.audio)) {
      args.push('--audio', path.resolve(opts.audio));
    }
    if (opts.srt && fs.existsSync(opts.srt)) {
      args.push('--srt', path.resolve(opts.srt));
    }

    const res = await runStreaming('node', args, {cwd: MC_DIR, capture: true});
    const lastLine = res.stdout.trim().split('\n').filter(Boolean).pop();
    try {
      return JSON.parse(lastLine);
    } catch {
      return {ok: true, engine: 'motion-canvas', output: outMp4};
    }
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true}).catch(() => {});
  }
}

async function renderWithManim(opts) {
  const outMp4 = path.resolve(opts.out);
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-manim-props-'));
  try {
    const props = {...(opts.props || {})};
    props.ratio = opts.ratio || props.ratio || '16:9';
    if (opts.speaker) props.speaker = opts.speaker;
    if (opts.emotion) props.emotion = opts.emotion;

    const propsFile = path.join(tmpDir, 'props.json');
    await fsp.writeFile(propsFile, JSON.stringify(props), 'utf8');

    const args = [
      'run',
      '--python',
      '3.12',
      '--with',
      'manim',
      'python',
      path.join(MANIM_DIR, 'render_manim.py'),
      '--scene',
      String(opts.scene || 'EmotionShowcaseScene'),
      '--ratio',
      opts.ratio || '16:9',
      '--quality',
      String(opts.quality || 'h'),
      '--fps',
      String(opts.fps || 30),
      '--out',
      outMp4,
      '--props',
      propsFile,
    ];
    if (opts.audio && fs.existsSync(opts.audio)) {
      args.push('--audio', path.resolve(opts.audio));
    }
    if (opts.srt && fs.existsSync(opts.srt)) {
      args.push('--srt', path.resolve(opts.srt));
    }
    if (opts.burnSubtitles) {
      args.push('--burn-subtitles');
    }

    const res = await runStreaming('uv', args, {cwd: REPO_ROOT, capture: true});
    const lastLine = res.stdout.trim().split('\n').filter(Boolean).pop();
    try {
      return JSON.parse(lastLine);
    } catch {
      return {ok: true, engine: 'manim', output: outMp4};
    }
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true}).catch(() => {});
  }
}

async function renderHybrid(opts) {
  const outMp4 = path.resolve(opts.out);
  await fsp.mkdir(path.dirname(outMp4), {recursive: true});
  const props = opts.props || {};
  const ratio = opts.ratio || props.ratio || '16:9';
  const fps = Number(opts.fps || props.fps || 30);
  const scenes = Array.isArray(props.scenes) && props.scenes.length > 0 ? props.scenes : [props];

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-hybrid-'));
  try {
    const clipPaths = [];
    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const scEngine = String(sc.engine || (i % 2 === 0 ? 'remotion' : 'motion-canvas'));
      const scClip = path.join(tmpDir, `scene-${i}.mp4`);
      const scNorm = path.join(tmpDir, `scene-${i}-norm.mp4`);
      const scDur =
        typeof sc.duration === 'number'
          ? sc.duration
          : typeof sc.start === 'number' && typeof sc.end === 'number'
            ? Math.max(1, sc.end - sc.start)
            : Math.max(1.5, (opts.durationSeconds || 4) / scenes.length);

      const sceneOpts = {
        ...opts,
        engine: scEngine,
        out: scClip,
        ratio,
        fps,
        durationSeconds: scDur,
        audio: '',
        srt: '',
        speaker: sc.speaker || opts.speaker,
        emotion: sc.emotion || opts.emotion,
        scene: sc.manimScene || opts.scene,
        props: {
          ...props,
          ...sc,
          captionText:
            sc.captionText ||
            sc.text ||
            sc.narration ||
            (Array.isArray(sc.lines) ? sc.lines.join(' ') : '') ||
            sc.subtitle ||
            '',
          scenes: [sc],
          durationSeconds: scDur,
        },
      };
      await dispatchRender(sceneOpts);

      const w = ratio === '9:16' ? 1080 : 1920;
      const h = ratio === '9:16' ? 1920 : 1080;
      const hw = resolveHardwareRuntime(opts);
      await runFfmpegEncodeWithFallback({
        inputArgs: ['-i', scClip],
        vf: `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,fps=${fps},tpad=stop_mode=clone:stop_duration=2,format=yuv420p`,
        postArgs: ['-t', scDur.toFixed(3), '-an'],
        outFile: scNorm,
        encoder: hw.encoder,
      });
      clipPaths.push(scNorm);
    }

    const concatList = path.join(tmpDir, 'concat.txt');
    await fsp.writeFile(
      concatList,
      clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n',
      'utf8',
    );

    const ffArgs = ['-y', '-f', 'concat', '-safe', '0', '-i', concatList];
    const hasAudio = Boolean(opts.audio && fs.existsSync(opts.audio));
    const hasSrt = Boolean(opts.srt && fs.existsSync(opts.srt));
    if (hasAudio) ffArgs.push('-i', path.resolve(opts.audio));
    if (hasSrt) ffArgs.push('-i', path.resolve(opts.srt));

    ffArgs.push('-map', '0:v:0');
    if (hasAudio) ffArgs.push('-map', '1:a:0');
    if (hasSrt) ffArgs.push('-map', `${hasAudio ? 2 : 1}:0`, '-c:s', 'mov_text');
    ffArgs.push('-c:v', 'copy');
    if (hasAudio) ffArgs.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
    ffArgs.push(outMp4);

    await runStreaming('ffmpeg', ffArgs);
    return {ok: true, engine: 'hybrid', scenes: scenes.length, output: outMp4, ratio, fps};
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true}).catch(() => {});
  }
}

export async function dispatchRender(opts) {
  const hw = resolveHardwareRuntime(opts);
  const enrichedOpts = {
    ...opts,
    encoder: hw.encoder,
    concurrency: hw.remotionConcurrency,
  };
  const engine = String(enrichedOpts.engine || 'remotion').toLowerCase();
  switch (engine) {
    case 'remotion':
      return await renderWithRemotion(enrichedOpts);
    case 'motion-canvas':
    case 'motion_canvas':
    case 'mc':
      return await renderWithMotionCanvas(enrichedOpts);
    case 'manim':
      return await renderWithManim(enrichedOpts);
    case 'drawn':
    case 'rive': {
      const {renderDrawnVideo} = await import('./drawn_render.mjs');
      return await renderDrawnVideo({...enrichedOpts, engine});
    }
    case 'hybrid':
      return await renderHybrid(enrichedOpts);
    default:
      throw new Error(`Unsupported engine "${engine}". Use: remotion | motion-canvas | manim | drawn | rive | hybrid`);
  }
}

// ---------------------------------------------------------------------------
// 5. render
// ---------------------------------------------------------------------------
async function cmdRender(argv) {
  const {flags, positional} = parseFlags(argv);
  const manifest = flags.manifest ? resolveJsonOrFile(String(flags.manifest)) : {};
  const extraProps = flags.props ? resolveJsonOrFile(String(flags.props)) : {};
  const props = {...manifest, ...extraProps};

  const visemes = flags.visemes ? resolveJsonOrFile(String(flags.visemes)) : props.visemes;
  const captions = flags.captions ? resolveJsonOrFile(String(flags.captions)) : props.captions;

  const engine = String(flags.engine || props.engine || 'remotion');
  const ratio = String(flags.ratio || props.ratio || '16:9');
  const fps = Number(flags.fps || props.fps || 30);
  const durationSeconds = Number(
    flags.duration ||
      props.durationSeconds ||
      captions?.duration ||
      visemes?.duration ||
      4,
  );
  const out = String(flags.out || positional[0] || path.join(process.cwd(), 'out', `render-${engine}.mp4`));

  const result = await dispatchRender({
    engine,
    out,
    ratio,
    fps,
    durationSeconds,
    quality: flags.quality || props.quality || 'h',
    scene: flags.scene || props.manimScene,
    composition: flags.composition,
    audio: flags.audio ? String(flags.audio) : '',
    srt: flags.srt ? String(flags.srt) : '',
    speaker: flags.speaker ? String(flags.speaker) : props.speaker,
    emotion: flags.emotion ? String(flags.emotion) : props.emotion,
    character: flags.character ? String(flags.character) : props.character,
    encoder: flags.encoder ? String(flags.encoder) : props.encoder,
    concurrency: flags.concurrency ? Number(flags.concurrency) : undefined,
    visemes,
    captions,
    props,
  });

  console.log(JSON.stringify(result, null, 2));
}

// ---------------------------------------------------------------------------
// 6. run (End-to-End Automation Pipeline)
// ---------------------------------------------------------------------------
async function cmdRun(argv) {
  const {flags, positional} = parseFlags(argv);
  const projectPath = flags.manifest || flags.project || positional[0];
  if (!projectPath) {
    throw new Error('Missing project manifest path. Usage: node bin/emotion.mjs run <project.json> [--out <dir|file.mp4>]');
  }
  const absProjectPath = path.resolve(String(projectPath));
  if (!fs.existsSync(absProjectPath)) {
    throw new Error(`Project manifest not found: ${absProjectPath}`);
  }

  const manifest = JSON.parse(await fsp.readFile(absProjectPath, 'utf8'));
  const ratio = String(flags.ratio || manifest.ratio || '16:9');
  const fps = Number(flags.fps || manifest.fps || 30);
  const engine = String(flags.engine || manifest.engine || 'remotion');
  const quality = String(flags.quality || manifest.quality || 'h');
  const speakerOverride = flags.speaker ? String(flags.speaker) : undefined;
  const emotionOverride = flags.emotion ? String(flags.emotion) : undefined;

  // Support both `--out <dir>` and `--out <file.mp4>` cleanly
  let outDir;
  let finalVideo;
  if (flags.out) {
    const absOut = path.resolve(String(flags.out));
    if (absOut.toLowerCase().endsWith('.mp4')) {
      finalVideo = absOut;
      outDir = flags['work-dir'] ? path.resolve(String(flags['work-dir'])) : path.dirname(absOut);
    } else {
      outDir = absOut;
      finalVideo = path.join(outDir, 'final.mp4');
    }
  } else {
    outDir = path.join(path.dirname(absProjectPath), 'out');
    finalVideo = path.join(outDir, 'final.mp4');
  }

  const audioDir = path.join(outDir, 'audio');
  const qaDir = path.join(outDir, 'qa');
  await fsp.mkdir(audioDir, {recursive: true});
  await fsp.mkdir(qaDir, {recursive: true});

  // Merge CLI overrides into an effective manifest passed to audio CLI
  const effectiveManifest = {
    ...manifest,
    ratio,
    fps,
    engine,
    ...(speakerOverride ? {speaker: speakerOverride} : {}),
    ...(emotionOverride ? {emotion: emotionOverride} : {}),
  };
  if ((speakerOverride || emotionOverride) && Array.isArray(effectiveManifest.scenes)) {
    effectiveManifest.scenes = effectiveManifest.scenes.map((sc) => ({
      ...sc,
      speaker: sc.speaker || speakerOverride || effectiveManifest.speaker,
      emotion: sc.emotion || emotionOverride || effectiveManifest.emotion,
    }));
  }

  const effectiveManifestPath = path.join(outDir, 'effective-manifest.json');
  await fsp.writeFile(effectiveManifestPath, JSON.stringify(effectiveManifest, null, 2) + '\n', 'utf8');

  // Step 1: Offline TTS, Preston Blair lip-sync, captions, procedural SFX + music bed (-16 LUFS)
  console.error('[emotion run] Step 1/3: Synthesizing audio, lip-sync visemes, captions & mix...');
  const audioCliArgs = ['build', '--manifest', effectiveManifestPath, '--out', audioDir, '--fps', String(fps)];
  if (speakerOverride) audioCliArgs.push('--speaker', speakerOverride);
  if (flags.backend) audioCliArgs.push('--backend', String(flags.backend));
  if (flags.voice) audioCliArgs.push('--voice', String(flags.voice));
  if (flags['no-music']) audioCliArgs.push('--no-music');
  if (flags['no-master']) audioCliArgs.push('--no-master');

  const audioRes = await runStreaming('uv', uvAudioArgs(audioCliArgs), {
    cwd: REPO_ROOT,
    capture: true,
  });
  const audioReport = JSON.parse(audioRes.stdout);
  const visemes = JSON.parse(await fsp.readFile(audioReport.outputs.visemes, 'utf8'));
  const captions = JSON.parse(await fsp.readFile(audioReport.outputs.captionsJson, 'utf8'));
  const mixWav = audioReport.outputs.mix;
  const srtPath = audioReport.outputs.captionsSrt;
  const measuredDuration = Number(audioReport.duration || captions.duration || 4);

  // Align scene start/end timestamps to measured cues (continuous timeline up to measuredDuration)
  const builtCues = Array.isArray(captions.cues) ? captions.cues : [];
  let cueCursor = 0;
  const rawAligned = Array.isArray(effectiveManifest.scenes)
    ? effectiveManifest.scenes.map((sc, idx) => {
        const lineCount = Array.isArray(sc.lines) && sc.lines.length > 0 ? sc.lines.length : 1;
        const slice = builtCues.slice(cueCursor, cueCursor + lineCount);
        cueCursor += slice.length;
        const firstCue = slice[0] || builtCues[idx];
        const lastCue = slice[slice.length - 1] || firstCue;
        return {
          ...sc,
          ...(firstCue
            ? {
                start: firstCue.start,
                end: lastCue.end,
                speaker: firstCue.speaker || sc.speaker,
                emotion: firstCue.emotion || sc.emotion,
              }
            : {}),
        };
      })
    : [];
  const alignedScenes = rawAligned.map((sc, idx) => {
    const start = idx === 0 ? 0 : Number(sc.start ?? 0);
    const nextStart = rawAligned[idx + 1]?.start;
    const end = idx === rawAligned.length - 1 ? measuredDuration : Number(nextStart ?? sc.end ?? measuredDuration);
    return {
      ...sc,
      start,
      end: Math.max(start + 0.5, end),
      duration: Math.max(0.5, end - start),
    };
  });

  // Step 2: Render video via selected engine
  const hw = resolveHardwareRuntime({
    encoder: flags.encoder ? String(flags.encoder) : effectiveManifest.encoder,
    concurrency: flags.concurrency ? Number(flags.concurrency) : undefined,
  });
  console.error(
    `[emotion run] Step 2/3: Rendering ${measuredDuration.toFixed(2)}s (${ratio} @ ${fps}fps) with "${engine}" [encoder=${hw.encoder.codec}, concurrency=${hw.remotionConcurrency}]...`,
  );
  const renderSummary = await dispatchRender({
    engine,
    out: finalVideo,
    ratio,
    fps,
    durationSeconds: measuredDuration,
    quality,
    scene: flags.scene || effectiveManifest.manimScene,
    audio: mixWav,
    srt: srtPath,
    speaker: speakerOverride || effectiveManifest.speaker,
    emotion: emotionOverride || effectiveManifest.emotion,
    character: effectiveManifest.character || 'nova',
    encoder: hw.encoder,
    concurrency: hw.remotionConcurrency,
    visemes,
    captions,
    props: {
      ...effectiveManifest,
      scenes: alignedScenes,
      visemes,
      captions,
      durationSeconds: measuredDuration,
    },
  });

  // Step 3: Automated Visual QA Gate
  let qaReport = null;
  if (!flags['skip-qa']) {
    console.error('[emotion run] Step 3/3: Running Visual QA gate...');
    const qaArgs = [
      QA_SCRIPT,
      '--video',
      finalVideo,
      '--captions',
      audioReport.outputs.captionsJson,
      '--out-dir',
      qaDir,
      '--ratio',
      ratio,
      '--expected-fps',
      String(fps),
      '--expected-duration',
      String(measuredDuration),
      '--json',
    ];
    const qaRes = await runStreaming('node', qaArgs, {
      cwd: REPO_ROOT,
      capture: true,
      allowNonZero: true,
    });
    try {
      qaReport = JSON.parse(qaRes.stdout);
    } catch {
      qaReport = {passed: qaRes.code === 0, raw: qaRes.stdout, stderr: qaRes.stderr};
    }

    let healed = false;
    if (flags['auto-heal'] && !qaReport?.passed) {
      console.error('[emotion run] --auto-heal: patching flagged caption lengths / contrast and re-rendering...');
      const wrap46 = (txt) => {
        const words = String(txt || '').trim().split(/\s+/).filter(Boolean);
        const lines = [];
        let cur = '';
        for (const w of words) {
          const next = cur ? `${cur} ${w}` : w;
          if (next.length <= 46 || !cur) cur = next;
          else { lines.push(cur); cur = w; }
        }
        if (cur) lines.push(cur);
        return lines.join('\n');
      };
      const healedScenes = alignedScenes.map((sc) => ({
        ...sc,
        text: sc.text ? wrap46(sc.text) : sc.text,
        burnSubtitles: true,
      }));
      await dispatchRender({
        engine,
        out: finalVideo,
        ratio,
        fps,
        durationSeconds: measuredDuration,
        quality,
        scene: flags.scene || effectiveManifest.manimScene,
        audio: mixWav,
        srt: srtPath,
        speaker: speakerOverride || effectiveManifest.speaker,
        emotion: emotionOverride || effectiveManifest.emotion,
        character: effectiveManifest.character || 'nova',
        encoder: hw.encoder,
        concurrency: hw.remotionConcurrency,
        visemes,
        captions,
        burnSubtitles: true,
        props: {
          ...effectiveManifest,
          scenes: healedScenes,
          visemes,
          captions,
          durationSeconds: measuredDuration,
        },
      });
      const healQa = await runStreaming('node', qaArgs, {cwd: REPO_ROOT, capture: true, allowNonZero: true});
      try {
        qaReport = JSON.parse(healQa.stdout);
      } catch {
        qaReport = {passed: healQa.code === 0, raw: healQa.stdout, stderr: healQa.stderr};
      }
      healed = Boolean(qaReport?.passed);
    }

    const summary = {
      ok: Boolean(qaReport?.passed),
      video: finalVideo,
      engine,
      ratio,
      fps,
      durationSeconds: measuredDuration,
      audio: audioReport.outputs,
      render: renderSummary,
      qa: {
        passed: Boolean(qaReport?.passed),
        reportJson: path.join(qaDir, 'qa-report.json'),
        contactSheet: path.join(qaDir, 'contact-sheet.png'),
        summaryMd: path.join(qaDir, 'qa-summary.md'),
        failures: qaReport?.failures || [],
      },
    };
    console.log(JSON.stringify(summary, null, 2));
    if (!qaReport?.passed || qaRes.code !== 0) {
      process.exitCode = 1;
    }
    return;
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        video: finalVideo,
        engine,
        ratio,
        fps,
        durationSeconds: measuredDuration,
        audio: audioReport.outputs,
        render: renderSummary,
      },
      null,
      2,
    ),
  );
}

// ---------------------------------------------------------------------------
// 7 & 8. qa & install-skill
// ---------------------------------------------------------------------------
async function cmdQa(argv) {
  const res = await runStreaming('node', [QA_SCRIPT, ...argv], {allowNonZero: true});
  process.exitCode = res.code;
}

async function cmdInstallSkill(argv) {
  const res = await runStreaming('node', [SKILL_INSTALLER, ...argv], {allowNonZero: true});
  process.exitCode = res.code;
}

async function cmdPreview(argv) {
  const {flags, positional} = parseFlags(argv);
  if (flags.help) {
    console.log(`Usage: emotion preview [dir] [options]

Launch the zero-dependency eMotion Local Studio Dashboard.

Options:
  --port <number>    Port to bind (default: 4173, use 0 for ephemeral port)
  --host <address>   Host interface to bind (default: 127.0.0.1)
  --series <path>    Path to series.json (default: <dir>/series.json)
  --outbox <dir>     Path to outbox directory (default: <dir>/outbox)
`);
    return;
  }
  const {startPreviewServer} = await import('./preview_server.mjs');
  const port = flags.port !== undefined && flags.port !== true ? Number(flags.port) : 4173;
  const host = flags.host && flags.host !== true ? String(flags.host) : '127.0.0.1';
  const projectDir = positional[0] ? path.resolve(positional[0]) : process.cwd();
  const seriesPath = flags.series && flags.series !== true ? path.resolve(String(flags.series)) : null;
  const outboxDir = flags.outbox && flags.outbox !== true ? path.resolve(String(flags.outbox)) : null;
  const info = await startPreviewServer({port, host, projectDir, seriesPath, outboxDir});
  console.log(
    `eMotion Local Studio Dashboard running at ${info.url} (series=${info.seriesPath}, outbox=${info.outboxDir}) (Ctrl+C to stop)`,
  );
}

// ---------------------------------------------------------------------------
// 9. profile, expand, youtube, series, daily
// ---------------------------------------------------------------------------
async function cmdProfile(argv) {
  const {flags} = parseFlags(argv);
  const profile = detectHardwareProfile();
  const selection = selectVideoEncoder(profile, flags.encoder ? String(flags.encoder) : 'auto');
  if (flags.json) {
    console.log(JSON.stringify({ok: true, profile, selection}, null, 2));
    return;
  }
  console.log('eMotion Video Studio — Hardware & Encoder Profile\n');
  console.log(formatHardwareSummary(profile, selection));
}

async function cmdExpand(argv) {
  const {flags, positional} = parseFlags(argv);
  const prompt = String(flags.prompt || positional.join(' ') || '').trim();
  if (!prompt) {
    throw new Error('Missing prompt. Usage: node bin/emotion.mjs expand "<prompt>" [--out manifest.json]');
  }
  const {expandPromptToManifest} = await import('../packages/director/src/intent_director.mjs');
  const hw = resolveHardwareRuntime({encoder: flags.encoder ? String(flags.encoder) : 'auto'});
  const manifest = await expandPromptToManifest({
    prompt,
    series: flags.series ? String(flags.series) : undefined,
    episodeNumber: flags.episode ? Number(flags.episode) : undefined,
    format: flags.format ? String(flags.format) : undefined,
    ratio: flags.ratio ? String(flags.ratio) : flags.format === '9:16' ? '9:16' : '16:9',
    fps: flags.fps ? Number(flags.fps) : 30,
    engine: flags.engine ? String(flags.engine) : 'remotion',
    provider: flags.provider ? String(flags.provider) : undefined,
    model: flags.model ? String(flags.model) : undefined,
    offline: Boolean(flags.offline),
    resolveAssets: Boolean(flags['resolve-assets']),
    hardwareProfile: {
      ...hw.profile,
      recommendedOllamaModel: hw.encoder.recommendedOllamaModel,
      remotionConcurrency: hw.remotionConcurrency,
    },
  });

  if (flags.out) {
    const outPath = path.resolve(String(flags.out));
    await fsp.mkdir(path.dirname(outPath), {recursive: true});
    await fsp.writeFile(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({ok: true, manifest: outPath, title: manifest.title, scenes: manifest.scenes.length, meta: manifest.meta}, null, 2));
  } else {
    console.log(JSON.stringify(manifest, null, 2));
  }
}

async function cmdYoutube(argv) {
  const {flags, positional} = parseFlags(argv);
  const manifestArg = flags.manifest || positional[0];
  if (!manifestArg) {
    throw new Error('Missing manifest path. Usage: node bin/emotion.mjs youtube <manifest.json> [--out <dir>]');
  }
  const absManifest = path.resolve(String(manifestArg));
  if (!fs.existsSync(absManifest)) {
    throw new Error(`Manifest not found: ${absManifest}`);
  }
  const manifest = JSON.parse(await fsp.readFile(absManifest, 'utf8'));
  const baseDir = path.dirname(absManifest);
  const outDir = path.resolve(String(flags.out || baseDir));
  await fsp.mkdir(outDir, {recursive: true});

  const findSibling = (explicit, relCandidates) => {
    if (explicit && fs.existsSync(path.resolve(String(explicit)))) return path.resolve(String(explicit));
    for (const rel of relCandidates) {
      const p1 = path.join(outDir, rel);
      if (fs.existsSync(p1)) return p1;
      const p2 = path.join(baseDir, rel);
      if (fs.existsSync(p2)) return p2;
    }
    return null;
  };

  const audioPath = findSibling(flags.audio, ['audio/mix.wav', 'audio/narration.wav', 'mix.wav']);
  const captionsPath = findSibling(flags.captions, ['audio/captions.json', 'captions.json']);
  const visemesPath = findSibling(flags.visemes, ['audio/visemes.json', 'visemes.json']);
  const captions = captionsPath ? JSON.parse(await fsp.readFile(captionsPath, 'utf8')) : null;
  const visemes = visemesPath ? JSON.parse(await fsp.readFile(visemesPath, 'utf8')) : null;

  const {extractShort, generateThumbnail, generateYoutubeMetadata} = await import('../packages/youtube/src/index.mjs');
  const hw = resolveHardwareRuntime({
    encoder: flags.encoder ? String(flags.encoder) : undefined,
    concurrency: flags.concurrency ? Number(flags.concurrency) : undefined,
  });

  const seriesName = flags.series ? String(flags.series) : manifest.seriesName;
  const episodeNumber = flags.episode ? Number(flags.episode) : manifest.episodeNumber;

  let thumbnail = null;
  if (!flags['skip-thumbnail']) {
    thumbnail = await generateThumbnail({
      manifest,
      hookText: flags.hook ? String(flags.hook) : undefined,
      seriesName,
      episodeNumber,
      outPath: path.join(outDir, 'thumbnail.png'),
    });
  }

  let metadata = null;
  if (!flags['skip-metadata']) {
    metadata = await generateYoutubeMetadata({
      manifest,
      captions,
      series: {
        seriesName,
        episodeNumber,
        youtubePlaylistUrl: flags.playlist ? String(flags.playlist) : manifest.youtube?.seriesUrl,
      },
      outDir,
    });
  }

  let shortCut = null;
  if (!flags['skip-short']) {
    const shortManifest = {...manifest};
    if (flags['short-range']) {
      const parts = String(flags['short-range']).split(/[-,:]/).map(Number);
      if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
        shortManifest.shortRange = {start: parts[0], end: parts[1]};
      }
    }
    shortCut = await extractShort({
      manifest: shortManifest,
      captions,
      visemes,
      audio: audioPath || '',
      fps: Number(flags.fps || manifest.fps || 30),
      engine: String(flags.engine || manifest.engine || 'remotion'),
      out: path.join(outDir, 'short-9x16.mp4'),
      concurrency: hw.remotionConcurrency,
      encoder: hw.encoder,
      renderFn: dispatchRender,
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        outDir,
        thumbnail: thumbnail?.path || null,
        metadataJson: metadata?.jsonPath || null,
        metadataMd: metadata?.mdPath || null,
        short: shortCut?.output || null,
      },
      null,
      2,
    ),
  );
}

async function cmdSeries(argv) {
  const sub = argv[0];
  const rest = argv.slice(1);
  const {flags, positional} = parseFlags(rest);
  const {addEpisode, initSeries, listEpisodes} = await import('../packages/automation/src/series_runner.mjs');

  if (sub === 'init') {
    const seriesPath = path.resolve(String(flags.file || flags.series || positional[0] || './series.json'));
    const res = await initSeries(seriesPath, {
      seriesName: flags.name || flags.seriesName || positional[1] || 'eMotion Series',
      cast: flags.cast,
      visualStyle: flags.style || flags.visualStyle,
      engine: flags.engine,
      ratio: flags.ratio,
      fps: flags.fps ? Number(flags.fps) : undefined,
      outboxDir: flags.outbox,
      youtubePlaylistUrl: flags.playlist,
      force: Boolean(flags.force),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (sub === 'add') {
    const seriesPath = path.resolve(String(flags.file || flags.series || positional[0] || './series.json'));
    const prompt = String(flags.prompt || positional[1] || flags.title || '').trim();
    const res = await addEpisode(seriesPath, {
      prompt,
      title: flags.title ? String(flags.title) : undefined,
      number: flags.number ? Number(flags.number) : undefined,
      id: flags.id ? String(flags.id) : undefined,
      speaker: flags.speaker ? String(flags.speaker) : undefined,
      emotion: flags.emotion ? String(flags.emotion) : undefined,
      engine: flags.engine ? String(flags.engine) : undefined,
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (sub === 'list') {
    const seriesPath = path.resolve(String(flags.file || flags.series || positional[0] || './series.json'));
    const res = await listEpisodes(seriesPath, {status: flags.status ? String(flags.status) : undefined});
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  throw new Error('Usage: node bin/emotion.mjs series <init|add|list> [series.json] [options]');
}

async function cmdDaily(argv) {
  const {flags, positional} = parseFlags(argv);
  const seriesPath = path.resolve(String(flags.series || flags.file || positional[0] || './series.json'));
  const {runDailyEpisode} = await import('../packages/automation/src/series_runner.mjs');
  const res = await runDailyEpisode(seriesPath, {
    episode: flags.episode,
    outboxDir: flags.outbox ? String(flags.outbox) : undefined,
    engine: flags.engine ? String(flags.engine) : undefined,
    ratio: flags.ratio ? String(flags.ratio) : undefined,
    fps: flags.fps ? Number(flags.fps) : undefined,
    provider: flags.provider ? String(flags.provider) : undefined,
    encoder: flags.encoder ? String(flags.encoder) : undefined,
    skipShort: Boolean(flags['skip-short']),
  });
  console.log(JSON.stringify(res, null, 2));
}

function printHelp() {
  console.log(`eMotion Video Studio CLI (100% Free & Open-Source)

Usage:
  emotion <command> [options]

Commands:
  doctor         Verify Node, FFmpeg, FFprobe, uv/Python, Manim, Piper/Kokoro, Remotion, Motion Canvas
  profile        Show detected OS, GPU/VRAM, FFmpeg encoder, Remotion concurrency & Ollama model
  expand <prompt> Expand a short prompt into a retention-engineered manifest.json
  youtube <mf>   Generate 1280x720 thumbnail, SEO metadata/chapters & native 9:16 Short
  series <cmd>   Manage curated series: init | add | list
  daily <series> Run next pending episode (expand -> emotion run -> YouTube package)
  init [dir]     Scaffold a new eMotion video project with manifest.json
  setup-voices   Pre-download free offline Kokoro-ONNX v1.0 & Piper neural voices
  swarm-plan     Generate /swarm scene-sharded plan (swarm-manifest.json)
  render         Render using remotion | motion-canvas | manim | drawn | rive | hybrid
  run <manifest> End-to-end pipeline: audio/TTS/lip-sync -> render -> FFmpeg mux -> Visual QA gate
  qa             Run Visual QA & contact sheet inspection (packages/qa/src/visual_qa.mjs)
  preview [dir]  Launch Local Studio Dashboard [--port 4173] [--host 127.0.0.1] [--series path] [--outbox dir]
  install-skill  Install eMotion skill to Codex, Muse AI/Code, Gemini/Antigravity, or Claude Code
`);
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  if (!cmd || cmd === '-h' || cmd === '--help') {
    printHelp();
    return;
  }

  const rest = args.slice(1);
  switch (cmd) {
    case 'doctor':
      await cmdDoctor(rest);
      break;
    case 'profile':
      await cmdProfile(rest);
      break;
    case 'expand':
      await cmdExpand(rest);
      break;
    case 'youtube':
      await cmdYoutube(rest);
      break;
    case 'series':
      await cmdSeries(rest);
      break;
    case 'daily':
      await cmdDaily(rest);
      break;
    case 'init':
      await cmdInit(rest);
      break;
    case 'setup-voices':
      await cmdSetupVoices(rest);
      break;
    case 'swarm-plan':
      await cmdSwarmPlan(rest);
      break;
    case 'render':
      await cmdRender(rest);
      break;
    case 'run':
      await cmdRun(rest);
      break;
    case 'qa':
      await cmdQa(rest);
      break;
    case 'preview':
      await cmdPreview(rest);
      break;
    case 'install-skill':
      await cmdInstallSkill(rest);
      break;
    default:
      console.error(`Unknown command: ${cmd}\n`);
      printHelp();
      process.exitCode = 1;
  }
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMainModule) {
  main().catch((err) => {
    console.error(`[emotion] Error: ${err?.stack || err}`);
    process.exitCode = 1;
  });
}
