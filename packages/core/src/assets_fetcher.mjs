/**
 * @module @emotion-studio/core/assets_fetcher
 * 100% free, API-keyless media & SVG icon fetcher using Wikimedia Commons and Iconify,
 * with deterministic local caching and procedural offline SVG fallback.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const USER_AGENT = 'eMotionVideoStudio/2.0 (https://github.com/emotion-studio; open-source)';

function slugify(value) {
  return String(value || 'asset')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'asset';
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hashSeed(input) {
  const hex = crypto.createHash('sha256').update(String(input)).digest('hex');
  return Number.parseInt(hex.slice(0, 8), 16);
}

function extFromMime(mimeType = '') {
  const m = mimeType.toLowerCase();
  if (m.includes('svg')) return '.svg';
  if (m.includes('png')) return '.png';
  if (m.includes('webp')) return '.webp';
  if (m.includes('gif')) return '.gif';
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  return '.bin';
}

function toDataUrl(buffer, mimeType) {
  return `data:${mimeType};base64,${Buffer.from(buffer).toString('base64')}`;
}

/**
 * Generate a clean, high-craft procedural SVG fallback when offline or when a remote search fails.
 * @param {string} query
 * @param {'image'|'icon'} kind
 * @returns {string}
 */
export function buildOfflineSvgFallback(query, kind = 'image') {
  const seed = hashSeed(`${kind}:${query}`);
  const palettes = [
    ['#0b1220', '#1d4ed8', '#38bdf8', '#f8fafc'],
    ['#140f2d', '#7c3aed', '#f472b6', '#fdf4ff'],
    ['#071c19', '#059669', '#34d399', '#ecfdf5'],
    ['#1a120b', '#d97706', '#fbbf24', '#fffbeb'],
  ];
  const [bg, primary, accent, ink] = palettes[seed % palettes.length];
  const label = escapeXml(String(query || 'Visual Beat').slice(0, 34));

  if (kind === 'icon') {
    const cx = 64;
    const cy = 64;
    const rings = 2 + (seed % 2);
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">`,
      `  <defs>`,
      `    <linearGradient id="ig" x1="0%" y1="0%" x2="100%" y2="100%">`,
      `      <stop offset="0%" stop-color="${primary}" />`,
      `      <stop offset="100%" stop-color="${accent}" />`,
      `    </linearGradient>`,
      `  </defs>`,
      `  <rect x="8" y="8" width="112" height="112" rx="28" fill="${bg}" stroke="url(#ig)" stroke-width="4" />`,
      `  <circle cx="${cx}" cy="${cy}" r="30" fill="none" stroke="${accent}" stroke-width="3" stroke-dasharray="10 6" opacity="0.85" />`,
      rings > 2
        ? `  <circle cx="${cx}" cy="${cy}" r="18" fill="url(#ig)" opacity="0.28" />`
        : '',
      `  <polygon points="56,48 84,64 56,80" fill="url(#ig)" />`,
      `</svg>`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  // 16:9 high-contrast procedural B-roll vector backdrop
  const orbitR = 170 + (seed % 70);
  const waveY = 380 + (seed % 90);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">`,
    `  <defs>`,
    `    <radialGradient id="rg" cx="50%" cy="45%" r="65%">`,
    `      <stop offset="0%" stop-color="${primary}" stop-opacity="0.45" />`,
    `      <stop offset="100%" stop-color="${bg}" stop-opacity="1" />`,
    `    </radialGradient>`,
    `    <pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse">`,
    `      <path d="M 64 0 L 0 0 0 64" fill="none" stroke="${accent}" stroke-opacity="0.12" stroke-width="1" />`,
    `    </pattern>`,
    `  </defs>`,
    `  <rect width="1280" height="720" fill="${bg}" />`,
    `  <rect width="1280" height="720" fill="url(#grid)" />`,
    `  <rect width="1280" height="720" fill="url(#rg)" />`,
    `  <circle cx="640" cy="340" r="${orbitR}" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2.5" stroke-dasharray="14 10" />`,
    `  <circle cx="640" cy="340" r="${Math.round(orbitR * 0.62)}" fill="none" stroke="${primary}" stroke-opacity="0.55" stroke-width="3" />`,
    `  <path d="M 80 ${waveY} Q 360 ${waveY - 120} 640 ${waveY} T 1200 ${waveY}" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="0.7" />`,
    `  <circle cx="640" cy="340" r="24" fill="${accent}" opacity="0.9" />`,
    `  <rect x="440" y="560" width="400" height="44" rx="22" fill="#000000" fill-opacity="0.45" stroke="${accent}" stroke-opacity="0.4" />`,
    `  <text x="640" y="588" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" fill="${ink}" letter-spacing="1.5">${label.toUpperCase()}</text>`,
    `</svg>`,
  ].join('\n');
}

