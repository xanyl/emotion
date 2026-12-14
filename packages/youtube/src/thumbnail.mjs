/**
 * @module @emotion/youtube/thumbnail
 * Generates 1280x720 high-CTR YouTube thumbnails using @napi-rs/canvas
 * and CharacterRig2D close-up expressive poses.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  CharacterRig2D,
  createCanvas,
} from '../../core/src/index.mjs';

const EMOTION_THEMES = {
  excited: {bgTop: '#080D1C', bgBottom: '#1E1B4B', accent: '#38BDF8', badgeBg: '#FACC15', badgeFg: '#0F172A'},
  surprised: {bgTop: '#0B0F19', bgBottom: '#3B0764', accent: '#FACC15', badgeBg: '#F43F5E', badgeFg: '#FFFFFF'},
  happy: {bgTop: '#07131E', bgBottom: '#064E3B', accent: '#34D399', badgeBg: '#FBBF24', badgeFg: '#0F172A'},
  angry: {bgTop: '#14080E', bgBottom: '#4C0519', accent: '#FB7185', badgeBg: '#FACC15', badgeFg: '#0F172A'},
  dramatic: {bgTop: '#060812', bgBottom: '#1E1B4B', accent: '#F43F5E', badgeBg: '#38BDF8', badgeFg: '#090D16'},
  curious: {bgTop: '#07101F', bgBottom: '#164E63', accent: '#22D3EE', badgeBg: '#FBBF24', badgeFg: '#0F172A'},
  thinking: {bgTop: '#090D1A', bgBottom: '#2E1065', accent: '#C084FC', badgeBg: '#FACC15', badgeFg: '#0F172A'},
  skeptical: {bgTop: '#0F101A', bgBottom: '#431407', accent: '#FB923C', badgeBg: '#F8FAFC', badgeFg: '#0F172A'},
  worried: {bgTop: '#0E0F19', bgBottom: '#451A03', accent: '#F59E0B', badgeBg: '#F43F5E', badgeFg: '#FFFFFF'},
  neutral: {bgTop: '#090E1A', bgBottom: '#1E293B', accent: '#38BDF8', badgeBg: '#FACC15', badgeFg: '#0F172A'},
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'for', 'with',
  'how', 'is', 'are', 'was', 'were', 'that', 'this', 'your', 'our', 'about',
]);

function trimToWordBoundary(text, maxLen = 24) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const words = clean.split(' ');
  const out = [];
  let len = 0;
  for (const w of words) {
    const nextLen = len === 0 ? w.length : len + 1 + w.length;
    if (nextLen > maxLen) break;
    out.push(w);
    len = nextLen;
  }
  const trailingStop = new Set(['THE', 'A', 'AN', 'AND', 'OR', 'THAT', 'THIS', 'IS', 'ARE', 'OF', 'IN', 'ON', 'TO', 'FOR', 'WITH']);
  while (out.length > 2 && trailingStop.has(out[out.length - 1].toUpperCase())) {
    out.pop();
  }
  return out.length > 0 ? out.join(' ') : clean.slice(0, maxLen);
}

/**
 * Derive a punchy 2-4 word uppercase thumbnail hook from a raw title or prompt.
 * @param {string} rawText
 * @returns {string}
 */
export function buildThumbnailHook(rawText = '') {
  const cleaned = String(rawText || '')
    .replace(/[^\p{L}\p{N}\s?!.%$+-]/gu, ' ')
    .trim();
  if (!cleaned) return 'WATCH THIS NOW';

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 4) {
    return words.join(' ').toUpperCase();
  }

  const meaningful = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
  const chosen = meaningful.length >= 2 ? meaningful.slice(0, 4) : words.slice(0, 4);
  return chosen.join(' ').toUpperCase();
}

function mapSpeakerToCharacter(speakerOrChar) {
  const s = String(speakerOrChar || '').toLowerCase();
  if (s === 'atlas' || s === 'sage' || s === 'chalk') return 'chalk';
  if (s === 'spark' || s === 'bit') return 'bit';
  return 'nova';
}

