/**
 * @module motion
 * Pure JavaScript easing curves, cubic-bezier solver, analytical spring physics,
 * volume-preserving squash-and-stretch, keyframe interpolation, and stagger helpers.
 */

/**
 * Clamp a numeric value to `[min, max]`.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  if (min > max) {
    throw new RangeError(`clamp min (${min}) cannot exceed max (${max})`);
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Linearly interpolate between `a` and `b` at normalized factor `t`.
 * @param {number} a
 * @param {number} b
 * @param {number} t
 * @returns {number}
 */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Compute normalized interpolation factor of `value` within `[a, b]`.
 * @param {number} a
 * @param {number} b
 * @param {number} value
 * @returns {number}
 */
export function invLerp(a, b, value) {
  if (a === b) return 0;
  return (value - a) / (b - a);
}

/**
 * Linear easing (identity on `[0, 1]`).
 * @param {number} t
 * @returns {number}
 */
export function linear(t) {
  return clamp(t, 0, 1);
}

/**
 * Quadratic ease-in.
 * @param {number} t
 * @returns {number}
 */
export function easeInQuad(t) {
  const x = clamp(t, 0, 1);
  return x * x;
}

/**
 * Quadratic ease-out.
 * @param {number} t
 * @returns {number}
 */
export function easeOutQuad(t) {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) * (1 - x);
}

/**
 * Quadratic ease-in-out.
 * @param {number} t
 * @returns {number}
 */
export function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/**
 * Cubic ease-in.
 * @param {number} t
 * @returns {number}
 */
export function easeInCubic(t) {
  const x = clamp(t, 0, 1);
  return x * x * x;
}

/**
 * Cubic ease-out.
 * @param {number} t
 * @returns {number}
 */
export function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/**
 * Cubic ease-in-out.
 * @param {number} t
 * @returns {number}
 */
export function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Quartic ease-in.
 * @param {number} t
 * @returns {number}
 */
export function easeInQuart(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * x;
}

/**
 * Quartic ease-out.
 * @param {number} t
 * @returns {number}
 */
export function easeOutQuart(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 4);
}

/**
 * Quartic ease-in-out.
 * @param {number} t
 * @returns {number}
 */
