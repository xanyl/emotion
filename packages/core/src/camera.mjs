/**
 * @module camera
 * Virtual 2D camera (`Camera2D`) with per-channel keyframed pan/zoom/rotation,
 * deterministic seeded camera shake, multi-plane parallax transforms,
 * and rule-of-thirds + native 16:9 / 9:16 safe-area composition helpers.
 */

import { clamp, easeInOutCubic, lerp, resolveEasing } from './motion.mjs';

function hash1D(n, seed) {
  let x = (n | 0) ^ (seed | 0);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return ((x >>> 0) / 4294967295) * 2 - 1;
}

function smoothNoise1D(x, seed) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash1D(i, seed), hash1D(i + 1, seed), u);
}

function fbmNoise1D(x, seed) {
  return smoothNoise1D(x, seed) * 0.68 + smoothNoise1D(x * 2.17 + 13.7, seed + 101) * 0.32;
}

/**
 * Compute composition safe areas and rule-of-thirds guides for 16:9, 9:16, or custom dimensions.
 * @param {{ width?: number, height?: number, aspect?: '16:9' | '9:16' | null }} [options]
 */
export function getSafeAreas(options = {}) {
  const aspectOpt = options.aspect ?? null;
  const width = options.width ?? (aspectOpt === '9:16' ? 1080 : 1920);
  const height = options.height ?? (aspectOpt === '9:16' ? 1920 : 1080);
  const ratio = width / Math.max(1, height);
  const detectedAspect =
    aspectOpt ??
    (Math.abs(ratio - 16 / 9) < 0.15
      ? '16:9'
      : Math.abs(ratio - 9 / 16) < 0.15
        ? '9:16'
        : width >= height
          ? '16:9'
          : '9:16');

  const makeBox = (leftFrac, topFrac, rightFrac, bottomFrac) => {
    const x = width * leftFrac;
    const y = height * topFrac;
    const w = width * (1 - leftFrac - rightFrac);
    const h = height * (1 - topFrac - bottomFrac);
    return {
      x,
      y,
      width: w,
      height: h,
      right: x + w,
      bottom: y + h,
    };
  };

  const actionSafe = makeBox(0.05, 0.05, 0.05, 0.05);
  const titleSafe = makeBox(0.1, 0.1, 0.1, 0.1);
  // 9:16 vertical social UI leaves room for top status bar, bottom caption block, and right action buttons.
  const socialSafe =
    detectedAspect === '9:16'
      ? makeBox(0.06, 0.12, 0.16, 0.22)
      : makeBox(0.08, 0.08, 0.08, 0.12);

  const lowerThird =
    detectedAspect === '9:16'
      ? makeBox(0.08, 0.62, 0.18, 0.24)
      : makeBox(0.1, 0.74, 0.1, 0.1);

  const x1 = width / 3;
  const x2 = (2 * width) / 3;
  const y1 = height / 3;
  const y2 = (2 * height) / 3;

  return {
    aspect: detectedAspect,
    width,
    height,
    center: { x: width / 2, y: height / 2 },
    actionSafe,
    titleSafe,
    socialSafe,
    lowerThird,
    ruleOfThirds: {
      verticalLines: [x1, x2],
      horizontalLines: [y1, y2],
      intersections: [
        { x: x1, y: y1, label: 'topLeft' },
        { x: x2, y: y1, label: 'topRight' },
        { x: x1, y: y2, label: 'bottomLeft' },
        { x: x2, y: y2, label: 'bottomRight' },
      ],
    },
  };
}

/**
 * Evaluate a single channel across sparse keyframes (`{ t, [channel], easing?, hold? }`).
 */
function sampleChannel(keyframes, channel, t, fallbackValue, defaultEasing) {
  const filtered = keyframes.filter((k) => k[channel] !== undefined && k[channel] !== null);
  if (filtered.length === 0) return fallbackValue;
  if (filtered.length === 1) return filtered[0][channel];

  if (t <= filtered[0].t) return filtered[0][channel];
  if (t >= filtered[filtered.length - 1].t) return filtered[filtered.length - 1][channel];

  for (let i = 0; i < filtered.length - 1; i++) {
    const k0 = filtered[i];
    const k1 = filtered[i + 1];
    if (t >= k0.t && t <= k1.t) {
      if (k0.hold || k0.t === k1.t) return k0[channel];
      const u = (t - k0.t) / (k1.t - k0.t);
      const easeFn = resolveEasing(k1.easing ?? k0.easing ?? defaultEasing);
      return lerp(k0[channel], k1[channel], easeFn(u));
    }
  }
  return filtered[filtered.length - 1][channel];
}

/**
 * Virtual 2D camera supporting keyframed pan, zoom, rotation, seeded camera shake,
 * multi-plane parallax layers, coordinate projection, and safe-area guides.
 */
