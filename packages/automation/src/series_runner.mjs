/**
 * @module @emotion/automation/series_runner
 * Curated series manager (`series.json`) and daily autonomous episode production:
 * initSeries -> addEpisode -> listEpisodes -> runDailyEpisode
 * (expands vague prompts via packages/director, renders 16:9 via emotion run,
 * builds YouTube thumbnail/metadata/native 9:16 Short, and updates series.json).
 */

import {spawn} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {detectHardwareProfile, selectVideoEncoder} from '../../core/src/hardware.mjs';
import {extractShort, generateThumbnail, generateYoutubeMetadata} from '../../youtube/src/index.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const EMOTION_BIN = path.join(REPO_ROOT, 'bin', 'emotion.mjs');

export function slugify(text) {
  const clean = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'episode';
}

export function formatOutboxFolderName(episode, date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const yyyyMmDd = d.toISOString().slice(0, 10);
  const epNum = String(episode?.number ?? 1).padStart(2, '0');
  const slug = slugify(episode?.title || episode?.prompt || episode?.id || 'episode');
  return `${yyyyMmDd}-ep${epNum}-${slug}`;
}

async function readSeriesFile(seriesPath) {
  const absPath = path.resolve(String(seriesPath));
  if (!fs.existsSync(absPath)) {
    throw new Error(`Series file not found: ${absPath}`);
  }
  const data = JSON.parse(await fsp.readFile(absPath, 'utf8'));
  if (!Array.isArray(data.episodes)) {
    data.episodes = [];
  }
  return {absPath, data};
}

async function writeSeriesFile(absPath, data) {
  await fsp.mkdir(path.dirname(absPath), {recursive: true});
  const tmpPath = `${absPath}.tmp-${process.pid}`;
  await fsp.writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await fsp.rename(tmpPath, absPath);
}

function runNodeCommand(args, cwd = REPO_ROOT) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve({code, stdout, stderr});
      else reject(new Error(`node ${args.join(' ')} exited ${code}:\n${stderr || stdout}`));
    });
  });
}

/**
 * Initialize a new curated series manifest (`series.json`).
 */
export async function initSeries(seriesPath, options = {}) {
  const absPath = path.resolve(String(seriesPath));
  if (fs.existsSync(absPath) && !options.force) {
    throw new Error(`Series file already exists: ${absPath} (pass force: true to overwrite)`);
  }

  const seriesName = String(options.seriesName || options.name || 'eMotion Series').trim();
  const castRaw = options.cast ?? ['nova', 'atlas'];
  const cast = Array.isArray(castRaw)
    ? castRaw.map((c) => String(c).trim()).filter(Boolean)
    : String(castRaw).split(',').map((c) => c.trim()).filter(Boolean);

  const series = {
    version: 1,
    seriesName,
    slug: slugify(seriesName),
    description: String(options.description || `Curated YouTube explainer series: ${seriesName}`),
    cast: cast.length > 0 ? cast : ['nova'],
    speaker: String(options.speaker || cast[0] || 'nova'),
    character: String(options.character || 'nova'),
    visualStyle: String(options.visualStyle || options.style || 'cinema-dark'),
    engine: String(options.engine || 'remotion'),
    ratio: options.ratio === '9:16' ? '9:16' : '16:9',
    fps: Number(options.fps || 30),
    youtubePlaylistUrl: String(options.youtubePlaylistUrl || options.playlistUrl || ''),
    outboxDir: String(options.outboxDir || 'outbox'),
    createdAt: new Date().toISOString(),
    episodes: [],
  };

  await writeSeriesFile(absPath, series);
  return {ok: true, seriesPath: absPath, series};
}

/**
 * Add an episode to an existing `series.json`.
 */
export async function addEpisode(seriesPath, episodeOpts = {}) {
  const {absPath, data} = await readSeriesFile(seriesPath);
  const prompt = String(episodeOpts.prompt || episodeOpts.title || '').trim();
  if (!prompt) {
    throw new Error('Episode prompt (or title) is required');
  }

  const maxNum = data.episodes.reduce((m, ep) => Math.max(m, Number(ep.number || 0)), 0);
  const number = Number(episodeOpts.number ?? maxNum + 1);
  const id = String(episodeOpts.id || `ep-${String(number).padStart(2, '0')}`);

  if (data.episodes.some((ep) => ep.id === id)) {
    throw new Error(`Episode with id "${id}" already exists in ${absPath}`);
  }

  const episode = {
    id,
    number,
    title: String(episodeOpts.title || prompt).trim(),
    prompt,
    status: 'pending',
    outDir: null,
    createdAt: new Date().toISOString(),
    completedAt: null,
    error: null,
    ...(episodeOpts.speaker ? {speaker: String(episodeOpts.speaker)} : {}),
    ...(episodeOpts.emotion ? {emotion: String(episodeOpts.emotion)} : {}),
    ...(episodeOpts.engine ? {engine: String(episodeOpts.engine)} : {}),
  };

  data.episodes.push(episode);
  await writeSeriesFile(absPath, data);

  return {
    ok: true,
    seriesPath: absPath,
    episode,
    totalEpisodes: data.episodes.length,
  };
}

