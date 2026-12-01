/**
 * @module drawn
 * Hand-drawn cel animation workflow helpers:
 * deterministic seeded PRNG, 8/12fps line boil on twos/threes, `wobbleLine`,
 * `sketchPoly`, `sketchEllipse`, procedural `createPaperGrain`, `celShade`,
 * arc-length `drawProgressPath`, and tinted `onionSkinOverlay`.
 */

import { createCanvas } from '@napi-rs/canvas';
import { clamp, lerp } from './motion.mjs';

/**
 * Deterministic Mulberry32 PRNG returning floats in `[0, 1)`.
 * @param {number} [seed=1337]
 * @returns {() => number}
 */
export function createRng(seed = 1337) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Compute deterministic line-boil step and seed for 8/12fps animation on twos/threes.
 * @param {{
 *   frame?: number,
 *   fps?: number,
 *   boilFps?: number,
 *   holdFrames?: number | null,
 *   baseSeed?: number
 * }} [options]
 * @returns {{
 *   frame: number,
 *   boilStep: number,
 *   holdFrames: number,
 *   effectiveBoilFps: number,
 *   seed: number
 * }}
 */
export function getBoilStep(options = {}) {
  const {
    frame = 0,
    fps = 24,
    boilFps = 8,
    holdFrames = null,
    baseSeed = 1337,
  } = options;
  const safeFps = Math.max(1, fps);
  const effectiveHold =
    holdFrames != null && holdFrames > 0
      ? Math.max(1, Math.round(holdFrames))
      : Math.max(1, Math.round(safeFps / Math.max(1, boilFps)));
  const boilStep = Math.floor(Math.max(0, frame) / effectiveHold);
  return {
    frame,
    boilStep,
    holdFrames: effectiveHold,
    effectiveBoilFps: safeFps / effectiveHold,
    seed: (baseSeed + boilStep * 7919) >>> 0,
  };
}

/**
 * Generate deterministic subdivided wobble points along a line segment.
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {{
 *   amplitude?: number,
 *   segmentLength?: number,
 *   seed?: number,
 *   boilStep?: number,
 *   taperEnds?: boolean
 * }} [options]
 * @returns {Array<{ x: number, y: number }>}
 */
export function generateWobblePoints(x1, y1, x2, y2, options = {}) {
  const {
    amplitude = 1.8,
    segmentLength = 14,
    seed = 42,
    boilStep = 0,
    taperEnds = true,
  } = options;

  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) {
    return [{ x: x1, y: y1 }, { x: x2, y: y2 }];
  }

  const steps = Math.max(2, Math.ceil(dist / Math.max(4, segmentLength)));
  const nx = -dy / dist;
  const ny = dx / dist;
  const tx = dx / dist;
  const ty = dy / dist;

  const quantSeed =
    ((seed * 2654435761) ^ (boilStep * 2246822519) ^ (Math.round(x1 * 13) * 374761393) ^ (Math.round(y2 * 17) * 668265263)) >>> 0;
  const rng = createRng(quantSeed);

  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const taper = taperEnds ? Math.sin(u * Math.PI) : 1;
    const offsetN = (rng() * 2 - 1) * amplitude * taper;
    const offsetT = (rng() * 2 - 1) * amplitude * 0.25 * taper;
    pts.push({
      x: lerp(x1, x2, u) + nx * offsetN + tx * offsetT,
      y: lerp(y1, y2, u) + ny * offsetN + ty * offsetT,
    });
  }
  return pts;
}