export function easeInOutQuart(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

/**
 * Back ease-in (slight anticipation pullback before accelerating).
 * @param {number} t
 * @returns {number}
 */
export function easeInBack(t) {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return c3 * x * x * x - c1 * x * x;
}

/**
 * Back ease-out (overshoots target slightly before settling).
 * @param {number} t
 * @returns {number}
 */
export function easeOutBack(t) {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Back ease-in-out.
 * @param {number} t
 * @returns {number}
 */
export function easeInOutBack(t) {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c2 = c1 * 1.525;
  return x < 0.5
    ? (Math.pow(2 * x, 2) * ((c2 + 1) * 2 * x - c2)) / 2
    : (Math.pow(2 * x - 2, 2) * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2;
}

/**
 * Elastic ease-in.
 * @param {number} t
 * @returns {number}
 */
export function easeInElastic(t) {
  const x = clamp(t, 0, 1);
  if (x === 0 || x === 1) return x;
  const c4 = (2 * Math.PI) / 3;
  return -Math.pow(2, 10 * x - 10) * Math.sin((x * 10 - 10.75) * c4);
}

/**
 * Elastic ease-out (springy damped oscillation at target).
 * @param {number} t
 * @returns {number}
 */
export function easeOutElastic(t) {
  const x = clamp(t, 0, 1);
  if (x === 0 || x === 1) return x;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
}

/**
 * Elastic ease-in-out.
 * @param {number} t
 * @returns {number}
 */
export function easeInOutElastic(t) {
  const x = clamp(t, 0, 1);
  if (x === 0 || x === 1) return x;
  const c5 = (2 * Math.PI) / 4.5;
  return x < 0.5
    ? -(Math.pow(2, 20 * x - 10) * Math.sin((20 * x - 11.125) * c5)) / 2
    : (Math.pow(2, -20 * x + 10) * Math.sin((20 * x - 11.125) * c5)) / 2 + 1;
}

/**
 * Bounce ease-out.
 * @param {number} t
 * @returns {number}
 */
export function easeOutBounce(t) {
  let x = clamp(t, 0, 1);
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) {
    return n1 * x * x;
  }
  if (x < 2 / d1) {
    x -= 1.5 / d1;
    return n1 * x * x + 0.75;
  }
  if (x < 2.5 / d1) {
    x -= 2.25 / d1;
    return n1 * x * x + 0.9375;
  }
  x -= 2.625 / d1;
  return n1 * x * x + 0.984375;
}

/**
 * Bounce ease-in.
 * @param {number} t
 * @returns {number}
 */
export function easeInBounce(t) {
  return 1 - easeOutBounce(1 - clamp(t, 0, 1));
}

/**
 * Bounce ease-in-out.
 * @param {number} t
 * @returns {number}
 */
export function easeInOutBounce(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5
    ? (1 - easeOutBounce(1 - 2 * x)) / 2
    : (1 + easeOutBounce(2 * x - 1)) / 2;
}

/**
 * Create a CSS-compatible cubic-bezier easing function solved via Newton-Raphson
 * with bisection fallback for guaranteed monotonic precision.
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @returns {(t: number) => number}
 */
export function cubicBezier(x1, y1, x2, y2) {
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
    throw new RangeError('cubicBezier x control points must lie within [0, 1]');
  }
  if (x1 === y1 && x2 === y2) {
    return linear;
  }

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u) => ((ay * u + by) * u + cy) * u;
  const sampleDX = (u) => (3 * ax * u + 2 * bx) * u + cx;

  const solveCurveX = (x) => {
    let u = x;
    for (let i = 0; i < 8; i++) {
      const err = sampleX(u) - x;
      if (Math.abs(err) < 1e-7) return u;
      const dx = sampleDX(u);
      if (Math.abs(dx) < 1e-6) break;
      u -= err / dx;
    }

    // Bisection fallback ensures convergence even near flat tangents.
    let lo = 0;
    let hi = 1;
    u = clamp(x, 0, 1);
    for (let i = 0; i < 24; i++) {
      const xEst = sampleX(u);
      if (Math.abs(xEst - x) < 1e-7) return u;
      if (x > xEst) lo = u;
      else hi = u;
      u = (lo + hi) * 0.5;
    }
    return u;
  };

  return (t) => {
    const x = clamp(t, 0, 1);
    if (x === 0) return 0;
    if (x === 1) return 1;
    return sampleY(solveCurveX(x));
  };
}

/**
 * Registry of built-in easing functions.
 * @type {Record<string, (t: number) => number>}
 */
export const EASINGS = Object.freeze({
  linear,
  easeInQuad,
  easeOutQuad,
  easeInOutQuad,
  easeInCubic,
  easeOutCubic,
  easeInOutCubic,
  easeInQuart,
  easeOutQuart,
  easeInOutQuart,
  easeInBack,
  easeOutBack,
  easeInOutBack,
  easeInElastic,
  easeOutElastic,
  easeInOutElastic,
  easeInBounce,
  easeOutBounce,
  easeInOutBounce,
  easeStandard: cubicBezier(0.2, 0.0, 0.0, 1.0),
  easeEmphasized: cubicBezier(0.2, 0.0, 0.0, 1.0),
  easeSnappy: cubicBezier(0.16, 1.0, 0.3, 1.0),
});

/**
 * Resolve an easing function by name, function reference, or `[x1, y1, x2, y2]` tuple.
 * @param {string | ((t: number) => number) | [number, number, number, number] | undefined} easing
 * @returns {(t: number) => number}
 */
export function resolveEasing(easing) {
  if (!easing) return linear;
  if (typeof easing === 'function') return easing;
  if (Array.isArray(easing) && easing.length === 4) {
    return cubicBezier(easing[0], easing[1], easing[2], easing[3]);
  }
  if (typeof easing === 'string' && easing in EASINGS) {
    return EASINGS[easing];
  }
  throw new Error(`Unknown easing: ${String(easing)}`);
}

