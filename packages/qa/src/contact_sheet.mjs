import path from 'node:path';
import sharp from 'sharp';

/**
 * Escape text safely for SVG XML embedding.
 * @param {string} value
 * @returns {string}
 */
export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Format seconds as MM:SS.mm.
 * @param {number} seconds
 * @returns {string}
 */
export function formatTimestamp(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(safe / 60);
  const secs = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(2).padStart(5, '0')}`;
}

/**
 * Select evenly spaced frames for the contact sheet while ensuring flagged frames appear.
 * @param {Array<any>} frameResults
 * @param {number} maxTiles
 * @returns {Array<any>}
 */
export function selectContactSheetFrames(frameResults, maxTiles = 16) {
  if (frameResults.length <= maxTiles) return frameResults;

  const selectedIndices = new Set();
  for (let i = 0; i < maxTiles; i += 1) {
    const idx = Math.round((i * (frameResults.length - 1)) / (maxTiles - 1));
    selectedIndices.add(idx);
  }

  // Ensure key flagged frames are visible if space allows by swapping nearest unflagged neighbors
  const flagged = frameResults.filter((f) => f.flags.some((fl) => fl !== 'STATIC'));
  for (const f of flagged) {
    if (selectedIndices.size < maxTiles) {
      selectedIndices.add(f.index);
      continue;
    }
    if (!selectedIndices.has(f.index)) {
      const candidate = [...selectedIndices].find((idx) => {
        const item = frameResults[idx];
        return item && idx !== 0 && idx !== frameResults.length - 1 && item.flags.length === 0;
      });
      if (candidate !== undefined) {
        selectedIndices.delete(candidate);
        selectedIndices.add(f.index);
      }
    }
  }

  return [...selectedIndices]
    .sort((a, b) => a - b)
    .map((idx) => frameResults[idx])
    .filter(Boolean);
}

/**
 * Determine tile status badge style and text.
 * @param {any} frame
 */
function getTileBadge(frame) {
  if (frame.flags.includes('BLANK')) return { label: 'BLANK', bg: '#dc2626', fg: '#ffffff', border: '#ef4444' };
  if (frame.flags.includes('LOW_CONTRAST')) return { label: 'LOW CONTRAST', bg: '#dc2626', fg: '#ffffff', border: '#ef4444' };
  if (frame.flags.includes('UNSAFE_MARGIN')) return { label: 'UNSAFE MARGIN', bg: '#d97706', fg: '#ffffff', border: '#f59e0b' };
  if (frame.flags.includes('FROZEN')) return { label: 'FROZEN >2.5s', bg: '#d97706', fg: '#ffffff', border: '#f59e0b' };
  if (frame.flags.includes('STATIC')) return { label: 'STATIC', bg: '#475569', fg: '#f8fafc', border: '#64748b' };
  return { label: 'OK', bg: '#059669', fg: '#ffffff', border: '#1e293b' };
}

/**
 * Render an annotated contact sheet PNG using sharp SVG + composite layers.
 * @param {{
 *   frameResults: Array<any>,
 *   media: any,
 *   audio: any,
 *   visual: any,
 *   passed: boolean,
 *   videoPath: string,
 *   outPath: string,
 *   showSafeAreaGuides?: boolean,
 *   maxTiles?: number
 * }} params
 */
export async function buildContactSheet(params) {
  const {
    frameResults,
    media,
    audio,
    visual,
    passed,
    videoPath,
    outPath,
    showSafeAreaGuides = true,
    maxTiles = 16,
  } = params;

  const tiles = selectContactSheetFrames(frameResults, maxTiles);
  if (tiles.length === 0) {
    throw new Error('Cannot build contact sheet: zero frames were sampled.');
  }

  const srcWidth = media.video.width || tiles[0].width || 1280;
  const srcHeight = media.video.height || tiles[0].height || 720;
  const aspect = srcWidth / Math.max(1, srcHeight);

  const cols = Math.min(4, Math.max(1, tiles.length <= 4 ? tiles.length : tiles.length <= 9 ? 3 : 4));
  const rows = Math.ceil(tiles.length / cols);

  const tileWidth = aspect < 0.85 ? 340 : 440;
  const thumbHeight = Math.max(120, Math.round(tileWidth / aspect));
  const footerHeight = 46;
  const cardHeight = thumbHeight + footerHeight;

  const padX = 28;
  const padY = 24;
  const gutter = 20;
  const headerHeight = 112;

  const sheetWidth = padX * 2 + cols * tileWidth + (cols - 1) * gutter;
  const sheetHeight = headerHeight + padY + rows * cardHeight + (rows - 1) * gutter + padY;

  const statusColor = passed ? '#10b981' : '#ef4444';
  const statusLabel = passed ? 'PASS' : 'FAIL';
  const fileName = escapeXml(path.basename(videoPath));
  const lufsText = audio.integratedLufs !== null ? `${audio.integratedLufs.toFixed(1)} LUFS` : 'N/A';
  const peakText = audio.truePeakDbfs !== null ? `${audio.truePeakDbfs.toFixed(1)} dBTP` : 'N/A';
  const resText = `${srcWidth}x${srcHeight} (${media.video.aspectRatio})`;
  const fpsText = media.video.fps !== null ? `${media.video.fps.toFixed(2)} fps` : '? fps';
  const framesText = media.video.frameCount !== null ? `${media.video.frameCount} frames` : '? frames';
  const durText = `${Number(media.duration || 0).toFixed(2)}s`;

  const headerSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth}" height="${headerHeight}">
      <rect width="${sheetWidth}" height="${headerHeight}" fill="#0f172a"/>
      <line x1="0" y1="${headerHeight - 1}" x2="${sheetWidth}" y2="${headerHeight - 1}" stroke="#1e293b" stroke-width="2"/>
      <text x="${padX}" y="38" fill="#f8fafc" font-size="22" font-weight="700" font-family="sans-serif">eMotion Visual QA Contact Sheet — ${fileName}</text>
      <text x="${padX}" y="67" fill="#94a3b8" font-size="14" font-family="monospace">${escapeXml(`${resText}  •  ${fpsText}  •  ${framesText}  •  ${durText}  •  ${media.video.codec || 'unknown'}/${media.audio.codec || 'no-audio'}`)}</text>
      <text x="${padX}" y="91" fill="#cbd5e1" font-size="14" font-family="monospace">${escapeXml(`Loudness: ${lufsText}  •  True Peak: ${peakText}  •  Blank Frames: ${visual.blankFrames.length}  •  Frozen Stretches (>2.5s): ${visual.frozenIntervals.length}`)}</text>
      <rect x="${sheetWidth - padX - 110}" y="26" width="110" height="42" rx="8" fill="${statusColor}"/>
      <text x="${sheetWidth - padX - 55}" y="53" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="700" font-family="sans-serif">${statusLabel}</text>
    </svg>
  `;

  const composites = [
    { input: Buffer.from(headerSvg), top: 0, left: 0 },
  ];

  for (let i = 0; i < tiles.length; i += 1) {
    const frame = tiles[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (tileWidth + gutter);
    const y = headerHeight + padY + row * (cardHeight + gutter);

    const badge = getTileBadge(frame);
    const thumbBuf = await sharp(frame.path)
      .resize(tileWidth, thumbHeight, { fit: 'fill' })
      .png()
      .toBuffer();

    const safeNorm = frame.subtitle?.safeAreaNormalized;
    let safeGuideSvg = '';
    if (showSafeAreaGuides && safeNorm) {
      const sx = Math.round(safeNorm.xMin * tileWidth);
      const sw = Math.round((safeNorm.xMax - safeNorm.xMin) * tileWidth);
      const sy = Math.round(safeNorm.yMin * thumbHeight);
      const sh = Math.round((safeNorm.yMax - safeNorm.yMin) * thumbHeight);
      safeGuideSvg = `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" fill="none" stroke="#38bdf8" stroke-opacity="0.55" stroke-width="1.5" stroke-dasharray="6,4"/>`;
    }

    const deltaPct = frame.deltaFromPrev
      ? `${(frame.deltaFromPrev.changedPixelRatio * 100).toFixed(1)}%`
      : 'init';
    const contrastStr = frame.subtitle?.effectiveContrast != null
      ? `${frame.subtitle.effectiveContrast.toFixed(1)}:1`
      : 'n/a';
    const metricLine = `#${String(frame.index + 1).padStart(2, '0')}  Δ ${deltaPct}  σ ${frame.luminanceStdDev.toFixed(1)}  C ${contrastStr}`;
    const captionRaw = frame.subtitle?.activeCaption ? frame.subtitle.activeCaption.replace(/\s+/g, ' ').trim() : '';
    const captionLine = captionRaw.length > 46 ? `${captionRaw.slice(0, 43)}...` : captionRaw;

    const badgeWidth = Math.max(46, badge.label.length * 8 + 18);
    const overlaySvg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${tileWidth}" height="${cardHeight}">
        <rect x="0" y="${thumbHeight}" width="${tileWidth}" height="${footerHeight}" fill="#111827"/>
        ${safeGuideSvg}
        <rect x="8" y="8" width="78" height="22" rx="4" fill="#020617" fill-opacity="0.78"/>
        <text x="47" y="23" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="600" font-family="monospace">${escapeXml(formatTimestamp(frame.timestamp))}</text>
        <rect x="${tileWidth - badgeWidth - 8}" y="8" width="${badgeWidth}" height="22" rx="4" fill="${badge.bg}" fill-opacity="0.92"/>
        <text x="${tileWidth - badgeWidth / 2 - 8}" y="23" text-anchor="middle" fill="${badge.fg}" font-size="11" font-weight="700" font-family="sans-serif">${escapeXml(badge.label)}</text>
        <text x="10" y="${thumbHeight + 18}" fill="#e2e8f0" font-size="11.5" font-family="monospace">${escapeXml(metricLine)}</text>
        <text x="10" y="${thumbHeight + 36}" fill="${captionLine ? '#38bdf8' : '#64748b'}" font-size="11" font-family="sans-serif">${escapeXml(captionLine || 'No active caption cue')}</text>
        <rect x="0.5" y="0.5" width="${tileWidth - 1}" height="${cardHeight - 1}" fill="none" stroke="${badge.border}" stroke-width="1.5"/>
      </svg>
    `;

    composites.push({ input: thumbBuf, top: y, left: x });
    composites.push({ input: Buffer.from(overlaySvg), top: y, left: x });
  }

  await sharp({
    create: {
      width: sheetWidth,
      height: sheetHeight,
      channels: 4,
      background: { r: 11, g: 15, b: 25, alpha: 1 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 6 })
    .toFile(outPath);

  return {
    outPath,
    width: sheetWidth,
    height: sheetHeight,
    tileCount: tiles.length,
  };
}