/**
 * List episodes in `series.json` with summary counts.
 */
export async function listEpisodes(seriesPath, filter = {}) {
  const {absPath, data} = await readSeriesFile(seriesPath);
  const statusFilter = filter.status ? String(filter.status).toLowerCase() : null;
  const episodes = statusFilter
    ? data.episodes.filter((ep) => String(ep.status).toLowerCase() === statusFilter)
    : data.episodes;

  const summary = {
    total: data.episodes.length,
    pending: data.episodes.filter((e) => e.status === 'pending').length,
    done: data.episodes.filter((e) => e.status === 'done').length,
    failed: data.episodes.filter((e) => e.status === 'failed').length,
  };

  return {
    ok: true,
    seriesPath: absPath,
    seriesName: data.seriesName,
    cast: data.cast,
    visualStyle: data.visualStyle,
    engine: data.engine,
    ratio: data.ratio,
    summary,
    episodes,
  };
}

async function defaultExpandPrompt(params) {
  const mod = await import('../../director/src/intent_director.mjs');
  return await mod.expandPromptToManifest(params);
}

async function defaultRunPipeline({manifestPath, outVideo, engine, ratio, fps, encoder}) {
  const args = [
    EMOTION_BIN,
    'run',
    manifestPath,
    '--out',
    outVideo,
    '--engine',
    engine,
    '--ratio',
    ratio,
    '--fps',
    String(fps),
    '--auto-heal',
  ];
  if (encoder) {
    args.push('--encoder', String(encoder));
  }
  const res = await runNodeCommand(args, REPO_ROOT);
  const trimmed = res.stdout.trim();
  const lastBrace = trimmed.lastIndexOf('\n{');
  const jsonText = lastBrace !== -1 ? trimmed.slice(lastBrace + 1) : trimmed;
  try {
    return JSON.parse(jsonText);
  } catch {
    return {ok: true, video: outVideo, rawStdout: trimmed};
  }
}

/**
 * Pick the next pending episode (or `--episode`), expand its prompt via packages/director,
 * run the full 16:9 production pipeline + YouTube package into `outbox/YYYY-MM-DD-epXX-<slug>/`,
 * and update `series.json` cleanly.
 */