/**
 * Remap a value from `[inMin, inMax]` to `[outMin, outMax]` with optional easing and extrapolation.
 * @param {number} value
 * @param {number} inMin
 * @param {number} inMax
 * @param {number} outMin
 * @param {number} outMax
 * @param {{
 *   easing?: string | ((t: number) => number) | [number, number, number, number],
 *   extrapolateLeft?: 'clamp' | 'extend' | 'identity',
 *   extrapolateRight?: 'clamp' | 'extend' | 'identity'
 * }} [options]
 * @returns {number}
 */
export function remap(value, inMin, inMax, outMin, outMax, options = {}) {
  const {
    easing = linear,
    extrapolateLeft = 'clamp',
    extrapolateRight = 'clamp',
  } = options;

  if (value < inMin) {
    if (extrapolateLeft === 'identity') return value;
    if (extrapolateLeft === 'clamp') return outMin;
  }
  if (value > inMax) {
    if (extrapolateRight === 'identity') return value;
    if (extrapolateRight === 'clamp') return outMax;
  }

  const rawT = invLerp(inMin, inMax, value);
  if (rawT >= 0 && rawT <= 1) {
    const easeFn = resolveEasing(easing);
    return lerp(outMin, outMax, easeFn(rawT));
  }
  return lerp(outMin, outMax, rawT);
}

/**
 * Evaluate a list of `{ t, value, easing?, hold? }` keyframes at time/frame `t`.
 * @param {Array<{ t: number, value: number, easing?: string | ((t: number) => number) | [number, number, number, number], hold?: boolean }>} keyframes
 * @param {number} t
 * @param {string | ((t: number) => number) | [number, number, number, number]} [defaultEasing]
 * @returns {number}
 */
export function interpolateKeyframes(keyframes, t, defaultEasing = easeInOutCubic) {
  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    throw new Error('interpolateKeyframes requires at least one keyframe');
  }
  if (keyframes.length === 1) return keyframes[0].value;

  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) return sorted[0].value;
  if (t >= sorted[sorted.length - 1].t) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (t >= k0.t && t <= k1.t) {
      if (k0.hold || k0.t === k1.t) return k0.value;
      const u = (t - k0.t) / (k1.t - k0.t);
      const easeFn = resolveEasing(k1.easing ?? k0.easing ?? defaultEasing);
      return lerp(k0.value, k1.value, easeFn(u));
    }
  }
  return sorted[sorted.length - 1].value;
}

/**
 * Common physical spring parameter presets.
 */
export const SPRING_PRESETS = Object.freeze({
  snappy: { stiffness: 280, damping: 24, mass: 1 },
  bouncy: { stiffness: 200, damping: 12, mass: 1 },
  gentle: { stiffness: 120, damping: 20, mass: 1 },
  stiff: { stiffness: 380, damping: 32, mass: 1 },
  wobbly: { stiffness: 180, damping: 8, mass: 1 },
  noWobble: { stiffness: 200, damping: 28.28427, mass: 1 },
});

/**
 * Evaluate analytical spring displacement `d(t) = y(t) - to` and velocity `d'(t)` at `t` seconds.
 */
function evalSpringAnalytical(t, d0, v0, stiffness, damping, mass) {
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));

  if (zeta < 1 - 1e-6) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega0 * t);
    const A = d0;
    const B = (v0 + zeta * omega0 * d0) / omegaD;
    const cosT = Math.cos(omegaD * t);
    const sinT = Math.sin(omegaD * t);
    const d = decay * (A * cosT + B * sinT);
    const v =
      decay *
      ((-zeta * omega0 * A + omegaD * B) * cosT +
        (-zeta * omega0 * B - omegaD * A) * sinT);
    return { d, v };
  }

  if (Math.abs(zeta - 1) <= 1e-6) {
    const decay = Math.exp(-omega0 * t);
    const A = d0;
    const B = v0 + omega0 * d0;
    const d = decay * (A + B * t);
    const v = decay * (B - omega0 * (A + B * t));
    return { d, v };
  }

  const s = omega0 * Math.sqrt(zeta * zeta - 1);
  const r1 = -omega0 * zeta + s;
  const r2 = -omega0 * zeta - s;
  const c1 = (v0 - r2 * d0) / (r1 - r2);
  const c2 = d0 - c1;
  const e1 = Math.exp(r1 * t);
  const e2 = Math.exp(r2 * t);
  const d = c1 * e1 + c2 * e2;
  const v = c1 * r1 * e1 + c2 * r2 * e2;
  return { d, v };
}

