/**
 * @module lottie
 * Procedural Lottie JSON v5.7+ builder (`createLottie`, `addShapeLayer`, `addPulseRing`,
 * `addWaveformBars`, `exportLottieJson`) producing standard Bodymovin/Lottie JSON
 * compatible with `@remotion/lottie`, `lottie-web`, and `@napi-rs/canvas` `LottieAnimation`.
 */

import { clamp } from './motion.mjs';

/**
 * Convert CSS hex / rgb(a) / array color into normalized Lottie `[r, g, b, a]` in `[0, 1]`.
 * @param {string | number[]} [color='#38BDF8']
 * @returns {[number, number, number, number]}
 */
export function parseLottieColor(color = '#38BDF8') {
  if (Array.isArray(color)) {
    const scale = color.some((c) => c > 1) ? 255 : 1;
    return [
      clamp((color[0] ?? 0) / scale, 0, 1),
      clamp((color[1] ?? 0) / scale, 0, 1),
      clamp((color[2] ?? 0) / scale, 0, 1),
      clamp(color[3] ?? 1, 0, 1),
    ];
  }

  if (typeof color === 'string') {
    const s = color.trim();
    if (s.startsWith('#')) {
      const hex = s.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        const r = parseInt(hex[0] + hex[0], 16) / 255;
        const g = parseInt(hex[1] + hex[1], 16) / 255;
        const b = parseInt(hex[2] + hex[2], 16) / 255;
        const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
        return [r, g, b, a];
      }
      if (hex.length === 6 || hex.length === 8) {
        const r = parseInt(hex.slice(0, 2), 16) / 255;
        const g = parseInt(hex.slice(2, 4), 16) / 255;
        const b = parseInt(hex.slice(4, 6), 16) / 255;
        const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
        return [r, g, b, a];
      }
    }
    const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (m) {
      return [
        clamp(Number(m[1]) / 255, 0, 1),
        clamp(Number(m[2]) / 255, 0, 1),
        clamp(Number(m[3]) / 255, 0, 1),
        clamp(m[4] !== undefined ? Number(m[4]) : 1, 0, 1),
      ];
    }
  }
  return [0.22, 0.74, 0.97, 1];
}

function toHexColor(color) {
  const [r, g, b] = parseLottieColor(color);
  const byte = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/**
 * Create a static Lottie property (`{ a: 0, k: value }`).
 * @param {any} value
 */
export function lottieStatic(value) {
  return { a: 0, k: value };
}

/**
 * Create a keyframed Lottie property (`{ a: 1, k: [...] }`) compatible with Lottie v5.7+.
 * Accepts `[{ t, value, easing?: [ox, oy, ix, iy], hold?: boolean }]`.
 * @param {Array<{ t: number, value: number | number[], easing?: [number, number, number, number], hold?: boolean }>} keyframes
 * @param {{ spatial?: boolean }} [options]
 */
export function lottieAnimated(keyframes, options = {}) {
  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    throw new Error('lottieAnimated requires at least one keyframe');
  }
  if (keyframes.length === 1) {
    return lottieStatic(keyframes[0].value);
  }

  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  const isSpatial = options.spatial === true;

  const k = sorted.map((kf, idx) => {
    const valArr = Array.isArray(kf.value) ? kf.value : [kf.value];
    if (idx === sorted.length - 1) {
      return { t: kf.t, s: valArr };
    }
    if (kf.hold) {
      return { t: kf.t, s: valArr, h: 1 };
    }
    const [ox, oy, ix, iy] = kf.easing ?? [0.42, 0, 0.58, 1];
    if (isSpatial) {
      return {
        t: kf.t,
        s: valArr,
        o: { x: ox, y: oy },
        i: { x: ix, y: iy },
        to: [0, 0, 0],
        ti: [0, 0, 0],
      };
    }
    return {
      t: kf.t,
      s: valArr,
      o: { x: valArr.map(() => ox), y: valArr.map(() => oy) },
      i: { x: valArr.map(() => ix), y: valArr.map(() => iy) },
    };
  });

  return { a: 1, k };
}