async function fetchWithTimeout(fetchImpl, url, opts = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...opts,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...(opts.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFromIconify(query, fetchImpl, timeoutMs) {
  const searchUrl = `https://api.iconify.design/search?query=${encodeURIComponent(query)}&limit=5`;
  const res = await fetchWithTimeout(fetchImpl, searchUrl, {}, timeoutMs);
  if (!res.ok) {
    throw new Error(`Iconify search failed (${res.status})`);
  }
  const data = await res.json();
  const icons = Array.isArray(data?.icons) ? data.icons : [];
  if (icons.length === 0) {
    throw new Error(`No Iconify icons found for "${query}"`);
  }
  const chosen = String(icons[0]);
  const [prefix, name] = chosen.includes(':') ? chosen.split(':') : ['mdi', chosen];
  const svgUrl = `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
  const svgRes = await fetchWithTimeout(fetchImpl, svgUrl, {}, timeoutMs);
  if (!svgRes.ok) {
    throw new Error(`Iconify SVG fetch failed (${svgRes.status})`);
  }
  const svgText = await svgRes.text();
  if (!svgText.includes('<svg')) {
    throw new Error('Invalid SVG returned by Iconify');
  }
  return {
    buffer: Buffer.from(svgText, 'utf8'),
    mimeType: 'image/svg+xml',
    source: 'iconify',
    url: svgUrl,
    license: 'Open Source Icon Set (via Iconify)',
    attribution: `Iconify (${chosen})`,
  };
}

async function fetchFromWikimedia(query, fetchImpl, timeoutMs) {
  const apiUrl =
    'https://commons.wikimedia.org/w/api.php' +
    `?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}` +
    '&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1280&format=json&origin=*';
  const res = await fetchWithTimeout(fetchImpl, apiUrl, {}, timeoutMs);
  if (!res.ok) {
    throw new Error(`Wikimedia Commons search failed (${res.status})`);
  }
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {});
  const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']);

  let best = null;
  for (const page of pages) {
    const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
    if (!info) continue;
    if (!allowedMimes.has(String(info.mime || '').toLowerCase())) continue;
    const dlUrl = info.thumburl || info.url;
    if (!dlUrl) continue;
    best = {
      title: page.title || query,
      dlUrl,
      mimeType: info.mime === 'image/svg+xml' ? 'image/svg+xml' : info.mime || 'image/jpeg',
      license: info.extmetadata?.LicenseShortName?.value || 'Wikimedia Commons Free License',
      artist: String(info.extmetadata?.Artist?.value || 'Wikimedia Commons Contributor').replace(/<[^>]+>/g, '').trim(),
    };
    break;
  }

  if (!best) {
    throw new Error(`No suitable Wikimedia Commons image found for "${query}"`);
  }

  const imgRes = await fetchWithTimeout(fetchImpl, best.dlUrl, {}, timeoutMs);
  if (!imgRes.ok) {
    throw new Error(`Wikimedia image download failed (${imgRes.status})`);
  }
  const arrayBuf = await imgRes.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  if (buffer.length === 0) {
    throw new Error('Downloaded Wikimedia image was empty');
  }
  const respMime = imgRes.headers?.get?.('content-type')?.split(';')[0]?.trim();
  const mimeType = respMime && respMime.startsWith('image/') ? respMime : best.mimeType;

  return {
    buffer,
    mimeType,
    source: 'wikimedia-commons',
    url: best.dlUrl,
    license: best.license,
    attribution: `${best.title} — ${best.artist}`.slice(0, 180),
  };
}

/**
 * Fetch a 100% free, API-keyless media asset (Wikimedia Commons image or Iconify SVG icon)
 * with deterministic local caching and a procedural offline SVG fallback.
 *
 * @param {Object} params
 * @param {string} params.query - Search keywords
 * @param {'image'|'broll'|'photo'|'icon'|'svg'} [params.kind='image']
 * @param {string} [params.outDir] - Cache/output directory
 * @param {boolean} [params.offline=false] - Skip network and use cache or procedural SVG fallback
 * @param {boolean} [params.forceRefresh=false] - Bypass cache
 * @param {number} [params.timeoutMs=8000]
 * @param {Function} [params.fetchImpl=globalThis.fetch]
 * @returns {Promise<Object>}
 */
export async function fetchFreeMediaAsset(params = {}) {
  const query = String(params.query || '').trim();
  if (!query) {
    throw new Error('fetchFreeMediaAsset requires a non-empty "query".');
  }
  const rawKind = String(params.kind || 'image').toLowerCase();
  const normalizedKind = rawKind === 'icon' || rawKind === 'svg' ? 'icon' : 'image';
  const outDir = path.resolve(
    params.outDir || path.join(os.homedir(), '.cache', 'emotion', 'assets'),
  );
  await fsp.mkdir(outDir, { recursive: true });

  const hash = crypto
    .createHash('sha256')
    .update(`${normalizedKind}:${query.toLowerCase()}`)
    .digest('hex')
    .slice(0, 10);
  const baseName = `${normalizedKind}-${slugify(query)}-${hash}`;
  const metaPath = path.join(outDir, `${baseName}.meta.json`);

  // 1. Check local cache first
  if (!params.forceRefresh && fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(await fsp.readFile(metaPath, 'utf8'));
      if (meta.fileName) {
        const cachedPath = path.join(outDir, meta.fileName);
        if (fs.existsSync(cachedPath)) {
          const buf = await fsp.readFile(cachedPath);
          return {
            ok: true,
            cached: true,
            fallback: Boolean(meta.fallback),
            source: meta.source || 'cache',
            kind: normalizedKind,
            query,
            path: cachedPath,
            metaPath,
            mimeType: meta.mimeType || 'image/svg+xml',
            dataUrl: toDataUrl(buf, meta.mimeType || 'image/svg+xml'),
            url: meta.url || null,
            license: meta.license || 'Free / Open Source',
            attribution: meta.attribution || 'Local Cache',
          };
        }
      }
    } catch {
      // Corrupt cache metadata: fall through and regenerate
    }
  }

  const fetchImpl = params.fetchImpl || globalThis.fetch;
  const timeoutMs = Number(params.timeoutMs || 8000);
  const offline = Boolean(params.offline || process.env.EMOTION_OFFLINE === '1' || typeof fetchImpl !== 'function');

  let fetched = null;
  let fallback = false;
  let errorReason = null;

  if (!offline) {
    try {
      fetched =
        normalizedKind === 'icon'
          ? await fetchFromIconify(query, fetchImpl, timeoutMs)
          : await fetchFromWikimedia(query, fetchImpl, timeoutMs);
    } catch (err) {
      errorReason = err?.message || String(err);
    }
  } else {
    errorReason = 'offline-mode';
  }

  // 2. Procedural offline SVG fallback if network is disabled or search failed
  if (!fetched) {
    const svg = buildOfflineSvgFallback(query, normalizedKind);
    fallback = true;
    fetched = {
      buffer: Buffer.from(svg, 'utf8'),
      mimeType: 'image/svg+xml',
      source: 'offline-svg-fallback',
      url: null,
      license: 'CC0 / Procedural Offline Fallback',
      attribution: `eMotion Procedural SVG (${errorReason || 'offline'})`,
    };
  }

  const ext = extFromMime(fetched.mimeType);
  const fileName = `${baseName}${ext}`;
  const assetPath = path.join(outDir, fileName);

  await fsp.writeFile(assetPath, fetched.buffer);
  const metaRecord = {
    query,
    kind: normalizedKind,
    fileName,
    mimeType: fetched.mimeType,
    source: fetched.source,
    fallback,
    url: fetched.url,
    license: fetched.license,
    attribution: fetched.attribution,
    cachedAt: new Date().toISOString(),
  };
  await fsp.writeFile(metaPath, JSON.stringify(metaRecord, null, 2) + '\n', 'utf8');

  return {
    ok: true,
    cached: false,
    fallback,
    source: fetched.source,
    kind: normalizedKind,
    query,
    path: assetPath,
    metaPath,
    mimeType: fetched.mimeType,
    dataUrl: toDataUrl(fetched.buffer, fetched.mimeType),
    url: fetched.url,
    license: fetched.license,
    attribution: fetched.attribution,
  };
}