export class Camera2D {
  /**
   * @param {{
   *   width?: number,
   *   height?: number,
   *   aspect?: '16:9' | '9:16' | null,
   *   x?: number,
   *   y?: number,
   *   zoom?: number,
   *   rotation?: number,
   *   defaultEasing?: string | ((t: number) => number),
   *   keyframes?: Array<{ t: number, x?: number, y?: number, zoom?: number, rotation?: number, easing?: any, hold?: boolean }>,
   *   shakes?: Array<object>,
   *   shakeSeed?: number
   * }} [options]
   */
  constructor(options = {}) {
    const aspect = options.aspect ?? null;
    this.width = options.width ?? (aspect === '9:16' ? 1080 : 1920);
    this.height = options.height ?? (aspect === '9:16' ? 1920 : 1080);
    this.aspect = aspect;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.zoom = options.zoom ?? 1;
    this.rotation = options.rotation ?? 0;
    this.defaultEasing = options.defaultEasing ?? easeInOutCubic;
    this.shakeSeed = options.shakeSeed ?? 1337;
    this.keyframes = [];
    this.shakes = [];

    if (Array.isArray(options.keyframes)) {
      this.setKeyframes(options.keyframes);
    }
    if (Array.isArray(options.shakes)) {
      for (const s of options.shakes) this.addShake(s);
    }
  }

  /**
   * Add a keyframe (`t` can be frame index or seconds, consistent with `sample(t)`).
   * Partial keyframes are supported: omitted channels interpolate smoothly between adjacent keyframes that define them.
   * @param {{ t: number, x?: number, y?: number, zoom?: number, rotation?: number, easing?: any, hold?: boolean }} keyframe
   * @returns {Camera2D}
   */
  addKeyframe(keyframe) {
    if (!keyframe || typeof keyframe.t !== 'number') {
      throw new TypeError('Camera2D keyframe requires numeric `t`');
    }
    this.keyframes.push({ ...keyframe });
    this.keyframes.sort((a, b) => a.t - b.t);
    return this;
  }

  /**
   * Replace all camera keyframes.
   * @param {Array<{ t: number, x?: number, y?: number, zoom?: number, rotation?: number, easing?: any, hold?: boolean }>} keyframes
   * @returns {Camera2D}
   */
  setKeyframes(keyframes) {
    this.keyframes = [];
    for (const kf of keyframes) this.addKeyframe(kf);
    return this;
  }

  /**
   * Register a deterministic seeded camera shake impulse or handheld weave.
   * @param {{
   *   start?: number,
   *   end?: number,
   *   amplitudeX?: number,
   *   amplitudeY?: number,
   *   amplitudeRotation?: number,
   *   frequency?: number,
   *   decay?: number,
   *   attackRatio?: number,
   *   seed?: number
   * }} [shake]
   * @returns {Camera2D}
   */
  addShake(shake = {}) {
    this.shakes.push({
      start: shake.start ?? 0,
      end: shake.end ?? Infinity,
      amplitudeX: shake.amplitudeX ?? 10,
      amplitudeY: shake.amplitudeY ?? 8,
      amplitudeRotation: shake.amplitudeRotation ?? 0.012,
      frequency: shake.frequency ?? 0.45,
      decay: shake.decay ?? 2.4,
      attackRatio: shake.attackRatio ?? 0.08,
      seed: shake.seed ?? this.shakeSeed + this.shakes.length * 37,
    });
    return this;
  }

  /**
   * Clear all registered camera shakes.
   * @returns {Camera2D}
   */
  clearShakes() {
    this.shakes = [];
    return this;
  }

  /**
   * Evaluate summed shake offsets at `t`.
   * @param {number} t
   * @returns {{ shakeX: number, shakeY: number, shakeRotation: number }}
   */
  sampleShake(t) {
    let shakeX = 0;
    let shakeY = 0;
    let shakeRotation = 0;

    for (const s of this.shakes) {
      if (t < s.start || t > s.end) continue;
      let env = 1;
      if (Number.isFinite(s.end) && s.end > s.start) {
        const progress = clamp((t - s.start) / (s.end - s.start), 0, 1);
        const attack = s.attackRatio > 0 ? clamp(progress / s.attackRatio, 0, 1) : 1;
        env = attack * Math.exp(-s.decay * progress);
      } else if (s.decay > 0 && t > s.start) {
        env = Math.exp(-s.decay * (t - s.start) * 0.02);
      }

      const phase = (t - s.start) * s.frequency;
      shakeX += fbmNoise1D(phase, s.seed) * s.amplitudeX * env;
      shakeY += fbmNoise1D(phase + 41.3, s.seed + 19) * s.amplitudeY * env;
      shakeRotation += fbmNoise1D(phase + 87.9, s.seed + 53) * s.amplitudeRotation * env;
    }

    return { shakeX, shakeY, shakeRotation };
  }