function buildProp(valOrKeyframes, defaultVal, options = {}) {
  if (
    valOrKeyframes &&
    typeof valOrKeyframes === 'object' &&
    !Array.isArray(valOrKeyframes) &&
    'a' in valOrKeyframes &&
    'k' in valOrKeyframes
  ) {
    return valOrKeyframes;
  }
  if (
    Array.isArray(valOrKeyframes) &&
    valOrKeyframes.length > 0 &&
    typeof valOrKeyframes[0] === 'object' &&
    valOrKeyframes[0] !== null &&
    't' in valOrKeyframes[0]
  ) {
    return lottieAnimated(valOrKeyframes, options);
  }
  return lottieStatic(valOrKeyframes !== undefined ? valOrKeyframes : defaultVal);
}

function makeTransform(opts = {}, defaults = {}) {
  const posDefault = defaults.position ?? [0, 0, 0];
  const anchorDefault = defaults.anchor ?? [0, 0, 0];
  const scaleDefault = defaults.scale ?? [100, 100, 100];
  return {
    o: buildProp(opts.opacity, defaults.opacity ?? 100),
    r: buildProp(opts.rotation, defaults.rotation ?? 0),
    p: buildProp(opts.position, posDefault, { spatial: true }),
    a: buildProp(opts.anchor, anchorDefault, { spatial: true }),
    s: buildProp(opts.scale, scaleDefault),
  };
}

function makeGroupTransform(opts = {}) {
  return {
    ty: 'tr',
    p: buildProp(opts.position, [0, 0]),
    a: buildProp(opts.anchor, [0, 0]),
    s: buildProp(opts.scale, [100, 100]),
    r: buildProp(opts.rotation, 0),
    o: buildProp(opts.opacity, 100),
    sk: lottieStatic(0),
    sa: lottieStatic(0),
    nm: 'Transform',
  };
}

function buildShapeItem(item, index = 1) {
  const type = item.type ?? item.ty;
  if (type === 'ellipse' || type === 'el') {
    return {
      d: 1,
      ty: 'el',
      s: buildProp(item.size, [100, 100]),
      p: buildProp(item.position, [0, 0]),
      nm: item.name ?? `Ellipse ${index}`,
    };
  }
  if (type === 'rect' || type === 'rc') {
    return {
      d: 1,
      ty: 'rc',
      s: buildProp(item.size, [100, 100]),
      p: buildProp(item.position, [0, 0]),
      r: buildProp(item.roundness ?? item.radius, 0),
      nm: item.name ?? `Rect ${index}`,
    };
  }
  if (type === 'star' || type === 'poly' || type === 'sr') {
    return {
      ty: 'sr',
      sy: type === 'poly' || item.polygon ? 2 : 1,
      d: 1,
      pt: buildProp(item.points, 5),
      p: buildProp(item.position, [0, 0]),
      r: buildProp(item.rotation, 0),
      ir: buildProp(item.innerRadius, 24),
      is: buildProp(item.innerRoundness, 0),
      or: buildProp(item.outerRadius, 50),
      os: buildProp(item.outerRoundness, 0),
      nm: item.name ?? `Polystar ${index}`,
    };
  }
  if (type === 'path' || type === 'sh') {
    const shapeVal = item.path ?? {
      c: item.closed !== false,
      v: item.vertices ?? [[0, -30], [30, 30], [-30, 30]],
      i: item.inTangents ?? (item.vertices ?? [[0, 0], [0, 0], [0, 0]]).map(() => [0, 0]),
      o: item.outTangents ?? (item.vertices ?? [[0, 0], [0, 0], [0, 0]]).map(() => [0, 0]),
    };
    return {
      d: 1,
      ty: 'sh',
      ks: buildProp(shapeVal, shapeVal),
      nm: item.name ?? `Path ${index}`,
    };
  }
  if (type === 'fill' || type === 'fl') {
    return {
      ty: 'fl',
      c: buildProp(item.color ? parseLottieColor(item.color) : undefined, [0.22, 0.74, 0.97, 1]),
      o: buildProp(item.opacity, 100),
      r: 1,
      bm: 0,
      nm: item.name ?? `Fill ${index}`,
    };
  }
  if (type === 'stroke' || type === 'st') {
    return {
      ty: 'st',
      c: buildProp(item.color ? parseLottieColor(item.color) : undefined, [1, 1, 1, 1]),
      o: buildProp(item.opacity, 100),
      w: buildProp(item.width, 4),
      lc: item.lineCap ?? 2,
      lj: item.lineJoin ?? 2,
      ml: 4,
      bm: 0,
      nm: item.name ?? `Stroke ${index}`,
    };
  }
  if (type === 'trim' || type === 'tm') {
    return {
      ty: 'tm',
      s: buildProp(item.start, 0),
      e: buildProp(item.end, 100),
      o: buildProp(item.offset, 0),
      m: item.multiple ?? 1,
      nm: item.name ?? `Trim ${index}`,
    };
  }
  throw new Error(`Unsupported Lottie shape item type: ${String(type)}`);
}

