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
  excited: {bgTop: '#080D1C', bgBottom: '#1E1B4B', accent: '#38BDF8', secondary: '#818CF8', badgeBg: '#FACC15', badgeFg: '#0F172A'},
  surprised: {bgTop: '#0B0F19', bgBottom: '#3B0764', accent: '#FACC15', secondary: '#F43F5E', badgeBg: '#BE123C', badgeFg: '#FFFFFF'},
  happy: {bgTop: '#07131E', bgBottom: '#064E3B', accent: '#34D399', secondary: '#38BDF8', badgeBg: '#FBBF24', badgeFg: '#0F172A'},
  angry: {bgTop: '#14080E', bgBottom: '#4C0519', accent: '#FB7185', secondary: '#F59E0B', badgeBg: '#FACC15', badgeFg: '#0F172A'},
  dramatic: {bgTop: '#060812', bgBottom: '#1E1B4B', accent: '#F43F5E', secondary: '#38BDF8', badgeBg: '#38BDF8', badgeFg: '#090D16'},
  curious: {bgTop: '#07101F', bgBottom: '#164E63', accent: '#22D3EE', secondary: '#6366F1', badgeBg: '#FBBF24', badgeFg: '#0F172A'},
  thinking: {bgTop: '#090D1A', bgBottom: '#2E1065', accent: '#C084FC', secondary: '#38BDF8', badgeBg: '#FACC15', badgeFg: '#0F172A'},
  skeptical: {bgTop: '#0F101A', bgBottom: '#431407', accent: '#FB923C', secondary: '#38BDF8', badgeBg: '#F8FAFC', badgeFg: '#0F172A'},
  worried: {bgTop: '#0E0F19', bgBottom: '#451A03', accent: '#F59E0B', secondary: '#FB7185', badgeBg: '#BE123C', badgeFg: '#FFFFFF'},
  neutral: {bgTop: '#090E1A', bgBottom: '#1E293B', accent: '#38BDF8', secondary: '#94A3B8', badgeBg: '#FACC15', badgeFg: '#0F172A'},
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