  /**
   * Sample interpolated camera pose plus shake at `t`.
   * @param {number} [t=0]
   * @returns {{
   *   t: number,
   *   x: number,
   *   y: number,
   *   zoom: number,
   *   rotation: number,
   *   baseX: number,
   *   baseY: number,
   *   baseRotation: number,
   *   shakeX: number,
   *   shakeY: number,
   *   shakeRotation: number
   * }}
   */
  sample(t = 0) {
    const baseX = sampleChannel(this.keyframes, 'x', t, this.x, this.defaultEasing);
    const baseY = sampleChannel(this.keyframes, 'y', t, this.y, this.defaultEasing);
    const zoom = Math.max(1e-4, sampleChannel(this.keyframes, 'zoom', t, this.zoom, this.defaultEasing));
    const baseRotation = sampleChannel(
      this.keyframes,
      'rotation',
      t,
      this.rotation,
      this.defaultEasing,
    );
    const { shakeX, shakeY, shakeRotation } = this.sampleShake(t);

    return {
      t,
      x: baseX + shakeX,
      y: baseY + shakeY,
      zoom,
      rotation: baseRotation + shakeRotation,
      baseX,
      baseY,
      baseRotation,
      shakeX,
      shakeY,
      shakeRotation,
    };
  }

  /**
   * Compute multi-plane parallax transform parameters and 2D affine matrix `[a, b, c, d, e, f]`
   * for a layer at `depth` (`0` = locked background/HUD, `1` = main stage, `>1` = foreground).
   * @param {{
   *   depth?: number,
   *   parallax?: number | { x?: number, y?: number },
   *   zoomFactor?: number,
   *   rotationFactor?: number
   * }} [layerOptions]
   * @param {number} [t=0]
   */
  getLayerTransform(layerOptions = {}, t = 0) {
    const pose = this.sample(t);
    const depth = layerOptions.depth ?? 1;
    const parallax = layerOptions.parallax;
    const px =
      typeof parallax === 'number'
        ? parallax
        : parallax && typeof parallax.x === 'number'
          ? parallax.x
          : depth;
    const py =
      typeof parallax === 'number'
        ? parallax
        : parallax && typeof parallax.y === 'number'
          ? parallax.y
          : depth;
    const zoomFactor = layerOptions.zoomFactor ?? clamp(depth, 0, 2);
    const rotationFactor = layerOptions.rotationFactor ?? (depth === 0 ? 0 : 1);

    const effectiveX = pose.x * px;
    const effectiveY = pose.y * py;
    const effectiveZoom = Math.max(1e-4, 1 + (pose.zoom - 1) * zoomFactor);
    const effectiveRotation = pose.rotation * rotationFactor;

    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const cos = Math.cos(-effectiveRotation);
    const sin = Math.sin(-effectiveRotation);

    // Affine matrix corresponding to:
    // translate(cx, cy) -> rotate(-rot) -> scale(zoom, zoom) -> translate(-ex, -ey)
    const a = cos * effectiveZoom;
    const b = sin * effectiveZoom;
    const c = -sin * effectiveZoom;
    const d = cos * effectiveZoom;
    const e = cx - (a * effectiveX + c * effectiveY);
    const f = cy - (b * effectiveX + d * effectiveY);

    const deg = (-effectiveRotation * 180) / Math.PI;
    const svgTransform = `translate(${cx.toFixed(3)} ${cy.toFixed(3)}) rotate(${deg.toFixed(4)}) scale(${effectiveZoom.toFixed(5)}) translate(${(-effectiveX).toFixed(3)} ${(-effectiveY).toFixed(3)})`;

    return {
      depth,
      parallaxX: px,
      parallaxY: py,
      effectiveX,
      effectiveY,
      effectiveZoom,
      effectiveRotation,
      centerX: cx,
      centerY: cy,
      matrix: [a, b, c, d, e, f],
      svgTransform,
    };
  }

  /**
   * Apply the virtual camera + multi-plane parallax transform onto a Canvas2D context.
   * Caller is responsible for `ctx.save()` / `ctx.restore()` around layer rendering.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{
   *   depth?: number,
   *   parallax?: number | { x?: number, y?: number },
   *   zoomFactor?: number,
   *   rotationFactor?: number
   * }} [layerOptions]
   * @param {number} [t=0]
   * @returns {ReturnType<Camera2D['getLayerTransform']>}
   */
  applyLayerTransform(ctx, layerOptions = {}, t = 0) {
    const tx = this.getLayerTransform(layerOptions, t);
    ctx.translate(tx.centerX, tx.centerY);
    if (tx.effectiveRotation !== 0) {
      ctx.rotate(-tx.effectiveRotation);
    }
    if (tx.effectiveZoom !== 1) {
      ctx.scale(tx.effectiveZoom, tx.effectiveZoom);
    }
    if (tx.effectiveX !== 0 || tx.effectiveY !== 0) {
      ctx.translate(-tx.effectiveX, -tx.effectiveY);
    }
    return tx;
  }