function mapEmotionForRig(emotion) {
  const e = String(emotion || 'excited').toLowerCase();
  const valid = new Set(['neutral', 'happy', 'excited', 'sad', 'angry', 'surprised', 'thinking', 'skeptical', 'worried']);
  if (valid.has(e)) return e;
  if (e === 'curious') return 'thinking';
  if (e === 'dramatic') return 'surprised';
  if (e === 'warm') return 'happy';
  return 'excited';
}

function wrapWordsIntoLines(ctx, words, maxWidth, maxLines = 3) {
  const lines = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = w;
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }
  const consumed = lines.join(' ').split(/\s+/).filter(Boolean).length;
  const remaining = words.slice(consumed).join(' ');
  if (remaining && lines.length < maxLines) {
    lines.push(remaining);
  } else if (current && lines.length < maxLines && lines[lines.length - 1] !== current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

/**
 * Generate a 1280x720 high-CTR YouTube thumbnail PNG.
 * @param {object} [options]
 * @returns {Promise<{ok: boolean, path: string, width: number, height: number, hookText: string, episodeLabel: string, character: string}>}
 */
export async function generateThumbnail(options = {}) {
  const manifest = options.manifest || {};
  const width = Number(options.width || 1280);
  const height = Number(options.height || 720);
  const outPath = path.resolve(String(options.outPath || options.out || 'thumbnail.png'));

  const firstScene = Array.isArray(manifest.scenes) && manifest.scenes.length > 0 ? manifest.scenes[0] : {};
  const calloutScene = Array.isArray(manifest.scenes)
    ? manifest.scenes.find((s) => s.archetype === 'callout_stat' || s.statValue)
    : null;

  const rawHook =
    options.hookText ||
    manifest.youtube?.thumbnailHook ||
    firstScene?.hookText ||
    firstScene?.title ||
    manifest.title ||
    'UNLOCK THE SECRET';
  const hookText = buildThumbnailHook(rawHook);

  const emotionRaw = String(options.emotion || firstScene?.emotion || manifest.emotion || 'excited').toLowerCase();
  const rigEmotion = mapEmotionForRig(emotionRaw);
  const theme = EMOTION_THEMES[emotionRaw] || EMOTION_THEMES.excited;
  const accent = options.accentColor || theme.accent;

  const characterId = mapSpeakerToCharacter(
    options.character || manifest.character || firstScene?.speaker || manifest.speaker || 'nova',
  );

  const episodeNumber = options.episodeNumber ?? manifest.episodeNumber ?? manifest.youtube?.episodeNumber;
  const seriesName = options.seriesName || manifest.seriesName || manifest.youtube?.seriesName || '';
  const episodeLabel = options.episodeLabel || (
    episodeNumber !== undefined && episodeNumber !== null
      ? `EP ${String(episodeNumber).padStart(2, '0')}${seriesName ? ` · ${seriesName.toUpperCase()}` : ''}`
      : seriesName
        ? seriesName.toUpperCase()
        : 'DEEP DIVE'
  );

  const rawBadge =
    options.badgeText ||
    manifest.youtube?.badgeText ||
    (calloutScene?.statValue ? `${calloutScene.statValue} ${calloutScene.statLabel || ''}`.trim() : '') ||
    '100% EXPLAINED';
  const badgeText = trimToWordBoundary(rawBadge.toUpperCase(), 24);

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 1. Dynamic diagonal gradient backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(0.55, theme.bgBottom);
  bgGrad.addColorStop(1, '#040711');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Subtle geometric grid + diagonal speed streaks
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
  ctx.lineWidth = 1.5;
  const gridStep = 64;
  for (let x = 0; x <= width; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Diagonal light streaks
  ctx.strokeStyle = `${accent}26`;
  ctx.lineWidth = 4;
  for (let i = -2; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 260, height);
    ctx.lineTo(i * 260 + 420, 0);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Radial spotlight & energy burst behind character (right side)
  const charFocusX = width * 0.79;
  const charFocusY = height * 0.52;
  const halo = ctx.createRadialGradient(charFocusX, charFocusY, 30, charFocusX, charFocusY, 430);
  halo.addColorStop(0, `${accent}AA`);
  halo.addColorStop(0.45, `${accent}33`);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  // Concentric tech rings behind character
  ctx.save();
  ctx.strokeStyle = `${accent}55`;
  ctx.lineWidth = 3;
  [180, 260, 340].forEach((r, idx) => {
    ctx.setLineDash(idx % 2 === 0 ? [18, 12] : []);
    ctx.beginPath();
    ctx.arc(charFocusX, charFocusY + 10, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();

  // 4. Expressive CharacterRig2D close-up pose
  const rig = new CharacterRig2D(characterId);
  const rigState = rig.evaluate({
    frame: 18,
    fps: 30,
    emotion: rigEmotion,
    viseme: rigEmotion === 'surprised' ? 'D' : 'C',
    mouthOpen: 0.78,
    gesture: rigEmotion === 'thinking' ? 'explain' : 'point',
    x: charFocusX,
    y: height * 1.24,
    scale: 3.35,
    facing: -1,
    lookAt: {x: -36, y: -12},
  });
  rig.renderCanvas(ctx, rigState, {showShadow: false});

  // Left readability dark scrim
  const leftScrim = ctx.createLinearGradient(0, 0, width * 0.70, 0);
  leftScrim.addColorStop(0, 'rgba(4, 7, 17, 0.86)');
  leftScrim.addColorStop(0.72, 'rgba(4, 7, 17, 0.45)');
  leftScrim.addColorStop(1, 'rgba(4, 7, 17, 0)');
  ctx.fillStyle = leftScrim;
  ctx.fillRect(0, 0, width * 0.70, height);

  // 5. Series Episode Pill (top-left)
  const padX = 68;
  ctx.save();
  ctx.font = '800 24px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const pillTextW = ctx.measureText(episodeLabel).width;
  const pillW = Math.min(620, pillTextW + 46);
  const pillH = 50;
  const pillY = 62;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(padX, pillY, pillW, pillH, 25);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(padX + 24, pillY + pillH / 2, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(episodeLabel, padX + 42, pillY + pillH / 2 + 1, pillW - 58);
  ctx.restore();

  // 6. Bold 2-4 word Hook Text with thick dark outline & highlight word
  const hookWords = hookText.split(/\s+/).filter(Boolean);
  const textMaxW = 630;
  const fontSize = hookWords.length <= 2 ? 104 : hookWords.length === 3 ? 92 : 82;
  ctx.save();
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const lines = wrapWordsIntoLines(ctx, hookWords, textMaxW, 3);
  const lineHeight = fontSize * 1.08;
  const blockH = lines.length * lineHeight;
  const startY = Math.max(150, (height - blockH) / 2 - 22);

  lines.forEach((line, idx) => {
    const ly = startY + idx * lineHeight;
    // Drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 10;
    ctx.strokeStyle = '#030712';
    ctx.lineWidth = 18;
    ctx.strokeText(line, padX, ly, textMaxW);
    ctx.restore();

    // Thick dark outline
    ctx.strokeStyle = '#030712';
    ctx.lineWidth = 16;
    ctx.strokeText(line, padX, ly, textMaxW);

    // Highlight last line with vibrant yellow/accent
    ctx.fillStyle = idx === lines.length - 1 ? '#FACC15' : '#FFFFFF';
    ctx.fillText(line, padX, ly, textMaxW);
  });
  ctx.restore();

  // 7. Contrast Badge (bottom-left)
  ctx.save();
  ctx.font = '800 28px "Helvetica Neue", Arial, sans-serif';
  const badgeTw = ctx.measureText(badgeText).width;
  const badgeW = Math.min(540, badgeTw + 56);
  const badgeH = 66;
  const badgeX = padX;
  const badgeY = height - 134;

  ctx.translate(badgeX + badgeW / 2, badgeY + badgeH / 2);
  ctx.rotate(-0.025);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = theme.badgeBg;
  ctx.beginPath();
  ctx.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 16);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = '#030712';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.fillStyle = theme.badgeFg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 0, 1);
  ctx.restore();

  // 8. Subtle frame accent border
  ctx.save();
  ctx.strokeStyle = `${accent}66`;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, width - 6, height - 6);
  ctx.restore();

  await fs.mkdir(path.dirname(outPath), {recursive: true});
  const pngBuffer = canvas.toBuffer('image/png');
  await fs.writeFile(outPath, pngBuffer);

  return {
    ok: true,
    path: outPath,
    width,
    height,
    hookText,
    episodeLabel,
    badgeText,
    character: characterId,
  };
}