/**
 * Estimate the settling duration (in frames) for a spring configuration.
 * @param {{
 *   fps?: number,
 *   from?: number,
 *   to?: number,
 *   stiffness?: number,
 *   damping?: number,
 *   mass?: number,
 *   velocity?: number,
 *   restDisplacementThreshold?: number,
 *   restSpeedThreshold?: number
 * }} [options]
 * @returns {number}
 */
export function springDuration(options = {}) {
  const {
    fps = 30,
    from = 0,
    to = 1,
    stiffness = 170,
    damping = 26,
    mass = 1,
    velocity = 0,
    restDisplacementThreshold = 0.001,
    restSpeedThreshold = 0.001,
  } = options;

  if (damping <= 0) return fps * 10;
  const d0 = from - to;
  const maxFrames = Math.max(1, Math.ceil(fps * 15));
  for (let f = 1; f <= maxFrames; f++) {
    const { d, v } = evalSpringAnalytical(f / fps, d0, velocity, stiffness, damping, mass);
    if (Math.abs(d) <= restDisplacementThreshold && Math.abs(v) <= restSpeedThreshold) {
      return f;
    }
  }
  return maxFrames;
}

/**
 * Evaluate analytical damped harmonic oscillator spring physics at a given frame.
 * @param {{
 *   frame: number,
 *   fps?: number,
 *   from?: number,
 *   to?: number,
 *   stiffness?: number,
 *   damping?: number,
 *   mass?: number,
 *   velocity?: number,
 *   overshootClamping?: boolean,
 *   restDisplacementThreshold?: number,
 *   restSpeedThreshold?: number,
 *   durationInFrames?: number | null
 * }} params
 * @returns {number}
 */
export function spring({
  frame = 0,
  fps = 30,
  from = 0,
  to = 1,
  stiffness = 170,
  damping = 26,
  mass = 1,
  velocity = 0,
  overshootClamping = false,
  restDisplacementThreshold = 0.001,
  restSpeedThreshold = 0.001,
  durationInFrames = null,
}) {
  if (fps <= 0) throw new RangeError('spring fps must be > 0');
  if (mass <= 0) throw new RangeError('spring mass must be > 0');
  if (stiffness <= 0) throw new RangeError('spring stiffness must be > 0');
  if (damping < 0) throw new RangeError('spring damping must be >= 0');

  if (frame <= 0) return from;
  if (from === to && velocity === 0) return to;

  let t = frame / fps;
  if (durationInFrames != null && durationInFrames > 0) {
    if (frame >= durationInFrames) return to;
    const settleFrames = springDuration({
      fps,
      from,
      to,
      stiffness,
      damping,
      mass,
      velocity,
      restDisplacementThreshold,
      restSpeedThreshold,
    });
    t = (frame / durationInFrames) * (settleFrames / fps);
  }

  const d0 = from - to;
  const { d, v } = evalSpringAnalytical(t, d0, velocity, stiffness, damping, mass);

  if (
    damping > 0 &&
    Math.abs(d) <= restDisplacementThreshold &&
    Math.abs(v) <= restSpeedThreshold
  ) {
    return to;
  }

  let value = to + d;
  if (overshootClamping) {
    const minVal = Math.min(from, to);
    const maxVal = Math.max(from, to);
    value = clamp(value, minVal, maxVal);
  }
  return value;
}

/**
 * Compute volume-preserving 2D squash-and-stretch scales (`scaleX * scaleY === 1` when `preserveVolume` is true).
 * Positive `amount` (or positive `velocity`) stretches along `axis` and compresses orthogonally;
 * negative `amount` squashes along `axis` and widens orthogonally.
 * @param {{
 *   velocity?: number,
 *   amount?: number | null,
 *   maxStretch?: number,
 *   minScale?: number,
 *   axis?: 'x' | 'y',
 *   sensitivity?: number,
 *   preserveVolume?: boolean
 * }} [options]
 * @returns {{ scaleX: number, scaleY: number, stretch: number, areaRatio: number }}
 */