  /**
   * Project a world-space point on a parallax plane into viewport screen pixels.
   * @param {number} wx
   * @param {number} wy
   * @param {number} [t=0]
   * @param {number | object} [depthOrLayer=1]
   * @returns {{ x: number, y: number }}
   */
  worldToScreen(wx, wy, t = 0, depthOrLayer = 1) {
    const layerOpts = typeof depthOrLayer === 'number' ? { depth: depthOrLayer } : depthOrLayer;
    const { matrix } = this.getLayerTransform(layerOpts, t);
    const [a, b, c, d, e, f] = matrix;
    return {
      x: a * wx + c * wy + e,
      y: b * wx + d * wy + f,
    };
  }

  /**
   * Unproject a viewport screen pixel back into world space on a parallax plane.
   * @param {number} sx
   * @param {number} sy
   * @param {number} [t=0]
   * @param {number | object} [depthOrLayer=1]
   * @returns {{ x: number, y: number }}
   */
  screenToWorld(sx, sy, t = 0, depthOrLayer = 1) {
    const layerOpts = typeof depthOrLayer === 'number' ? { depth: depthOrLayer } : depthOrLayer;
    const { effectiveX, effectiveY, effectiveZoom, effectiveRotation, centerX, centerY } =
      this.getLayerTransform(layerOpts, t);
    const dx = sx - centerX;
    const dy = sy - centerY;
    const cos = Math.cos(effectiveRotation);
    const sin = Math.sin(effectiveRotation);
    const rx = (dx * cos - dy * sin) / effectiveZoom;
    const ry = (dx * sin + dy * cos) / effectiveZoom;
    return {
      x: rx + effectiveX,
      y: ry + effectiveY,
    };
  }

  /**
   * Compute a camera framing target (`{ x, y, zoom }`) that fits a world-space rectangle inside the viewport.
   * @param {{ x: number, y: number, width: number, height: number }} rect
   * @param {{ padding?: number, maxZoom?: number, minZoom?: number }} [options]
   * @returns {{ x: number, y: number, zoom: number }}
   */
  focusOn(rect, options = {}) {
    const padding = options.padding ?? 0.15;
    const minZoom = options.minZoom ?? 0.1;
    const maxZoom = options.maxZoom ?? 8;
    const safeW = this.width * (1 - padding * 2);
    const safeH = this.height * (1 - padding * 2);
    const zx = safeW / Math.max(1, rect.width);
    const zy = safeH / Math.max(1, rect.height);
    const zoom = clamp(Math.min(zx, zy), minZoom, maxZoom);
    return {
      x: rect.x + rect.width * 0.5,
      y: rect.y + rect.height * 0.5,
      zoom,
    };
  }

  /**
   * Return safe-area rectangles and rule-of-thirds intersections for this camera's viewport.
   * @returns {ReturnType<typeof getSafeAreas>}
   */
  getSafeAreas() {
    return getSafeAreas({
      width: this.width,
      height: this.height,
      aspect: this.aspect,
    });
  }

  /**
   * Draw rule-of-thirds and safe-area guides onto a Canvas2D context for layout debugging / QA.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ showThirds?: boolean, showSafeAreas?: boolean }} [options]
   */
  drawGuides(ctx, options = {}) {
    const { showThirds = true, showSafeAreas = true } = options;
    const guides = this.getSafeAreas();

    ctx.save();
    if (showThirds) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      for (const x of guides.ruleOfThirds.verticalLines) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, guides.height);
        ctx.stroke();
      }
      for (const y of guides.ruleOfThirds.horizontalLines) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(guides.width, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255, 214, 102, 0.85)';
      for (const pt of guides.ruleOfThirds.intersections) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (showSafeAreas) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.strokeRect(
        guides.actionSafe.x,
        guides.actionSafe.y,
        guides.actionSafe.width,
        guides.actionSafe.height,
      );
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
      ctx.strokeRect(
        guides.titleSafe.x,
        guides.titleSafe.y,
        guides.titleSafe.width,
        guides.titleSafe.height,
      );
      if (guides.aspect === '9:16') {
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.75)';
        ctx.strokeRect(
          guides.socialSafe.x,
          guides.socialSafe.y,
          guides.socialSafe.width,
          guides.socialSafe.height,
        );
      }
    }
    ctx.restore();
  }
}