/**
 * Create a base Lottie v5.7+ animation JSON document.
 * @param {{
 *   name?: string,
 *   width?: number,
 *   height?: number,
 *   fps?: number,
 *   inPoint?: number,
 *   durationFrames?: number,
 *   outPoint?: number,
 *   version?: string,
 *   background?: string | null
 * }} [options]
 */
export function createLottie(options = {}) {
  const {
    name = 'emotion-lottie',
    width = 512,
    height = 512,
    fps = 30,
    inPoint = 0,
    durationFrames = 90,
    outPoint = inPoint + durationFrames,
    version = '5.7.4',
    background = null,
  } = options;

  const doc = {
    v: version,
    fr: fps,
    ip: inPoint,
    op: outPoint,
    w: width,
    h: height,
    nm: name,
    ddd: 0,
    assets: [],
    layers: [],
  };

  if (background) {
    doc.layers.push({
      ddd: 0,
      ind: 1,
      ty: 1,
      nm: 'Background',
      sr: 1,
      ks: makeTransform({}, { position: [width * 0.5, height * 0.5, 0], anchor: [width * 0.5, height * 0.5, 0] }),
      ao: 0,
      sw: width,
      sh: height,
      sc: toHexColor(background),
      ip: inPoint,
      op: outPoint,
      st: inPoint,
      bm: 0,
    });
  }

  return doc;
}

/**
 * Add a vector shape layer (`ty: 4`) to a Lottie document.
 * @param {ReturnType<typeof createLottie>} lottie
 * @param {{
 *   name?: string,
 *   inPoint?: number,
 *   outPoint?: number,
 *   position?: any,
 *   anchor?: any,
 *   scale?: any,
 *   rotation?: any,
 *   opacity?: any,
 *   shapes?: Array<object>,
 *   groups?: Array<{ name?: string, items: Array<object>, transform?: object }>,
 *   insertAtTop?: boolean
 * }} [options]
 */
export function addShapeLayer(lottie, options = {}) {
  const ind = lottie.layers.reduce((max, l) => Math.max(max, l.ind ?? 0), 0) + 1;
  const ip = options.inPoint ?? lottie.ip;
  const op = options.outPoint ?? lottie.op;

  const layerShapes = [];
  if (Array.isArray(options.groups)) {
    options.groups.forEach((grp, gIdx) => {
      const items = (grp.items ?? []).map((it, idx) => buildShapeItem(it, idx + 1));
      items.push(makeGroupTransform(grp.transform ?? {}));
      layerShapes.push({
        ty: 'gr',
        it: items,
        nm: grp.name ?? `Group ${gIdx + 1}`,
        np: items.length - 1,
        cix: 2,
        bm: 0,
        ix: gIdx + 1,
      });
    });
  } else if (Array.isArray(options.shapes) && options.shapes.length > 0) {
    const items = options.shapes.map((it, idx) => buildShapeItem(it, idx + 1));
    items.push(makeGroupTransform(options.groupTransform ?? {}));
    layerShapes.push({
      ty: 'gr',
      it: items,
      nm: options.groupName ?? 'Shape Group',
      np: items.length - 1,
      cix: 2,
      bm: 0,
      ix: 1,
    });
  }

  const layer = {
    ddd: 0,
    ind,
    ty: 4,
    nm: options.name ?? `Shape Layer ${ind}`,
    sr: 1,
    ks: makeTransform(
      {
        position: options.position,
        anchor: options.anchor,
        scale: options.scale,
        rotation: options.rotation,
        opacity: options.opacity,
      },
      {
        position: [lottie.w * 0.5, lottie.h * 0.5, 0],
        anchor: [0, 0, 0],
        scale: [100, 100, 100],
        rotation: 0,
        opacity: 100,
      },
    ),
    ao: 0,
    shapes: layerShapes,
    ip,
    op,
    st: ip,
    bm: 0,
  };

  if (options.insertAtTop !== false) {
    // In Lottie, layers[0] renders on top; keep Background at the bottom.
    const bgIdx = lottie.layers.findIndex((l) => l.ty === 1);
    if (bgIdx >= 0) {
      lottie.layers.splice(bgIdx, 0, layer);
    } else {
      lottie.layers.unshift(layer);
    }
  } else {
    lottie.layers.push(layer);
  }

  return layer;
}