function traceSmoothPolyline(ctx, pts, closed = false) {
  if (pts.length === 0) return;
  if (pts.length === 1) {
    ctx.moveTo(pts[0].x, pts[0].y);
    return;
  }

  if (closed && pts.length >= 3) {
    const startMidX = (pts[pts.length - 1].x + pts[0].x) * 0.5;
    const startMidY = (pts[pts.length - 1].y + pts[0].y) * 0.5;
    ctx.moveTo(startMidX, startMidY);
    for (let i = 0; i < pts.length; i++) {
      const curr = pts[i];
      const next = pts[(i + 1) % pts.length];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    ctx.closePath();
    return;
  }

  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

/**
 * Draw a hand-drawn wobbly line onto a Canvas2D context and return the generated points.
 * @param {CanvasRenderingContext2D | null} ctx
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {{
 *   amplitude?: number,
 *   segmentLength?: number,
 *   seed?: number,
 *   boilStep?: number,
 *   taperEnds?: boolean,
 *   strokeStyle?: string,
 *   lineWidth?: number,
 *   stroke?: boolean
 * }} [options]
 * @returns {Array<{ x: number, y: number }>}
 */
export function wobbleLine(ctx, x1, y1, x2, y2, options = {}) {
  const pts = generateWobblePoints(x1, y1, x2, y2, options);
  if (!ctx) return pts;

  const { strokeStyle, lineWidth, stroke = true } = options;
  ctx.save();
  if (strokeStyle) ctx.strokeStyle = strokeStyle;
  if (lineWidth) ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  traceSmoothPolyline(ctx, pts, false);
  if (stroke) ctx.stroke();
  ctx.restore();
  return pts;
}

/**
 * Generate an SVG path string (`d="..."`) for a hand-drawn wobbly line.
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {object} [options]
 * @returns {string}
 */
export function wobbleLineSVG(x1, y1, x2, y2, options = {}) {
  const pts = generateWobblePoints(x1, y1, x2, y2, options);
  if (pts.length === 0) return '';
  const fmt = (n) => Number(n.toFixed(2));
  const cmds = [`M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    cmds.push(`Q ${fmt(pts[i].x)} ${fmt(pts[i].y)} ${fmt(mx)} ${fmt(my)}`);
  }
  const last = pts[pts.length - 1];
  cmds.push(`L ${fmt(last.x)} ${fmt(last.y)}`);
  return cmds.join(' ');
}

/**
 * Draw a sketchy hand-drawn polygon with optional multi-pass ink strokes and corner overshoot.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ x: number, y: number }>} points
 * @param {{
 *   closed?: boolean,
 *   passes?: number,
 *   amplitude?: number,
 *   segmentLength?: number,
 *   overshoot?: number,
 *   seed?: number,
 *   boilStep?: number,
 *   fillStyle?: string | null,
 *   strokeStyle?: string,
 *   lineWidth?: number
 * }} [options]
 */
export function sketchPoly(ctx, points, options = {}) {
  if (!Array.isArray(points) || points.length < 2) return;
  const {
    closed = true,
    passes = 2,
    amplitude = 1.7,
    segmentLength = 16,
    overshoot = 3.5,
    seed = 77,
    boilStep = 0,
    fillStyle = null,
    strokeStyle = '#1E293B',
    lineWidth = 2.4,
  } = options;

  const edgeCount = closed ? points.length : points.length - 1;

  if (fillStyle && closed) {
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let pass = 0; pass < Math.max(1, passes); pass++) {
    ctx.lineWidth = pass === 0 ? lineWidth : lineWidth * 0.72;
    ctx.globalAlpha = pass === 0 ? 1 : 0.6;
    for (let i = 0; i < edgeCount; i++) {
      const p0 = points[i];
      const p1 = points[(i + 1) % points.length];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const len = Math.hypot(dx, dy) || 1;
      const ext = pass === 0 ? overshoot : overshoot * 0.45;
      const sx = p0.x - (dx / len) * ext * 0.4;
      const sy = p0.y - (dy / len) * ext * 0.4;
      const ex = p1.x + (dx / len) * ext;
      const ey = p1.y + (dy / len) * ext;

      const pts = generateWobblePoints(sx, sy, ex, ey, {
        amplitude: amplitude * (pass === 0 ? 1 : 1.25),
        segmentLength,
        seed: seed + pass * 131 + i * 29,
        boilStep,
        taperEnds: false,
      });
      ctx.beginPath();
      traceSmoothPolyline(ctx, pts, false);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draw a sketchy hand-drawn ellipse with seeded perimeter wobble and multi-pass ink lines.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {number} rx
 * @param {number} ry
 * @param {{
 *   segments?: number,
 *   passes?: number,
 *   amplitude?: number,
 *   seed?: number,
 *   boilStep?: number,
 *   fillStyle?: string | null,
 *   strokeStyle?: string,
 *   lineWidth?: number
 * }} [options]
 */
export function sketchEllipse(ctx, cx, cy, rx, ry, options = {}) {
  const {
    segments = 28,
    passes = 2,
    amplitude = 1.8,
    seed = 313,
    boilStep = 0,
    fillStyle = null,
    strokeStyle = '#1E293B',
    lineWidth = 2.4,
  } = options;

  const buildRing = (passIdx) => {
    const rng = createRng(((seed + passIdx * 97) ^ (boilStep * 7919)) >>> 0);
    const pts = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const dr = (rng() * 2 - 1) * amplitude;
      pts.push({
        x: cx + Math.cos(a) * (rx + dr),
        y: cy + Math.sin(a) * (ry + dr),
      });
    }
    return pts;
  };

  const primary = buildRing(0);
  if (fillStyle) {
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    traceSmoothPolyline(ctx, primary, true);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let pass = 0; pass < Math.max(1, passes); pass++) {
    const ring = pass === 0 ? primary : buildRing(pass);
    ctx.lineWidth = pass === 0 ? lineWidth : lineWidth * 0.7;
    ctx.globalAlpha = pass === 0 ? 1 : 0.55;
    ctx.beginPath();
    traceSmoothPolyline(ctx, ring, true);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Generate a procedural seamless-friendly paper grain texture as an RGBA buffer + offscreen Canvas.
 * @param {number} width
 * @param {number} height
 * @param {{
 *   seed?: number,
 *   intensity?: number,
 *   warmth?: number,
 *   fibers?: number
 * }} [options]
 * @returns {{
 *   width: number,
 *   height: number,
 *   data: Uint8ClampedArray,
 *   canvas: import('@napi-rs/canvas').Canvas,
 *   applyTo: (ctx: CanvasRenderingContext2D, alpha?: number, compositeOperation?: GlobalCompositeOperation) => void
 * }}
 */
export function createPaperGrain(width, height, options = {}) {
  const {
    seed = 9001,
    intensity = 22,
    warmth = 10,
    fibers = Math.round((width * height) / 1400),
  } = options;

  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(w, h);
  const data = imgData.data;
  const rng = createRng(seed);

  for (let i = 0; i < data.length; i += 4) {
    const grain = (rng() - 0.5) * 2 * intensity;
    data[i] = clamp(Math.round(244 + grain + warmth * 0.4), 0, 255);
    data[i + 1] = clamp(Math.round(240 + grain + warmth * 0.15), 0, 255);
    data[i + 2] = clamp(Math.round(232 + grain - warmth * 0.35), 0, 255);
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle organic paper fibers.
  ctx.save();
  ctx.lineWidth = 0.8;
  for (let f = 0; f < fibers; f++) {
    const x = rng() * w;
    const y = rng() * h;
    const angle = rng() * Math.PI * 2;
    const len = 4 + rng() * 11;
    ctx.strokeStyle =
      rng() > 0.5 ? 'rgba(120, 100, 80, 0.08)' : 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }
  ctx.restore();

  const finalData = ctx.getImageData(0, 0, w, h).data;

  return {
    width: w,
    height: h,
    data: finalData,
    canvas,
    applyTo(targetCtx, alpha = 0.35, compositeOperation = 'multiply') {
      targetCtx.save();
      targetCtx.globalAlpha = clamp(alpha, 0, 1);
      targetCtx.globalCompositeOperation = compositeOperation;
      targetCtx.drawImage(canvas, 0, 0, targetCtx.canvas?.width ?? w, targetCtx.canvas?.height ?? h);
      targetCtx.restore();
    },
  };
}

/**
 * Render hard-edged 2-tone/3-tone cel shading over an arbitrary shape path callback.
 * @param {CanvasRenderingContext2D} ctx
 * @param {(ctx: CanvasRenderingContext2D) => void} tracePathFn
 * @param {{
 *   baseColor?: string,
 *   shadowColor?: string,
 *   highlightColor?: string | null,
 *   outlineColor?: string | null,
 *   outlineWidth?: number,
 *   lightAngle?: number,
 *   shadowOffset?: number,
 *   bounds?: { x: number, y: number, width: number, height: number }
 * }} [options]
 */
export function celShade(ctx, tracePathFn, options = {}) {
  const {
    baseColor = '#38BDF8',
    shadowColor = 'rgba(15, 23, 42, 0.25)',
    highlightColor = 'rgba(255, 255, 255, 0.35)',
    outlineColor = '#0F172A',
    outlineWidth = 2.5,
    lightAngle = -Math.PI * 0.75,
    shadowOffset = 10,
    bounds = { x: -2000, y: -2000, width: 4000, height: 4000 },
  } = options;

  const lx = Math.cos(lightAngle);
  const ly = Math.sin(lightAngle);

  // 1. Base fill
  ctx.save();
  ctx.beginPath();
  tracePathFn(ctx);
  ctx.fillStyle = baseColor;
  ctx.fill();

  // 2. Clipped directional shadow band using evenodd inverse shift
  ctx.clip();
  ctx.save();
  ctx.fillStyle = shadowColor;
  ctx.beginPath();
  ctx.rect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.translate(lx * shadowOffset, ly * shadowOffset);
  tracePathFn(ctx);
  ctx.fill('evenodd');
  ctx.restore();

  // 3. Optional crisp rim highlight on light-facing side
  if (highlightColor) {
    ctx.save();
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = Math.max(2, outlineWidth * 1.4);
    ctx.translate(lx * -2, ly * -2);
    ctx.beginPath();
    tracePathFn(ctx);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 4. Clean cel ink outline
  if (outlineColor && outlineWidth > 0) {
    ctx.save();
    ctx.beginPath();
    tracePathFn(ctx);
    ctx.strokeStyle = outlineColor;
    ctx.lineWidth = outlineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Slice a polyline cleanly by arc-length progress in `[0, 1]`.
 * @param {Array<{ x: number, y: number }>} points
 * @param {number} progress
 * @returns {Array<{ x: number, y: number }>}
 */
export function slicePolylineByProgress(points, progress) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const p = clamp(progress, 0, 1);
  if (p <= 0) return [];
  if (p >= 1 || points.length === 1) return points.map((pt) => ({ ...pt }));

  const segLengths = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const d = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segLengths.push(d);
    total += d;
  }

  if (total <= 1e-6) return [{ ...points[0] }];
  const targetLen = total * p;
  let acc = 0;
  const out = [{ ...points[0] }];

  for (let i = 0; i < segLengths.length; i++) {
    const seg = segLengths[i];
    if (acc + seg <= targetLen) {
      out.push({ ...points[i + 1] });
      acc += seg;
    } else {
      const rem = (targetLen - acc) / Math.max(1e-6, seg);
      out.push({
        x: lerp(points[i].x, points[i + 1].x, rem),
        y: lerp(points[i].y, points[i + 1].y, rem),
      });
      break;
    }
  }
  return out;
}

/**
 * Render an arc-length-accurate write-on / draw-on progressive reveal of a path.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ x: number, y: number }>} points
 * @param {number} progress Normalized `[0, 1]`
 * @param {{
 *   strokeStyle?: string,
 *   lineWidth?: number,
 *   wobble?: boolean,
 *   amplitude?: number,
 *   seed?: number,
 *   boilStep?: number,
 *   nibColor?: string | null,
 *   nibRadius?: number
 * }} [options]
 * @returns {Array<{ x: number, y: number }>}
 */
export function drawProgressPath(ctx, points, progress, options = {}) {
  const {
    strokeStyle = '#F8FAFC',
    lineWidth = 4,
    wobble = false,
    amplitude = 1.2,
    seed = 55,
    boilStep = 0,
    nibColor = null,
    nibRadius = 4,
  } = options;

  const sliced = slicePolylineByProgress(points, progress);
  if (sliced.length < 2) return sliced;

  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (wobble) {
    for (let i = 0; i < sliced.length - 1; i++) {
      wobbleLine(ctx, sliced[i].x, sliced[i].y, sliced[i + 1].x, sliced[i + 1].y, {
        amplitude,
        seed: seed + i * 17,
        boilStep,
      });
    }
  } else {
    ctx.beginPath();
    traceSmoothPolyline(ctx, sliced, false);
    ctx.stroke();
  }

  if (nibColor && progress > 0 && progress < 1) {
    const tip = sliced[sliced.length - 1];
    ctx.fillStyle = nibColor;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, nibRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return sliced;
}

/**
 * Render classic cel animation onion-skin ghosts around `currentFrame`
 * (cool blue/cyan for past frames, warm coral/red for future frames).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {((offCtx: CanvasRenderingContext2D, frameIndex: number) => void) | Map<number, any> | Array<any>} source
 * @param {number} currentFrame
 * @param {{
 *   prevCount?: number,
 *   nextCount?: number,
 *   step?: number,
 *   baseAlpha?: number,
 *   prevTint?: string,
 *   nextTint?: string,
 *   minFrame?: number,
 *   maxFrame?: number
 * }} [options]
 */
export function onionSkinOverlay(ctx, source, currentFrame, options = {}) {
  const {
    prevCount = 2,
    nextCount = 2,
    step = 1,
    baseAlpha = 0.28,
    prevTint = '#38BDF8',
    nextTint = '#FB7185',
    minFrame = 0,
    maxFrame = Infinity,
  } = options;

  const width = ctx.canvas?.width ?? 512;
  const height = ctx.canvas?.height ?? 512;
  const scratch = createCanvas(width, height);
  const sCtx = scratch.getContext('2d');

  const drawGhost = (targetFrame, tint, alpha) => {
    if (targetFrame < minFrame || targetFrame > maxFrame) return;
    sCtx.clearRect(0, 0, width, height);
    if (typeof source === 'function') {
      source(sCtx, targetFrame);
    } else if (source instanceof Map && source.has(targetFrame)) {
      sCtx.drawImage(source.get(targetFrame), 0, 0);
    } else if (Array.isArray(source) && source[targetFrame]) {
      sCtx.drawImage(source[targetFrame], 0, 0);
    } else {
      return;
    }

    sCtx.save();
    sCtx.globalCompositeOperation = 'source-in';
    sCtx.fillStyle = tint;
    sCtx.fillRect(0, 0, width, height);
    sCtx.restore();

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(scratch, 0, 0);
    ctx.restore();
  };

  for (let i = prevCount; i >= 1; i--) {
    const f = currentFrame - i * step;
    const alpha = baseAlpha * (1 - (i - 1) / Math.max(1, prevCount + 0.5));
    drawGhost(f, prevTint, alpha);
  }
  for (let i = nextCount; i >= 1; i--) {
    const f = currentFrame + i * step;
    const alpha = baseAlpha * (1 - (i - 1) / Math.max(1, nextCount + 0.5));
    drawGhost(f, nextTint, alpha);
  }
}