function resetCanvasShadow(ctx) {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

function wrapWordsIntoLines(ctx, words, maxWidth, maxLines = 3) {
  const cleanWords = (Array.isArray(words) ? words : String(words || '').split(/\s+/))
    .map((w) => String(w || '').trim())
    .filter(Boolean);
  if (cleanWords.length === 0) return [];

  const lines = [];
  let idx = 0;
  while (idx < cleanWords.length && lines.length < maxLines) {
    if (lines.length === maxLines - 1) {
      lines.push(cleanWords.slice(idx).join(' '));
      break;
    }
    let current = cleanWords[idx];
    idx += 1;
    while (idx < cleanWords.length) {
      const candidate = `${current} ${cleanWords[idx]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        idx += 1;
      } else {
        break;
      }
    }
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function resolveFormatPill(options, manifest) {
  if (options.showFormatPill === false || manifest.youtube?.showFormatPill === false) {
    return '';
  }
  const explicit =
    options.formatPill ??
    options.durationPill ??
    options.topRightPill ??
    manifest.youtube?.formatPill ??
    manifest.youtube?.beatPill;
  if (explicit === null || explicit === '') return '';
  if (typeof explicit === 'string' && explicit.trim()) {
    return trimToWordBoundary(explicit.trim().toUpperCase(), 24);
  }

  const scenes = Array.isArray(manifest.scenes) ? manifest.scenes : [];
  let durationSec = Number(options.durationSeconds ?? manifest.durationSeconds ?? 0);
  if (!(durationSec > 0) && scenes.length > 0) {
    durationSec = scenes.reduce((acc, sc) => {
      if (typeof sc.duration === 'number' && sc.duration > 0) return acc + sc.duration;
      if (typeof sc.end === 'number' && typeof sc.start === 'number' && sc.end > sc.start) {
        return acc + (sc.end - sc.start);
      }
      return acc + 4;
    }, 0);
  }

  const beatCount = scenes.length;
  if (durationSec > 0) {
    const rounded = Math.max(1, Math.round(durationSec));
    const timeLabel = rounded < 60
      ? `${rounded}S`
      : `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
    return beatCount >= 2
      ? `${timeLabel} · ${beatCount} BEATS`
      : `${timeLabel} EXPLAINER`;
  }
  if (beatCount >= 2) {
    return `${beatCount} VISUAL BEATS`;
  }
  if (manifest.ratio === '9:16') {
    return '9:16 SHORT';
  }
  return '';
}

/**
 * Generate a 1280x720 high-CTR YouTube thumbnail PNG (v3).
 * @param {object} [options]
 * @returns {Promise<{ok: boolean, path: string, width: number, height: number, hookText: string, episodeLabel: string, badgeText: string, formatPill: string, character: string}>}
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
  const secondary = theme.secondary || accent;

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
  const formatPill = resolveFormatPill(options, manifest);

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 1. Multi-layer studio backdrop gradient + ambient corner fill lights
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(0.5, theme.bgBottom);
  bgGrad.addColorStop(1, '#03060E');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Top-left cool ambient key wash & bottom-right secondary rim wash
  const topLeftWash = ctx.createRadialGradient(width * 0.14, height * 0.15, 20, width * 0.14, height * 0.15, 520);
  topLeftWash.addColorStop(0, `${secondary}28`);
  topLeftWash.addColorStop(0.55, `${secondary}0D`);
  topLeftWash.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = topLeftWash;
  ctx.fillRect(0, 0, width, height);

  const bottomRightWash = ctx.createRadialGradient(width * 0.88, height * 0.88, 20, width * 0.88, height * 0.88, 460);
  bottomRightWash.addColorStop(0, `${accent}26`);
  bottomRightWash.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bottomRightWash;
  ctx.fillRect(0, 0, width, height);

  // 2. Subtle geometric blueprint grid + diagonal light streaks
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.085)';
  ctx.lineWidth = 1.25;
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

  // Diagonal kinetic light beams with layered opacity
  for (let i = -2; i < 6; i++) {
    ctx.strokeStyle = i % 2 === 0 ? `${accent}1F` : `${secondary}14`;
    ctx.lineWidth = i % 2 === 0 ? 5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(i * 250, height);
    ctx.lineTo(i * 250 + 440, 0);
    ctx.stroke();
  }
  ctx.restore();

  // 3. Multi-layer volumetric spotlight, subtle radial burst & concentric tech rings (right side)
  const charFocusX = width * 0.795;
  const charFocusY = height * 0.60;

  // Subtle volumetric radial burst rays behind character
  ctx.save();
  ctx.translate(charFocusX, charFocusY);
  const rayCount = 12;
  for (let i = 0; i < rayCount; i++) {
    const a0 = (i * Math.PI * 2) / rayCount;
    const a1 = a0 + Math.PI / (rayCount * 2.2);
    ctx.fillStyle = i % 2 === 0 ? `${accent}10` : `${secondary}0A`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 520, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const outerHalo = ctx.createRadialGradient(charFocusX, charFocusY, 40, charFocusX, charFocusY, 470);
  outerHalo.addColorStop(0, `${accent}77`);
  outerHalo.addColorStop(0.38, `${accent}2E`);
  outerHalo.addColorStop(0.7, `${secondary}14`);
  outerHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = outerHalo;
  ctx.fillRect(0, 0, width, height);

  const innerCore = ctx.createRadialGradient(charFocusX, charFocusY - 25, 10, charFocusX, charFocusY - 25, 220);
  innerCore.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  innerCore.addColorStop(0.45, `${accent}3D`);
  innerCore.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = innerCore;
  ctx.fillRect(0, 0, width, height);

  // Concentric tech rings behind character
  ctx.save();
  [
    {r: 175, dash: [18, 12], alpha: '66', lw: 3},
    {r: 252, dash: [], alpha: '44', lw: 2.5},
    {r: 332, dash: [10, 14], alpha: '30', lw: 2},
  ].forEach(({r, dash, alpha, lw}) => {
    ctx.strokeStyle = `${accent}${alpha}`;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(charFocusX, charFocusY + 10, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();

  // 4. Expressive CharacterRig2D close-up pose with crisp 3D backlit rim/glow
  const rig = new CharacterRig2D(characterId);
  const rigState = rig.evaluate({
    frame: 18,
    fps: 30,
    emotion: rigEmotion,
    viseme: rigEmotion === 'surprised' ? 'D' : 'C',
    mouthOpen: 0.78,
    gesture: rigEmotion === 'thinking' ? 'explain' : 'point',
    x: charFocusX,
    y: height * 1.30,
    scale: 3.05,
    facing: -1,
    lookAt: {x: -36, y: -12},
  });

  // Offscreen silhouette rim pass for subtle 3D separation from backdrop
  const rimCanvas = createCanvas(width, height);
  const rimCtx = rimCanvas.getContext('2d');
  rig.renderCanvas(rimCtx, rigState, {showShadow: false});
  rimCtx.globalCompositeOperation = 'source-in';
  const rimGrad = rimCtx.createLinearGradient(charFocusX - 240, 120, charFocusX + 240, height);
  rimGrad.addColorStop(0, '#FFFFFF');
  rimGrad.addColorStop(0.5, accent);
  rimGrad.addColorStop(1, secondary);
  rimCtx.fillStyle = rimGrad;
  rimCtx.fillRect(0, 0, width, height);

  // Outer volumetric rim aura
  ctx.save();
  ctx.globalAlpha = 0.62;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 32;
  ctx.shadowOffsetX = -4;
  ctx.shadowOffsetY = -2;
  ctx.drawImage(rimCanvas, -5, -3);
  ctx.restore();

  // Crisp inner 3D rim edge highlight
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.shadowColor = '#FFFFFF';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetX = -3;
  ctx.shadowOffsetY = -2;
  ctx.drawImage(rimCanvas, -4, -2);
  ctx.restore();

  resetCanvasShadow(ctx);
  rig.renderCanvas(ctx, rigState, {showShadow: false});

  // Left readability dark scrim (ensures >= 12:1 WCAG contrast on headline)
  const leftScrim = ctx.createLinearGradient(0, 0, width * 0.68, 0);
  leftScrim.addColorStop(0, 'rgba(3, 6, 15, 0.90)');
  leftScrim.addColorStop(0.68, 'rgba(3, 6, 15, 0.52)');
  leftScrim.addColorStop(1, 'rgba(3, 6, 15, 0)');
  ctx.fillStyle = leftScrim;
  ctx.fillRect(0, 0, width * 0.68, height);

  // 5. Series Episode Pill (top-left)
  const padX = 68;
  const pillY = 46;
  const pillH = 48;
  ctx.save();
  ctx.font = '800 23px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
  const pillTextW = ctx.measureText(episodeLabel).width;
  const pillW = Math.min(540, pillTextW + 56);

  ctx.fillStyle = 'rgba(10, 15, 30, 0.94)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(padX, pillY, pillW, pillH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(padX + 24, pillY + pillH / 2, 6.5, 0, Math.PI * 2);
  ctx.fill();

  resetCanvasShadow(ctx);
  ctx.fillStyle = '#F8FAFC';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(episodeLabel, padX + 42, pillY + pillH / 2 + 1, pillW - 58);
  ctx.restore();

  // 5b. Optional Format/Duration/Beat Pill (top-right, clear of headline & CharacterRig2D)
  if (formatPill) {
    ctx.save();
    ctx.font = '800 20px system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    const fmtTextW = ctx.measureText(formatPill).width;
    const fmtW = Math.min(340, Math.max(150, fmtTextW + 44));
    const fmtH = 44;
    const fmtX = width - 54 - fmtW;
    const fmtY = pillY + 2;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = 'rgba(10, 15, 30, 0.92)';
    ctx.beginPath();
    ctx.roundRect(fmtX, fmtY, fmtW, fmtH, 22);
    ctx.fill();

    resetCanvasShadow(ctx);
    ctx.strokeStyle = `${accent}AA`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(formatPill, fmtX + fmtW / 2, fmtY + fmtH / 2 + 1, fmtW - 28);
    ctx.restore();
  }

  // 6. Bold 2-4 word Hook Text with thick dark outline & highlight word
  const hookWords = hookText.split(/\s+/).filter(Boolean);
  const textMaxW = 610;
  const fontSize = hookWords.length <= 2 ? 102 : hookWords.length === 3 ? 90 : 80;
  ctx.save();
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const lines = wrapWordsIntoLines(ctx, hookWords, textMaxW, 3);
  const lineHeight = fontSize * 1.08;
  const blockH = lines.length * lineHeight;
  const startY = Math.max(138, (height - blockH) / 2 - 20);

  lines.forEach((line, idx) => {
    const ly = startY + idx * lineHeight;
    // Soft drop shadow behind outline only
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 10;
    ctx.strokeStyle = '#030712';
    ctx.lineWidth = 18;
    ctx.strokeText(line, padX, ly, textMaxW);
    ctx.restore();

    // Thick dark outline + crisp shadow-free fill for maximum WCAG contrast
    resetCanvasShadow(ctx);
    ctx.strokeStyle = '#030712';
    ctx.lineWidth = 16;
    ctx.strokeText(line, padX, ly, textMaxW);

    ctx.fillStyle = idx === lines.length - 1 ? '#FACC15' : '#FFFFFF';
    ctx.fillText(line, padX, ly, textMaxW);
  });
  ctx.restore();

  // 7. Contrast Badge (bottom-left) with guaranteed word-boundary wrapping & crisp WCAG contrast
  ctx.save();
  const badgeFontSize = 27;
  ctx.font = `800 ${badgeFontSize}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  const badgeMaxTextW = 470;
  const badgeLines = wrapWordsIntoLines(ctx, badgeText.split(/\s+/), badgeMaxTextW, 2);
  const widestLine = badgeLines.reduce((max, l) => Math.max(max, ctx.measureText(l).width), 0);
  const badgeW = Math.min(540, Math.max(220, widestLine + 56));
  const badgeLineH = 32;
  const badgeH = badgeLines.length > 1 ? 86 : 64;
  const badgeX = padX;
  const badgeY = height - (badgeLines.length > 1 ? 142 : 128);

  ctx.translate(badgeX + badgeW / 2, badgeY + badgeH / 2);
  ctx.rotate(-0.02);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = theme.badgeBg;
  ctx.beginPath();
  ctx.roundRect(-badgeW / 2, -badgeH / 2, badgeW, badgeH, 16);
  ctx.fill();

  resetCanvasShadow(ctx);
  ctx.strokeStyle = '#030712';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = theme.badgeFg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (badgeLines.length === 1) {
    ctx.fillText(badgeLines[0], 0, 1);
  } else {
    const startLineY = -((badgeLines.length - 1) * badgeLineH) / 2 + 1;
    badgeLines.forEach((line, idx) => {
      ctx.fillText(line, 0, startLineY + idx * badgeLineH);
    });
  }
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
    formatPill,
    character: characterId,
    version: 3,
  };
}