/**
 * Add animated concentric pulse ring layer(s) to a Lottie document.
 * @param {ReturnType<typeof createLottie>} lottie
 * @param {{
 *   name?: string,
 *   x?: number,
 *   y?: number,
 *   rings?: number,
 *   minRadius?: number,
 *   maxRadius?: number,
 *   strokeWidth?: number,
 *   color?: string | number[],
 *   cycleFrames?: number,
 *   staggerFrames?: number
 * }} [options]
 */
export function addPulseRing(lottie, options = {}) {
  const {
    name = 'Pulse Ring',
    x = lottie.w * 0.5,
    y = lottie.h * 0.5,
    rings = 3,
    minRadius = 24,
    maxRadius = Math.min(lottie.w, lottie.h) * 0.38,
    strokeWidth = 6,
    color = '#38BDF8',
    cycleFrames = Math.max(18, Math.round((lottie.op - lottie.ip) * 0.5)),
    staggerFrames = Math.max(4, Math.round(cycleFrames / Math.max(1, rings))),
  } = options;

  const added = [];
  for (let r = 0; r < rings; r++) {
    const startFrame = lottie.ip + r * staggerFrames;
    const endFrame = Math.min(lottie.op, startFrame + cycleFrames);
    const midFrame = startFrame + (endFrame - startFrame) * 0.2;
    const startScale = (minRadius / Math.max(1, maxRadius)) * 100;

    const layer = addShapeLayer(lottie, {
      name: `${name} ${r + 1}`,
      inPoint: startFrame,
      outPoint: lottie.op,
      position: [x, y, 0],
      scale: [
        { t: startFrame, value: [startScale, startScale, 100], easing: [0.16, 1, 0.3, 1] },
        { t: endFrame, value: [100, 100, 100] },
      ],
      opacity: [
        { t: startFrame, value: 0 },
        { t: midFrame, value: 95 },
        { t: endFrame, value: 0 },
      ],
      shapes: [
        {
          type: 'ellipse',
          size: [maxRadius * 2, maxRadius * 2],
          position: [0, 0],
        },
        {
          type: 'stroke',
          color,
          width: [
            { t: startFrame, value: strokeWidth },
            { t: endFrame, value: Math.max(1, strokeWidth * 0.35) },
          ],
          opacity: 100,
        },
      ],
    });
    added.push(layer);
  }
  return added;
}

/**
 * Add an animated audio waveform / equalizer bar layer to a Lottie document.
 * @param {ReturnType<typeof createLottie>} lottie
 * @param {{
 *   name?: string,
 *   x?: number,
 *   y?: number,
 *   barCount?: number,
 *   barWidth?: number,
 *   gap?: number,
 *   minHeight?: number,
 *   maxHeight?: number,
 *   roundness?: number,
 *   color?: string | number[],
 *   secondaryColor?: string | number[],
 *   sampleStepFrames?: number,
 *   amplitudes?: number[][] | null
 * }} [options]
 */