export async function runDailyEpisode(seriesPath, opts = {}) {
  const {absPath, data} = await readSeriesFile(seriesPath);

  let targetIdx = -1;
  if (opts.episode !== undefined && opts.episode !== null && opts.episode !== '') {
    const needle = String(opts.episode);
    targetIdx = data.episodes.findIndex(
      (ep) => String(ep.number) === needle || String(ep.id) === needle,
    );
    if (targetIdx === -1) {
      throw new Error(`Episode "${needle}" not found in ${absPath}`);
    }
  } else {
    targetIdx = data.episodes.findIndex((ep) => ep.status === 'pending');
    if (targetIdx === -1) {
      return {
        ok: true,
        skipped: true,
        reason: 'No pending episodes',
        seriesPath: absPath,
      };
    }
  }

  const episode = data.episodes[targetIdx];
  const baseDir = path.dirname(absPath);
  const rawOutbox = opts.outboxDir || data.outboxDir || 'outbox';
  const outboxRoot = path.isAbsolute(rawOutbox) ? rawOutbox : path.resolve(baseDir, rawOutbox);
  const folderName = formatOutboxFolderName(episode, opts.date || new Date());
  const episodeOutDir = path.join(outboxRoot, folderName);
  await fsp.mkdir(episodeOutDir, {recursive: true});

  const hardwareProfile = opts.hardwareProfile || detectHardwareProfile();
  const encoderSelection = selectVideoEncoder(hardwareProfile, opts.encoder || 'auto');

  const ratio = opts.ratio || data.ratio || '16:9';
  const fps = Number(opts.fps || data.fps || 30);
  const engine = String(opts.engine || episode.engine || data.engine || 'remotion');

  try {
    const expandFn = opts.expandFn || defaultExpandPrompt;
    const expanded = await expandFn({
      prompt: episode.prompt,
      series: data.seriesName,
      episodeNumber: episode.number,
      format: ratio,
      engine,
      hardwareProfile: {
        ...hardwareProfile,
        recommendedOllamaModel: encoderSelection.recommendedOllamaModel,
        remotionConcurrency: encoderSelection.remotionConcurrency,
      },
      provider: opts.provider,
    });

    const expandedManifest = expanded?.manifest || expanded;
    const manifest = {
      ...expandedManifest,
      title: expandedManifest?.title || episode.title,
      seriesName: data.seriesName,
      episodeNumber: episode.number,
      visualStyle: data.visualStyle,
      ratio,
      fps,
      engine,
      speaker: episode.speaker || expandedManifest?.speaker || data.speaker || 'nova',
      character: expandedManifest?.character || data.character || 'nova',
    };

    const manifestPath = path.join(episodeOutDir, 'manifest.json');
    await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

    const finalVideo = path.join(episodeOutDir, ratio === '9:16' ? 'final-9x16.mp4' : 'final-16x9.mp4');
    const runPipelineFn = opts.runPipelineFn || defaultRunPipeline;
    const runResult = await runPipelineFn({
      manifestPath,
      manifest,
      outDir: episodeOutDir,
      outVideo: finalVideo,
      engine,
      ratio,
      fps,
      encoder: opts.encoder || encoderSelection.codec,
      concurrency: encoderSelection.remotionConcurrency,
    });

    // Read audio/captions/visemes outputs if produced
    const captionsJsonPath = runResult?.audio?.captionsJson || path.join(episodeOutDir, 'audio', 'captions.json');
    const visemesJsonPath = runResult?.audio?.visemes || path.join(episodeOutDir, 'audio', 'visemes.json');
    const mixWavPath = runResult?.audio?.mix || path.join(episodeOutDir, 'audio', 'mix.wav');

    const captions = fs.existsSync(captionsJsonPath)
      ? JSON.parse(await fsp.readFile(captionsJsonPath, 'utf8'))
      : null;
    const visemes = fs.existsSync(visemesJsonPath)
      ? JSON.parse(await fsp.readFile(visemesJsonPath, 'utf8'))
      : null;

    // YouTube Growth Factory Package
    const thumbRes = await generateThumbnail({
      manifest,
      seriesName: data.seriesName,
      episodeNumber: episode.number,
      outPath: path.join(episodeOutDir, 'thumbnail.png'),
    });

    const metaRes = await generateYoutubeMetadata({
      manifest,
      captions,
      series: {
        seriesName: data.seriesName,
        episodeNumber: episode.number,
        youtubePlaylistUrl: data.youtubePlaylistUrl,
      },
      outDir: episodeOutDir,
    });

    let shortRes = null;
    if (!opts.skipShort) {
      const shortOut = path.join(episodeOutDir, 'short-9x16.mp4');
      let shortRenderFn = opts.shortRenderFn;
      if (!shortRenderFn) {
        const emotionCliMod = await import(EMOTION_BIN);
        if (typeof emotionCliMod.dispatchRender === 'function') {
          shortRenderFn = emotionCliMod.dispatchRender;
        }
      }
      shortRes = await extractShort({
        manifest,
        captions,
        visemes,
        audio: fs.existsSync(mixWavPath) ? mixWavPath : '',
        fps,
        maxSeconds: opts.maxShortSeconds,
        engine: opts.shortEngine || engine,
        out: shortOut,
        concurrency: encoderSelection.remotionConcurrency,
        encoder: encoderSelection,
        renderFn: shortRenderFn,
      });
    }

    const artifacts = {
      manifest: manifestPath,
      video16x9: finalVideo,
      short9x16: shortRes?.output || null,
      thumbnail: thumbRes.path,
      metadataJson: metaRes.jsonPath,
      metadataMd: metaRes.mdPath,
      qaReport: runResult?.qa?.reportJson || null,
      contactSheet: runResult?.qa?.contactSheet || null,
    };

    data.episodes[targetIdx] = {
      ...episode,
      status: 'done',
      outDir: episodeOutDir,
      completedAt: new Date().toISOString(),
      error: null,
      artifacts,
    };
    await writeSeriesFile(absPath, data);

    return {
      ok: true,
      skipped: false,
      seriesPath: absPath,
      episode: data.episodes[targetIdx],
      outDir: episodeOutDir,
      artifacts,
      hardware: {
        tier: encoderSelection.profileTier,
        encoder: encoderSelection.codec,
        remotionConcurrency: encoderSelection.remotionConcurrency,
      },
    };
  } catch (err) {
    data.episodes[targetIdx] = {
      ...episode,
      status: 'failed',
      outDir: episodeOutDir,
      error: err?.message || String(err),
    };
    await writeSeriesFile(absPath, data);
    if (opts.noThrow) {
      return {
        ok: false,
        seriesPath: absPath,
        episode: data.episodes[targetIdx],
        error: err?.message || String(err),
      };
    }
    throw err;
  }
}
