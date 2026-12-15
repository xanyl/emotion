/**
 * @module @emotion/automation/outbox_inspector
 * Safe path containment, series.json inspection, and outbox/* episode artifact discovery
 * for the eMotion Local Studio Dashboard.
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * Check whether `targetPath` is equal to or strictly inside `rootDir` (path-resolved).
 * @param {string} rootDir
 * @param {string} targetPath
 * @returns {boolean}
 */
export function isSubpathSafe(rootDir, targetPath) {
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(targetPath);
  if (absTarget === absRoot) return true;
  const prefix = absRoot.endsWith(path.sep) ? absRoot : `${absRoot}${path.sep}`;
  return absTarget.startsWith(prefix);
}

/**
 * Detect raw or encoded path traversal sequences (`..`, backslashes, null bytes).
 * Returns `true` if traversal or malformed encoding is detected.
 * @param {string} rawSegment
 * @returns {{badEncoding: boolean, traversal: boolean, decoded: string}}
 */
export function inspectPathSecurity(rawSegment) {
  const raw = String(rawSegment ?? '');
  if (raw.includes('\0') || raw.includes('\\')) {
    return {badEncoding: false, traversal: true, decoded: raw};
  }
  if (/(?:^|\/)\.\.(?:\/|$)/.test(raw)) {
    return {badEncoding: false, traversal: true, decoded: raw};
  }

  let once = raw;
  try {
    once = decodeURIComponent(raw);
  } catch {
    return {badEncoding: true, traversal: false, decoded: raw};
  }
  if (once.includes('\0') || once.includes('\\') || /(?:^|\/)\.\.(?:\/|$)/.test(once)) {
    return {badEncoding: false, traversal: true, decoded: once};
  }

  let twice = once;
  try {
    twice = decodeURIComponent(once);
  } catch {
    // Valid single-encoded strings containing literal `%` (e.g. `100%`) should not fail second pass
    twice = once;
  }
  if (twice.includes('\0') || twice.includes('\\') || /(?:^|\/)\.\.(?:\/|$)/.test(twice)) {
    return {badEncoding: false, traversal: true, decoded: twice};
  }

  return {badEncoding: false, traversal: false, decoded: once};
}

/**
 * Safely resolve a relative URL path inside `rootDir`.
 * Rejects traversal, null bytes, backslashes, and symlinks escaping `rootDir`.
 *
 * @param {string} rootDir
 * @param {string} unsafeRelPath
 * @returns {{ok: true, path: string, realPath: string | null} | {ok: false, status: number, error: string}}
 */
export function resolveContainedPath(rootDir, unsafeRelPath) {
  const sec = inspectPathSecurity(unsafeRelPath);
  if (sec.badEncoding) {
    return {ok: false, status: 400, error: 'Bad URL encoding'};
  }
  if (sec.traversal) {
    return {ok: false, status: 403, error: 'Forbidden: path traversal detected'};
  }

  const absRoot = path.resolve(rootDir);
  const rel = sec.decoded.replace(/^\/+/, '');
  const resolved = path.resolve(absRoot, rel);
  if (!isSubpathSafe(absRoot, resolved)) {
    return {ok: false, status: 403, error: 'Forbidden: path escapes root directory'};
  }

  if (fs.existsSync(resolved)) {
    try {
      const realRoot = fs.realpathSync(absRoot);
      const realTarget = fs.realpathSync(resolved);
      if (!isSubpathSafe(realRoot, realTarget)) {
        return {ok: false, status: 403, error: 'Forbidden: symlink escapes root directory'};
      }
      return {ok: true, path: resolved, realPath: realTarget};
    } catch {
      return {ok: false, status: 403, error: 'Forbidden: unable to verify path'};
    }
  }

  return {ok: true, path: resolved, realPath: null};
}

function safeReadJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function fileInfo(absOutboxRoot, absFile, folderName, relPath) {
  if (!fs.existsSync(absFile)) {
    return {exists: false, size: 0, url: null};
  }
  try {
    const realRoot = fs.realpathSync(absOutboxRoot);
    const realFile = fs.realpathSync(absFile);
    if (!isSubpathSafe(realRoot, realFile)) {
      return {exists: false, size: 0, url: null};
    }
    const st = fs.statSync(realFile);
    if (!st.isFile()) {
      return {exists: false, size: 0, url: null};
    }
    const encodedParts = [folderName, ...relPath.split('/')].map((seg) => encodeURIComponent(seg));
    return {
      exists: true,
      size: st.size,
      mtimeMs: st.mtimeMs,
      url: `/outbox/${encodedParts.join('/')}`,
    };
  } catch {
    return {exists: false, size: 0, url: null};
  }
}

/**
 * Resolve effective `seriesPath` and `outboxDir` from server options.
 * @param {Object} [options]
 * @param {string|null} [options.projectDir]
 * @param {string|null} [options.seriesPath]
 * @param {string|null} [options.outboxDir]
 */
export function resolveStudioPaths(options = {}) {
  const baseDir = options.projectDir ? path.resolve(String(options.projectDir)) : process.cwd();
  const seriesPath = options.seriesPath
    ? path.resolve(String(options.seriesPath))
    : path.join(baseDir, 'series.json');

  let outboxDir;
  if (options.outboxDir) {
    outboxDir = path.resolve(String(options.outboxDir));
  } else {
    const seriesData = safeReadJson(seriesPath);
    if (seriesData?.outboxDir) {
      outboxDir = path.isAbsolute(seriesData.outboxDir)
        ? path.resolve(seriesData.outboxDir)
        : path.resolve(path.dirname(seriesPath), seriesData.outboxDir);
    } else {
      outboxDir = path.join(path.dirname(seriesPath), 'outbox');
    }
  }

  return {baseDir, seriesPath, outboxDir};
}

/**
 * Scan `outboxDir` for generated episode directories and their media/QA/YouTube artifacts.
 * @param {string} outboxDir
 */
export function inspectOutboxDirectory(outboxDir) {
  const absOutbox = path.resolve(String(outboxDir));
  if (!fs.existsSync(absOutbox)) {
    return {exists: false, outboxDir: absOutbox, count: 0, episodes: []};
  }

  let realOutbox;
  try {
    realOutbox = fs.realpathSync(absOutbox);
  } catch {
    return {exists: false, outboxDir: absOutbox, count: 0, episodes: []};
  }

  const entries = fs.readdirSync(absOutbox, {withFileTypes: true});
  const episodes = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const epDir = path.join(absOutbox, entry.name);
    let realEpDir;
    try {
      realEpDir = fs.realpathSync(epDir);
      if (!isSubpathSafe(realOutbox, realEpDir)) continue;
      if (!fs.statSync(realEpDir).isDirectory()) continue;
    } catch {
      continue;
    }

    const folder = entry.name;
    const manifestFile = fileInfo(absOutbox, path.join(epDir, 'manifest.json'), folder, 'manifest.json');
    const manifest = manifestFile.exists ? safeReadJson(path.join(epDir, 'manifest.json')) : null;

    const video16x9 = fileInfo(absOutbox, path.join(epDir, 'final-16x9.mp4'), folder, 'final-16x9.mp4');
    const videoFinal = fileInfo(absOutbox, path.join(epDir, 'final.mp4'), folder, 'final.mp4');
    const video9x16 = fileInfo(absOutbox, path.join(epDir, 'final-9x16.mp4'), folder, 'final-9x16.mp4');
    const short9x16 = fileInfo(absOutbox, path.join(epDir, 'short-9x16.mp4'), folder, 'short-9x16.mp4');
    const thumbnail = fileInfo(absOutbox, path.join(epDir, 'thumbnail.png'), folder, 'thumbnail.png');
    const contactSheet = fileInfo(
      absOutbox,
      path.join(epDir, 'qa', 'contact-sheet.png'),
      folder,
      'qa/contact-sheet.png',
    );
    const qaReportFile = fileInfo(
      absOutbox,
      path.join(epDir, 'qa', 'qa-report.json'),
      folder,
      'qa/qa-report.json',
    );
    const qaReport = qaReportFile.exists ? safeReadJson(path.join(epDir, 'qa', 'qa-report.json')) : null;
    const metadataJsonFile = fileInfo(
      absOutbox,
      path.join(epDir, 'youtube-metadata.json'),
      folder,
      'youtube-metadata.json',
    );
    const metadataJson = metadataJsonFile.exists
      ? safeReadJson(path.join(epDir, 'youtube-metadata.json'))
      : null;
    const metadataMd = fileInfo(
      absOutbox,
      path.join(epDir, 'youtube-metadata.md'),
      folder,
      'youtube-metadata.md',
    );
    const captionsJson = fileInfo(
      absOutbox,
      path.join(epDir, 'audio', 'captions.json'),
      folder,
      'audio/captions.json',
    );

    const primaryVideo = video16x9.exists ? video16x9 : videoFinal.exists ? videoFinal : video9x16;

    episodes.push({
      folder,
      path: epDir,
      title: manifest?.title || metadataJson?.title || folder,
      subtitle: manifest?.subtitle || '',
      seriesName: manifest?.seriesName || null,
      episodeNumber: manifest?.episodeNumber ?? null,
      ratio: manifest?.ratio || '16:9',
      fps: manifest?.fps || 30,
      engine: manifest?.engine || 'remotion',
      sceneCount: Array.isArray(manifest?.scenes) ? manifest.scenes.length : 0,
      manifest,
      youtubeMetadata: metadataJson,
      qa: qaReport
        ? {
            passed: Boolean(qaReport.passed),
            failures: qaReport.failures || [],
            reportUrl: qaReportFile.url,
          }
        : null,
      artifacts: {
        manifest: manifestFile,
        video16x9: primaryVideo,
        video9x16,
        short9x16,
        thumbnail,
        contactSheet,
        qaReport: qaReportFile,
        metadataJson: metadataJsonFile,
        metadataMd,
        captionsJson,
      },
    });
  }

  episodes.sort((a, b) => b.folder.localeCompare(a.folder));
  return {
    exists: true,
    outboxDir: absOutbox,
    count: episodes.length,
    episodes,
  };
}