export function addWaveformBars(lottie, options = {}) {
  const {
    name = 'Waveform Bars',
    x = lottie.w * 0.5,
    y = lottie.h * 0.5,
    barCount = 9,
    barWidth = 14,
    gap = 10,
    minHeight = 16,
    maxHeight = 120,
    roundness = 7,
    color = '#38BDF8',
    secondaryColor = '#818CF8',
    sampleStepFrames = 5,
    amplitudes = null,
  } = options;

  const totalSpan = barCount * barWidth + (barCount - 1) * gap;
  const startX = -totalSpan * 0.5 + barWidth * 0.5;
  const groups = [];

  for (let i = 0; i < barCount; i++) {
    const bx = startX + i * (barWidth + gap);
    const sizeKeyframes = [];

    if (Array.isArray(amplitudes) && amplitudes.length > 0) {
      amplitudes.forEach((frameAmps, stepIdx) => {
        const t = Math.min(lottie.op, lottie.ip + stepIdx * sampleStepFrames);
        const amp = clamp(frameAmps[i % frameAmps.length] ?? 0.3, 0, 1);
        const h = minHeight + (maxHeight - minHeight) * amp;
        sizeKeyframes.push({ t, value: [barWidth, h], easing: [0.4, 0, 0.2, 1] });
      });
    } else {
      for (let t = lottie.ip; t <= lottie.op; t += sampleStepFrames) {
        const phase = (t - lottie.ip) * 0.28 + i * 0.72;
        const centerBias = 1 - Math.abs(i - (barCount - 1) * 0.5) / Math.max(1, barCount * 0.65);
        const wave = 0.5 + 0.5 * Math.sin(phase) * Math.cos(phase * 0.43 + i);
        const h = minHeight + (maxHeight - minHeight) * clamp(wave * (0.45 + 0.55 * centerBias), 0.08, 1);
        sizeKeyframes.push({ t, value: [barWidth, h], easing: [0.4, 0, 0.2, 1] });
      }
      if (sizeKeyframes[sizeKeyframes.length - 1]?.t < lottie.op) {
        sizeKeyframes.push({ t: lottie.op, value: [barWidth, minHeight] });
      }
    }

    const barColor = i % 2 === 0 ? color : secondaryColor;
    groups.push({
      name: `Bar ${i + 1}`,
      items: [
        {
          type: 'rect',
          size: sizeKeyframes,
          position: [bx, 0],
          roundness,
        },
        {
          type: 'fill',
          color: barColor,
          opacity: 100,
        },
      ],
    });
  }

  return addShapeLayer(lottie, {
    name,
    position: [x, y, 0],
    groups,
  });
}

/**
 * Validate core structural requirements of a Lottie JSON v5.7+ document.
 * @param {object} lottie
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateLottie(lottie) {
  const errors = [];
  if (!lottie || typeof lottie !== 'object') {
    return { valid: false, errors: ['Lottie document must be an object'] };
  }
  if (typeof lottie.v !== 'string' || !lottie.v) errors.push('Missing version string `v`');
  if (typeof lottie.fr !== 'number' || lottie.fr <= 0) errors.push('Invalid frame rate `fr`');
  if (typeof lottie.ip !== 'number') errors.push('Missing in-point `ip`');
  if (typeof lottie.op !== 'number' || lottie.op <= lottie.ip) errors.push('Invalid out-point `op`');
  if (typeof lottie.w !== 'number' || lottie.w <= 0) errors.push('Invalid width `w`');
  if (typeof lottie.h !== 'number' || lottie.h <= 0) errors.push('Invalid height `h`');
  if (!Array.isArray(lottie.layers)) errors.push('Missing `layers` array');
  else {
    for (const [idx, layer] of lottie.layers.entries()) {
      if (typeof layer.ty !== 'number') errors.push(`Layer ${idx} missing numeric \`ty\``);
      if (!layer.ks || typeof layer.ks !== 'object') errors.push(`Layer ${idx} missing \`ks\` transform`);
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Validate and serialize a Lottie document into JSON text playable in `@remotion/lottie` and `lottie-web`.
 * @param {ReturnType<typeof createLottie>} lottie
 * @param {{ pretty?: boolean, validate?: boolean }} [options]
 * @returns {string}
 */
export function exportLottieJson(lottie, options = {}) {
  const { pretty = false, validate = true } = options;
  if (validate) {
    const check = validateLottie(lottie);
    if (!check.valid) {
      throw new Error(`Invalid Lottie JSON: ${check.errors.join('; ')}`);
    }
  }
  return JSON.stringify(lottie, null, pretty ? 2 : 0);
}