export function squashAndStretch(options = {}) {
  const {
    velocity = 0,
    amount = null,
    maxStretch = 0.35,
    minScale = 0.65,
    axis = 'y',
    sensitivity = 0.02,
    preserveVolume = true,
  } = options;

  const stretch =
    amount !== null && amount !== undefined
      ? clamp(amount, minScale - 1, maxStretch)
      : Math.tanh(velocity * sensitivity) * maxStretch;

  const primary = clamp(1 + stretch, minScale, 1 + maxStretch);
  const secondary = preserveVolume ? 1 / primary : 1;

  const scaleX = axis === 'x' ? primary : secondary;
  const scaleY = axis === 'y' ? primary : secondary;

  return {
    scaleX,
    scaleY,
    stretch: primary - 1,
    areaRatio: scaleX * scaleY,
  };
}

/**
 * Compute an impact squash-and-stretch curve around an `impactFrame` contact moment.
 * @param {{
 *   frame: number,
 *   impactFrame: number,
 *   intensity?: number,
 *   recoveryFrames?: number,
 *   axis?: 'x' | 'y'
 * }} params
 * @returns {{ scaleX: number, scaleY: number, stretch: number, areaRatio: number }}
 */
export function impactSquash({
  frame,
  impactFrame,
  intensity = 0.28,
  recoveryFrames = 14,
  axis = 'y',
}) {
  const dt = frame - impactFrame;
  if (dt < 0 || dt > recoveryFrames) {
    return squashAndStretch({ amount: 0, axis });
  }
  const u = dt / Math.max(1, recoveryFrames);
  // Instant compression at contact followed by damped rebound oscillation.
  const wave = -Math.cos(u * Math.PI * 1.5) * Math.exp(-3.2 * u);
  return squashAndStretch({ amount: wave * intensity, axis });
}

/**
 * Compute staggered timing progress for an element at `index` out of `count`.
 * @param {{
 *   index: number,
 *   count: number,
 *   frame?: number,
 *   stepFrames?: number,
 *   durationFrames?: number,
 *   from?: 'start' | 'end' | 'center' | 'edges' | number,
 *   easing?: string | ((t: number) => number) | [number, number, number, number]
 * }} params
 * @returns {{
 *   index: number,
 *   delayFrames: number,
 *   localFrame: number,
 *   progress: number,
 *   eased: number,
 *   active: boolean,
 *   finished: boolean
 * }}
 */
export function stagger({
  index,
  count,
  frame = 0,
  stepFrames = 3,
  durationFrames = 15,
  from = 'start',
  easing = easeOutCubic,
}) {
  if (count <= 0) throw new RangeError('stagger count must be > 0');
  if (index < 0 || index >= count) {
    throw new RangeError(`stagger index (${index}) out of bounds [0, ${count - 1}]`);
  }

  let rank;
  if (typeof from === 'number') {
    rank = Math.abs(index - from);
  } else if (from === 'end') {
    rank = count - 1 - index;
  } else if (from === 'center') {
    const mid = (count - 1) / 2;
    rank = Math.abs(index - mid);
  } else if (from === 'edges') {
    const mid = (count - 1) / 2;
    rank = mid - Math.abs(index - mid);
  } else {
    rank = index;
  }

  const delayFrames = rank * stepFrames;
  const localFrame = frame - delayFrames;
  const safeDuration = Math.max(1e-6, durationFrames);
  const progress = clamp(localFrame / safeDuration, 0, 1);
  const eased = resolveEasing(easing)(progress);

  return {
    index,
    delayFrames,
    localFrame,
    progress,
    eased,
    active: localFrame >= 0 && localFrame < durationFrames,
    finished: progress >= 1,
  };
}

/**
 * Compute staggered animation states for all `count` items at a given `frame`.
 * @param {number} count
 * @param {Omit<Parameters<typeof stagger>[0], 'index' | 'count'>} [options]
 * @returns {Array<ReturnType<typeof stagger>>}
 */
export function staggerValues(count, options = {}) {
  const results = [];
  for (let i = 0; i < count; i++) {
    results.push(stagger({ ...options, index: i, count }));
  }
  return results;
}
