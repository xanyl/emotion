import sharp from 'sharp';
import { getActiveCaptionAt } from './captions.mjs';

/**
 * Convert an sRGB byte channel [0..255] to WCAG linear luminance component [0..1].
 * @param {number} byteVal
 * @returns {number}
 */
export function srgbToLinear(byteVal) {
  const c = byteVal / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Compute WCAG relative luminance [0..1] from RGB bytes.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {number}
 */
export function relativeLuminance(r, g, b) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

/**
 * Compute WCAG contrast ratio (>= 1.0) between two relative luminances.
 * @param {number} l1
 * @param {number} l2
 * @returns {number}
 */
export function contrastRatio(l1, l2) {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Compute normalized and pixel subtitle safe-area geometry for a frame's aspect ratio.
 * @param {number} width
 * @param {number} height
 */
export function computeSafeAreaBox(width, height) {
  const aspect = width / Math.max(1, height);
  const isPortrait = aspect < 0.85;
  const norm = isPortrait
    ? { xMin: 0.08, xMax: 0.92, yMin: 0.62, yMax: 0.85, unsafeBottomY: 0.92, unsafeSideMargin: 0.04 }
    : { xMin: 0.08, xMax: 0.92, yMin: 0.72, yMax: 0.93, unsafeBottomY: 0.965, unsafeSideMargin: 0.03 };

  return {
    isPortrait,
    norm,
    px: {
      xMin: Math.floor(norm.xMin * width),
      xMax: Math.ceil(norm.xMax * width),
      yMin: Math.floor(norm.yMin * height),
      yMax: Math.ceil(norm.yMax * height),
      unsafeBottomY: Math.floor(norm.unsafeBottomY * height),
      unsafeLeftX: Math.floor(norm.unsafeSideMargin * width),
      unsafeRightX: Math.ceil((1 - norm.unsafeSideMargin) * width),
    },
  };
}

/**
 * Analyze a single raw RGB frame buffer for luminance variance (blank check)
 * and subtitle safe-area & contrast metrics.
 * @param {Buffer|Uint8Array} rgb
 * @param {number} width
 * @param {number} height
 * @param {{
 *   blankVarianceThreshold?: number,
 *   blankDynamicRangeThreshold?: number,
 *   minSubtitleContrast?: number,
 *   activeCaption?: {text: string, emotion: string|null}|null
 * }} [options]
 */
export function analyzeFrameBuffer(rgb, width, height, options = {}) {
  const blankVarThreshold = options.blankVarianceThreshold ?? 16.0;
  const blankStdThreshold = Math.sqrt(blankVarThreshold);
  const blankRangeThreshold = options.blankDynamicRangeThreshold ?? 10;
  const minSubContrast = options.minSubtitleContrast ?? 3.0;

  const pixelCount = width * height;
  const luma = new Float32Array(pixelCount);
  const hist = new Uint32Array(256);

  let sumY = 0;
  let sumY2 = 0;
  let sumR = 0;
  let sumR2 = 0;
  let sumG = 0;
  let sumG2 = 0;
  let sumB = 0;
  let sumB2 = 0;

  for (let i = 0, p = 0; i < pixelCount; i += 1, p += 3) {
    const r = rgb[p];
    const g = rgb[p + 1];
    const b = rgb[p + 2];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    luma[i] = y;
    hist[Math.min(255, Math.max(0, Math.round(y)))] += 1;

    sumY += y;
    sumY2 += y * y;
    sumR += r;
    sumR2 += r * r;
    sumG += g;
    sumG2 += g * g;
    sumB += b;
    sumB2 += b * b;
  }

  const meanY = sumY / pixelCount;
  const varianceY = Math.max(0, sumY2 / pixelCount - meanY * meanY);
  const stdDevY = Math.sqrt(varianceY);

  const stdR = Math.sqrt(Math.max(0, sumR2 / pixelCount - (sumR / pixelCount) ** 2));
  const stdG = Math.sqrt(Math.max(0, sumG2 / pixelCount - (sumG / pixelCount) ** 2));
  const stdB = Math.sqrt(Math.max(0, sumB2 / pixelCount - (sumB / pixelCount) ** 2));
  const maxChannelStdDev = Math.max(stdDevY, stdR, stdG, stdB);

  let p05Y = 0;
  let p95Y = 255;
  let accum = 0;
  const lowTarget = pixelCount * 0.05;
  const highTarget = pixelCount * 0.95;
  let foundLow = false;
  for (let bin = 0; bin < 256; bin += 1) {
    accum += hist[bin];
    if (!foundLow && accum >= lowTarget) {
      p05Y = bin;
      foundLow = true;
    }
    if (accum >= highTarget) {
      p95Y = bin;
      break;
    }
  }
  const dynamicRange = p95Y - p05Y;

  const isBlank =
    varianceY < blankVarThreshold &&
    maxChannelStdDev < blankStdThreshold &&
    dynamicRange < blankRangeThreshold;

  // Subtitle safe-area & contrast analysis
  const safeArea = computeSafeAreaBox(width, height);
  const { xMin, xMax, yMin, yMax, unsafeBottomY } = safeArea.px;

  let safeSumL = 0;
  let safeSumY = 0;
  let safeSumY2 = 0;
  let safeCount = 0;
  let safeEdgeCount = 0;
  const edgeLocalContrasts = [];

  const yEnd = Math.min(height - 2, yMax);
  const xEnd = Math.min(width - 2, xMax);
  for (let y = Math.max(1, yMin); y < yEnd; y += 1) {
    for (let x = Math.max(1, xMin); x < xEnd; x += 1) {
      const idx = y * width + x;
      const p = idx * 3;
      const r = rgb[p];
      const g = rgb[p + 1];
      const b = rgb[p + 2];
      const relL = relativeLuminance(r, g, b);
      const curY = luma[idx];

      safeSumL += relL;
      safeSumY += curY;
      safeSumY2 += curY * curY;
      safeCount += 1;

      const dx = Math.abs(curY - luma[idx + 1]);
      const dy = Math.abs(curY - luma[idx + width]);
      if (dx >= 12 || dy >= 12) {
        safeEdgeCount += 1;
        if (safeEdgeCount % 2 === 1 && edgeLocalContrasts.length < 2500) {
          let localMinL = 1;
          let localMaxL = 0;
          const wy0 = Math.max(0, y - 2);
          const wy1 = Math.min(height - 1, y + 2);
          const wx0 = Math.max(0, x - 2);
          const wx1 = Math.min(width - 1, x + 2);
          for (let wy = wy0; wy <= wy1; wy += 1) {
            for (let wx = wx0; wx <= wx1; wx += 1) {
              const np = (wy * width + wx) * 3;
              const nl = relativeLuminance(rgb[np], rgb[np + 1], rgb[np + 2]);
              if (nl < localMinL) localMinL = nl;
              if (nl > localMaxL) localMaxL = nl;
            }
          }
          edgeLocalContrasts.push(contrastRatio(localMaxL, localMinL));
        }
      }
    }
  }

  const safeMeanL = safeCount > 0 ? safeSumL / safeCount : 0;
  const safeMeanY = safeCount > 0 ? safeSumY / safeCount : 0;
  const safeStdY = safeCount > 0 ? Math.sqrt(Math.max(0, safeSumY2 / safeCount - safeMeanY * safeMeanY)) : 0;
  const edgeDensity = safeCount > 0 ? safeEdgeCount / safeCount : 0;

  let localEdgeContrastP50 = null;
  let localEdgeContrastP75 = null;
  let localEdgeContrastP90 = null;
  if (edgeLocalContrasts.length > 0) {
    edgeLocalContrasts.sort((a, b) => a - b);
    const pick = (q) => Number(edgeLocalContrasts[Math.min(edgeLocalContrasts.length - 1, Math.floor(edgeLocalContrasts.length * q))].toFixed(2));
    localEdgeContrastP50 = pick(0.5);
    localEdgeContrastP75 = pick(0.75);
    localEdgeContrastP90 = pick(0.9);
  }

  // Check extreme bottom unsafe band for dense glyph-like strokes (horizontal AND vertical strokes)
  let unsafeBottomEdges = 0;
  let unsafeBottomPixels = 0;
  for (let y = Math.max(1, unsafeBottomY); y < height - 1; y += 1) {
    for (let x = Math.max(1, xMin); x < xEnd; x += 1) {
      const idx = y * width + x;
      unsafeBottomPixels += 1;
      const dx = Math.abs(luma[idx] - luma[idx + 1]);
      const dy = Math.abs(luma[idx] - luma[idx + width]);
      if (dx >= 18 && dy >= 12) {
        unsafeBottomEdges += 1;
      }
    }
  }
  const unsafeBottomTextDensity = unsafeBottomPixels > 0 ? unsafeBottomEdges / unsafeBottomPixels : 0;

  const whiteContrast = contrastRatio(1.0, safeMeanL);
  const blackContrast = contrastRatio(0.0, safeMeanL);
  const bestOverlayContrast = Number(Math.max(whiteContrast, blackContrast).toFixed(2));

  const hasTextEdges = !isBlank && edgeDensity >= 0.003 && localEdgeContrastP90 !== null;
  const effectiveContrast = hasTextEdges ? localEdgeContrastP90 : bestOverlayContrast;
  const lowContrastDetected = !isBlank && hasTextEdges && localEdgeContrastP90 < minSubContrast;
  const unsafeMarginTextDetected = !isBlank && unsafeBottomTextDensity > 0.04;

  return {
    meanLuminance: Number(meanY.toFixed(2)),
    luminanceVariance: Number(varianceY.toFixed(2)),
    luminanceStdDev: Number(stdDevY.toFixed(2)),
    maxChannelStdDev: Number(maxChannelStdDev.toFixed(2)),
    dynamicRange: Number(dynamicRange.toFixed(2)),
    isBlank,
    subtitle: {
      safeAreaNormalized: safeArea.norm,
      safeMeanLuminance: Number(safeMeanL.toFixed(4)),
      safeBackgroundStdDev: Number(safeStdY.toFixed(2)),
      edgeDensity: Number(edgeDensity.toFixed(5)),
      hasTextEdges,
      localEdgeContrastP50,
      localEdgeContrastP75,
      localEdgeContrastP90,
      bestOverlayContrast,
      effectiveContrast,
      lowContrastDetected,
      unsafeBottomTextDensity: Number(unsafeBottomTextDensity.toFixed(5)),
      unsafeMarginTextDetected,
      activeCaption: options.activeCaption?.text ?? null,
    },
  };
}

/**
 * Compare two consecutive raw RGB frame buffers to detect frozen/static frames.
 * @param {Buffer|Uint8Array} prevRgb
 * @param {Buffer|Uint8Array} currRgb
 * @param {number} width
 * @param {number} height
 * @param {{
 *   staticMeanDeltaThreshold?: number,
 *   staticChangedRatioThreshold?: number,
 *   pixelNoiseThreshold?: number
 * }} [options]
 */
export function compareFrameBuffers(prevRgb, currRgb, width, height, options = {}) {
  if (prevRgb.length !== currRgb.length) {
    return { meanAbsDelta: 1, changedPixelRatio: 1, isStatic: false };
  }
  const meanDeltaThreshold = options.staticMeanDeltaThreshold ?? 0.002;
  const changedRatioThreshold = options.staticChangedRatioThreshold ?? 0.002;
  const noiseThreshold = options.pixelNoiseThreshold ?? 10;

  const pixelCount = width * height;
  let sumAbs = 0;
  let changedPixels = 0;

  for (let i = 0, p = 0; i < pixelCount; i += 1, p += 3) {
    const dr = Math.abs(currRgb[p] - prevRgb[p]);
    const dg = Math.abs(currRgb[p + 1] - prevRgb[p + 1]);
    const db = Math.abs(currRgb[p + 2] - prevRgb[p + 2]);
    sumAbs += dr + dg + db;
    if (dr > noiseThreshold || dg > noiseThreshold || db > noiseThreshold) {
      changedPixels += 1;
    }
  }

  const meanAbsDelta = sumAbs / (pixelCount * 3 * 255);
  const changedPixelRatio = changedPixels / pixelCount;
  const isStatic = meanAbsDelta < meanDeltaThreshold && changedPixelRatio < changedRatioThreshold;

  return {
    meanAbsDelta: Number(meanAbsDelta.toFixed(6)),
    changedPixelRatio: Number(changedPixelRatio.toFixed(6)),
    isStatic,
  };
}

/**
 * Decode a PNG frame with sharp into a consistent RGB buffer (capped at 1280px wide for speed).
 * @param {string} framePath
 */
async function loadNormalizedRgb(framePath) {
  const image = sharp(framePath);
  const meta = await image.metadata();
  const targetWidth = meta.width && meta.width > 1280 ? 1280 : meta.width;
  const pipeline = targetWidth && meta.width && targetWidth < meta.width
    ? image.resize({ width: targetWidth, withoutEnlargement: true })
    : image;
  const { data, info } = await pipeline.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return {
    rgb: data,
    width: info.width,
    height: info.height,
    origWidth: meta.width ?? info.width,
    origHeight: meta.height ?? info.height,
  };
}

/**
 * Analyze all sampled PNG frames for blank frames, frozen stretches > maxStaticSeconds,
 * and subtitle safe-area & contrast compliance.
 * @param {Array<{index: number, timestamp: number, path: string}>} frameEntries
 * @param {{
 *   maxStaticSeconds?: number,
 *   blankVarianceThreshold?: number,
 *   staticMeanDeltaThreshold?: number,
 *   staticChangedRatioThreshold?: number,
 *   minSubtitleContrast?: number,
 *   captions?: Awaited<ReturnType<import('./captions.mjs').parseCaptions>>|null
 * }} [options]
 */
export async function analyzeFrames(frameEntries, options = {}) {
  const maxStaticSeconds = options.maxStaticSeconds ?? 2.5;
  const frames = [];
  const blankFrames = [];
  const lowContrastFrames = [];
  const unsafeMarginFrames = [];
  const frozenIntervals = [];

  let prevDecoded = null;
  let prevFrameTs = null;
  let staticStretch = null;

  for (let i = 0; i < frameEntries.length; i += 1) {
    const entry = frameEntries[i];
    const decoded = await loadNormalizedRgb(entry.path);
    const activeCaption = getActiveCaptionAt(options.captions ?? null, entry.timestamp);
    const stats = analyzeFrameBuffer(decoded.rgb, decoded.width, decoded.height, {
      blankVarianceThreshold: options.blankVarianceThreshold,
      minSubtitleContrast: options.minSubtitleContrast,
      activeCaption,
    });

    let delta = null;
    if (prevDecoded) {
      delta = compareFrameBuffers(prevDecoded.rgb, decoded.rgb, decoded.width, decoded.height, {
        staticMeanDeltaThreshold: options.staticMeanDeltaThreshold,
        staticChangedRatioThreshold: options.staticChangedRatioThreshold,
      });

      if (delta.isStatic) {
        if (!staticStretch) {
          staticStretch = {
            start: prevFrameTs,
            end: entry.timestamp,
            frameIndices: [i - 1, i],
          };
        } else {
          staticStretch.end = entry.timestamp;
          staticStretch.frameIndices.push(i);
        }
      } else if (staticStretch) {
        const stretchDur = Number((staticStretch.end - staticStretch.start).toFixed(4));
        if (stretchDur > maxStaticSeconds) {
          frozenIntervals.push({ ...staticStretch, duration: stretchDur });
        }
        staticStretch = null;
      }
    }

    const flags = [];
    if (stats.isBlank) {
      flags.push('BLANK');
      blankFrames.push({ index: entry.index, timestamp: entry.timestamp, luminanceVariance: stats.luminanceVariance });
    }
    if (delta?.isStatic) {
      flags.push('STATIC');
    }
    if (stats.subtitle.lowContrastDetected) {
      flags.push('LOW_CONTRAST');
      lowContrastFrames.push({
        index: entry.index,
        timestamp: entry.timestamp,
        contrastRatio: stats.subtitle.localEdgeContrastP90,
      });
    }
    if (stats.subtitle.unsafeMarginTextDetected) {
      flags.push('UNSAFE_MARGIN');
      unsafeMarginFrames.push({
        index: entry.index,
        timestamp: entry.timestamp,
        unsafeBottomTextDensity: stats.subtitle.unsafeBottomTextDensity,
      });
    }

    frames.push({
      index: entry.index,
      timestamp: Number(entry.timestamp.toFixed(4)),
      path: entry.path,
      width: decoded.origWidth,
      height: decoded.origHeight,
      ...stats,
      deltaFromPrev: delta,
      flags,
    });

    prevDecoded = decoded;
    prevFrameTs = entry.timestamp;
  }

  if (staticStretch) {
    const stretchDur = Number((staticStretch.end - staticStretch.start).toFixed(4));
    if (stretchDur > maxStaticSeconds) {
      frozenIntervals.push({ ...staticStretch, duration: stretchDur });
    }
  }

  // Mark frames belonging to flagged frozen intervals
  const frozenIndexSet = new Set(frozenIntervals.flatMap((iv) => iv.frameIndices));
  for (const frame of frames) {
    if (frozenIndexSet.has(frame.index) && !frame.flags.includes('FROZEN')) {
      frame.flags.push('FROZEN');
    }
  }

  const maxStaticStretchSec = frozenIntervals.reduce(
    (max, iv) => Math.max(max, iv.duration),
    staticStretch ? Number((staticStretch.end - staticStretch.start).toFixed(4)) : 0,
  );

  const contrastRatios = frames
    .filter((f) => !f.isBlank && f.subtitle.hasTextEdges && f.subtitle.localEdgeContrastP90 !== null)
    .map((f) => f.subtitle.localEdgeContrastP90);

  const minObservedContrastRatio = contrastRatios.length > 0
    ? Math.min(...contrastRatios)
    : null;

  const captionCueIssues = options.captions?.cueIssues ?? [];
  const subtitleSafetyPassed =
    lowContrastFrames.length === 0 &&
    unsafeMarginFrames.length === 0 &&
    captionCueIssues.filter((issue) => issue.type === 'invalid_timing').length === 0;

  return {
    frames,
    blankFrames,
    frozenIntervals,
    maxStaticStretchSec: Number(maxStaticStretchSec.toFixed(4)),
    subtitleSafety: {
      safeBoxNormalized: frames[0]?.subtitle.safeAreaNormalized ?? null,
      burnedInFramesDetected: contrastRatios.length,
      minObservedContrastRatio,
      lowContrastFrames,
      unsafeMarginFrames,
      captionCueIssues,
      passed: subtitleSafetyPassed,
    },
  };
}