/**
 * Build a unified snapshot of `series.json` and `outbox/*` episodes.
 * @param {Object} [options]
 */
export function getStudioOverview(options = {}) {
  const {baseDir, seriesPath, outboxDir} = resolveStudioPaths(options);
  const rawSeries = safeReadJson(seriesPath);
  const outbox = inspectOutboxDirectory(outboxDir);
  const byFolder = new Map(outbox.episodes.map((ep) => [ep.folder, ep]));

  let series;
  if (rawSeries && typeof rawSeries === 'object') {
    const rawEpisodes = Array.isArray(rawSeries.episodes) ? rawSeries.episodes : [];
    const episodes = rawEpisodes.map((ep) => {
      const folderName = ep.outDir ? path.basename(String(ep.outDir)) : null;
      const matched = folderName ? byFolder.get(folderName) || null : null;
      return {
        ...ep,
        outboxFolder: matched ? matched.folder : folderName,
        outboxArtifacts: matched ? matched.artifacts : null,
      };
    });
    series = {
      exists: true,
      seriesPath,
      seriesName: rawSeries.seriesName || 'eMotion Series',
      description: rawSeries.description || '',
      cast: Array.isArray(rawSeries.cast) ? rawSeries.cast : ['nova'],
      speaker: rawSeries.speaker || 'nova',
      character: rawSeries.character || 'nova',
      visualStyle: rawSeries.visualStyle || 'cinema-dark',
      engine: rawSeries.engine || 'remotion',
      ratio: rawSeries.ratio || '16:9',
      fps: Number(rawSeries.fps || 30),
      youtubePlaylistUrl: rawSeries.youtubePlaylistUrl || '',
      summary: {
        total: episodes.length,
        pending: episodes.filter((e) => e.status === 'pending').length,
        done: episodes.filter((e) => e.status === 'done').length,
        failed: episodes.filter((e) => e.status === 'failed').length,
      },
      episodes,
    };
  } else {
    series = {
      exists: false,
      seriesPath,
      seriesName: null,
      cast: ['nova', 'atlas'],
      visualStyle: 'cinema-dark',
      engine: 'remotion',
      ratio: '16:9',
      fps: 30,
      summary: {total: 0, pending: 0, done: 0, failed: 0},
      episodes: [],
    };
  }

  return {
    ok: true,
    baseDir,
    series,
    outbox,
  };
}
