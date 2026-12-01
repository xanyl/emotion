/**
 * @module rig
 * Hierarchical 2D Character Rig (`CharacterRig2D`), analytical 2-bone IK solver (`solveTwoBoneIK`),
 * 9-state Emotion Engine (`EMOTIONS`), Preston Blair viseme shapes (`X, A, B, C, D, E, F, G, H`),
 * and dual Canvas2D + SVG renderers for 3 original preset characters (`nova`, `chalk`, `bit`).
 */

import { clamp, lerp, squashAndStretch } from './motion.mjs';

/**
 * Solve planar 2-bone inverse kinematics analytically via the law of cosines.
 * Safely clamps out-of-reach and inner-deadzone targets without producing `NaN`.
 *
 * @param {{ x: number, y: number }} root
 * @param {{ x: number, y: number }} target
 * @param {number} l1 Length of first bone (e.g. upper arm / thigh)
 * @param {number} l2 Length of second bone (e.g. forearm / shin)
 * @param {{ bendDirection?: 1 | -1, clampReach?: boolean, minReach?: number }} [options]
 * @returns {{
 *   root: { x: number, y: number },
 *   joint: { x: number, y: number },
 *   end: { x: number, y: number },
 *   angle1: number,
 *   angle2: number,
 *   reach: number,
 *   clamped: boolean
 * }}
 */
export function solveTwoBoneIK(root, target, l1, l2, options = {}) {
  if (l1 <= 0 || l2 <= 0) {
    throw new RangeError('solveTwoBoneIK bone lengths l1 and l2 must be > 0');
  }
  const bendDirection = options.bendDirection === -1 ? -1 : 1;
  const clampReach = options.clampReach !== false;
  const minLimit = Math.max(options.minReach ?? 1e-4, Math.abs(l1 - l2) + 1e-4);
  const maxLimit = Math.max(minLimit, l1 + l2 - 1e-4);

  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const baseAngle = rawDist < 1e-6 ? Math.PI * 0.5 : Math.atan2(dy, dx);

  const clamped = rawDist > maxLimit || rawDist < minLimit;
  const reach = clampReach ? clamp(rawDist, minLimit, maxLimit) : rawDist;

  const cosAlpha = clamp(
    (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * Math.max(1e-6, reach)),
    -1,
    1,
  );
  const alpha = Math.acos(cosAlpha);
  const angle1 = baseAngle + bendDirection * alpha;

  const joint = {
    x: root.x + Math.cos(angle1) * l1,
    y: root.y + Math.sin(angle1) * l1,
  };

  const end =
    clamped && clampReach
      ? {
          x: root.x + Math.cos(baseAngle) * reach,
          y: root.y + Math.sin(baseAngle) * reach,
        }
      : { x: target.x, y: target.y };

  const angle2 = Math.atan2(end.y - joint.y, end.x - joint.x);

  return {
    root: { x: root.x, y: root.y },
    joint,
    end,
    angle1,
    angle2,
    reach,
    clamped,
  };
}

/**
 * Nine-emotion facial & posture engine descriptors.
 * All fields are numeric so emotions blend smoothly with `blendEmotions`.
 */
export const EMOTIONS = Object.freeze({
  neutral: Object.freeze({
    browLeftAngle: 0,
    browRightAngle: 0,
    browLeftY: 0,
    browRightY: 0,
    eyeOpenLeft: 1,
    eyeOpenRight: 1,
    pupilScale: 1,
    pupilOffsetX: 0,
    pupilOffsetY: 0,
    mouthSmile: 0.08,
    cheekBlush: 0,
    headTilt: 0,
    postureLean: 0,
    shoulderLift: 0,
    breathRate: 1,
    breathAmp: 2.2,
    blinkRate: 1,
  }),
  happy: Object.freeze({
    browLeftAngle: -0.08,
    browRightAngle: 0.08,
    browLeftY: -3.5,
    browRightY: -3.5,
    eyeOpenLeft: 0.92,
    eyeOpenRight: 0.92,
    pupilScale: 1.08,
    pupilOffsetX: 0,
    pupilOffsetY: -0.5,
    mouthSmile: 0.85,
    cheekBlush: 0.55,
    headTilt: -0.05,
    postureLean: -0.04,
    shoulderLift: -2,
    breathRate: 1.15,
    breathAmp: 2.8,
    blinkRate: 1.1,
  }),
  excited: Object.freeze({
    browLeftAngle: -0.14,
    browRightAngle: 0.14,
    browLeftY: -6.5,
    browRightY: -6.5,
    eyeOpenLeft: 1.2,
    eyeOpenRight: 1.2,
    pupilScale: 1.22,
    pupilOffsetX: 0,
    pupilOffsetY: -1,
    mouthSmile: 1,
    cheekBlush: 0.7,
    headTilt: -0.08,
    postureLean: -0.1,
    shoulderLift: -5.5,
    breathRate: 1.55,
    breathAmp: 4,
    blinkRate: 1.3,
  }),
  sad: Object.freeze({
    browLeftAngle: -0.26,
    browRightAngle: 0.26,
    browLeftY: 2,
    browRightY: 2,
    eyeOpenLeft: 0.68,
    eyeOpenRight: 0.68,
    pupilScale: 0.92,
    pupilOffsetX: 0,
    pupilOffsetY: 2.2,
    mouthSmile: -0.75,
    cheekBlush: 0,
    headTilt: 0.1,
    postureLean: 0.12,
    shoulderLift: 4.5,
    breathRate: 0.72,
    breathAmp: 1.6,
    blinkRate: 0.85,
  }),
  angry: Object.freeze({
    browLeftAngle: 0.34,
    browRightAngle: -0.34,
    browLeftY: 4.5,
    browRightY: 4.5,
    eyeOpenLeft: 0.72,
    eyeOpenRight: 0.72,
    pupilScale: 0.78,
    pupilOffsetX: 0,
    pupilOffsetY: 0.5,
    mouthSmile: -0.82,
    cheekBlush: 0.35,
    headTilt: 0.04,
    postureLean: -0.09,
    shoulderLift: -4,
    breathRate: 1.45,
    breathAmp: 3.4,
    blinkRate: 0.65,
  }),
  surprised: Object.freeze({
    browLeftAngle: -0.1,
    browRightAngle: 0.1,
    browLeftY: -9,
    browRightY: -9,
    eyeOpenLeft: 1.32,
    eyeOpenRight: 1.32,
    pupilScale: 0.74,
    pupilOffsetX: 0,
    pupilOffsetY: 0,
    mouthSmile: 0,
    cheekBlush: 0.15,
    headTilt: -0.06,
    postureLean: 0.08,
    shoulderLift: -6,
    breathRate: 1.3,
    breathAmp: 3.2,
    blinkRate: 0.5,
  }),
  thinking: Object.freeze({
    browLeftAngle: 0.08,
    browRightAngle: 0.18,
    browLeftY: 1,
    browRightY: -4.5,
    eyeOpenLeft: 0.85,
    eyeOpenRight: 0.95,
    pupilScale: 0.96,
    pupilOffsetX: 2.8,
    pupilOffsetY: -2.4,
    mouthSmile: -0.12,
    cheekBlush: 0,
    headTilt: 0.13,
    postureLean: 0.04,
    shoulderLift: 1,
    breathRate: 0.85,
    breathAmp: 1.9,
    blinkRate: 0.8,
  }),
  skeptical: Object.freeze({
    browLeftAngle: 0.18,
    browRightAngle: -0.16,
    browLeftY: 2.5,
    browRightY: -7,
    eyeOpenLeft: 0.64,
    eyeOpenRight: 1.05,
    pupilScale: 0.9,
    pupilOffsetX: 1.8,
    pupilOffsetY: 0,
    mouthSmile: -0.25,
    cheekBlush: 0,
    headTilt: -0.09,
    postureLean: 0.06,
    shoulderLift: -1,
    breathRate: 0.9,
    breathAmp: 2,
    blinkRate: 0.75,
  }),
  worried: Object.freeze({
    browLeftAngle: -0.3,
    browRightAngle: 0.3,
    browLeftY: -2.5,
    browRightY: -2.5,
    eyeOpenLeft: 1.08,
    eyeOpenRight: 1.08,
    pupilScale: 0.84,
    pupilOffsetX: -1.4,
    pupilOffsetY: 1.2,
    mouthSmile: -0.58,
    cheekBlush: 0.1,
    headTilt: 0.08,
    postureLean: 0.09,
    shoulderLift: -4.5,
    breathRate: 1.35,
    breathAmp: 3,
    blinkRate: 1.4,
  }),
});

export const EMOTION_NAMES = Object.freeze(Object.keys(EMOTIONS));

/**
 * Retrieve an emotion pose scaled by `intensity` relative to `neutral`.
 * @param {string} [emotion='neutral']
 * @param {number} [intensity=1]
 */
export function getEmotionPose(emotion = 'neutral', intensity = 1) {
  const base = EMOTIONS.neutral;
  const target = EMOTIONS[emotion] ?? base;
  const k = clamp(intensity, 0, 1.5);
  const out = {};
  for (const key of Object.keys(base)) {
    out[key] = lerp(base[key], target[key], k);
  }
  return out;
}

/**
 * Smoothly blend two named emotions (or emotion pose objects) by factor `t` in `[0, 1]`.
 * @param {string | object} emotionA
 * @param {string | object} emotionB
 * @param {number} t
 */
export function blendEmotions(emotionA, emotionB, t) {
  const a = typeof emotionA === 'string' ? (EMOTIONS[emotionA] ?? EMOTIONS.neutral) : emotionA;
  const b = typeof emotionB === 'string' ? (EMOTIONS[emotionB] ?? EMOTIONS.neutral) : emotionB;
  const u = clamp(t, 0, 1);
  const out = {};
  for (const key of Object.keys(EMOTIONS.neutral)) {
    out[key] = lerp(a[key] ?? EMOTIONS.neutral[key], b[key] ?? EMOTIONS.neutral[key], u);
  }
  return out;
}

/**
 * Compute deterministic blink closure `[0, 1]` (`0` = open, `1` = shut) for a given frame.
 * @param {{
 *   frame: number,
 *   fps?: number,
 *   periodSec?: number,
 *   blinkDurationSec?: number,
 *   seed?: number,
 *   emotion?: string
 * }} params
 * @returns {number}
 */
export function computeBlink({
  frame = 0,
  fps = 30,
  periodSec = 3.4,
  blinkDurationSec = 0.15,
  seed = 101,
  emotion = 'neutral',
}) {
  const emo = EMOTIONS[emotion] ?? EMOTIONS.neutral;
  const effectivePeriod = periodSec / Math.max(0.25, emo.blinkRate);
  const t = Math.max(0, frame) / Math.max(1, fps);
  const cycleIdx = Math.floor(t / effectivePeriod);
  const hash = Math.abs(Math.sin((cycleIdx + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1;
  // Place blink around 55%..85% inside each cycle with deterministic jitter.
  const blinkCenter = (cycleIdx + 0.55 + hash * 0.3) * effectivePeriod;
  const halfDur = blinkDurationSec * 0.5;
  const dist = Math.abs(t - blinkCenter);
  if (dist >= halfDur) return 0;
  const u = 1 - dist / halfDur;
  return Math.sin(u * Math.PI * 0.5);
}

/**
 * Preston Blair mouth viseme library (`X, A, B, C, D, E, F, G, H`).
 */
export const VISEMES = Object.freeze({
  X: Object.freeze({
    code: 'X',
    label: 'Rest / Silence',
    phonemes: ['SIL'],
    widthScale: 0.72,
    heightScale: 0,
    roundness: 0.2,
    open: 0,
    showTeethTop: false,
    showTeethBottom: false,
    showTongue: false,
    lipBite: false,
    pressed: false,
  }),
  A: Object.freeze({
    code: 'A',
    label: 'Closed Bilabial (M, B, P)',
    phonemes: ['M', 'B', 'P'],
    widthScale: 0.82,
    heightScale: 0.08,
    roundness: 0.15,
    open: 0.04,
    showTeethTop: false,
    showTeethBottom: false,
    showTongue: false,
    lipBite: false,
    pressed: true,
  }),
  B: Object.freeze({
    code: 'B',
    label: 'Narrow Consonant (K, S, T, N, D, Z)',
    phonemes: ['K', 'S', 'T', 'N', 'D', 'Z', 'G', 'Y'],
    widthScale: 0.9,
    heightScale: 0.32,
    roundness: 0.35,
    open: 0.3,
    showTeethTop: true,
    showTeethBottom: true,
    showTongue: false,
    lipBite: false,
    pressed: false,
  }),
  C: Object.freeze({
    code: 'C',
    label: 'Open Mid Vowel (E, AE, EH)',
    phonemes: ['E', 'AE', 'EH', 'EY'],
    widthScale: 1.0,
    heightScale: 0.56,
    roundness: 0.48,
    open: 0.56,
    showTeethTop: true,
    showTeethBottom: false,
    showTongue: true,
    lipBite: false,
    pressed: false,
  }),
  D: Object.freeze({
    code: 'D',
    label: 'Wide Open Vowel (AI, AA, AH)',
    phonemes: ['AA', 'AH', 'AI', 'AY', 'AW'],
    widthScale: 0.96,
    heightScale: 1.0,
    roundness: 0.58,
    open: 1.0,
    showTeethTop: true,
    showTeethBottom: true,
    showTongue: true,
    lipBite: false,
    pressed: false,
  }),
  E: Object.freeze({
    code: 'E',
    label: 'Rounded Vowel (O, AO, ER)',
    phonemes: ['O', 'AO', 'OW', 'ER'],
    widthScale: 0.66,
    heightScale: 0.72,
    roundness: 0.88,
    open: 0.68,
    showTeethTop: true,
    showTeethBottom: false,
    showTongue: true,
    lipBite: false,
    pressed: false,
  }),
  F: Object.freeze({
    code: 'F',
    label: 'Tight Pucker (U, OO, W, Q)',
    phonemes: ['UW', 'UH', 'W', 'Q'],
    widthScale: 0.4,
    heightScale: 0.48,
    roundness: 0.98,
    open: 0.42,
    showTeethTop: false,
    showTeethBottom: false,
    showTongue: false,
    lipBite: false,
    pressed: false,
  }),
  G: Object.freeze({
    code: 'G',
    label: 'Labiodental Lip Bite (F, V)',
    phonemes: ['F', 'V'],
    widthScale: 0.88,
    heightScale: 0.3,
    roundness: 0.25,
    open: 0.26,
    showTeethTop: true,
    showTeethBottom: false,
    showTongue: false,
    lipBite: true,
    pressed: false,
  }),
  H: Object.freeze({
    code: 'H',
    label: 'Alveolar / Dental Tongue (L, TH)',
    phonemes: ['L', 'TH', 'DH'],
    widthScale: 0.86,
    heightScale: 0.54,
    roundness: 0.52,
    open: 0.52,
    showTeethTop: true,
    showTeethBottom: false,
    showTongue: true,
    lipBite: false,
    pressed: false,
  }),
});

export const VISEME_CODES = Object.freeze(['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);

/**
 * Compute normalized mouth dimensions and SVG path string for a Preston Blair viseme.
 * @param {string} [viseme='X']
 * @param {{ mouthOpen?: number, smile?: number, maxWidth?: number, maxHeight?: number }} [options]
 */
export function getVisemeGeometry(viseme = 'X', options = {}) {
  const code = String(viseme || 'X').toUpperCase();
  const spec = VISEMES[code] ?? VISEMES.X;
  const mouthOpen = clamp(options.mouthOpen ?? 1, 0, 1.3);
  const smile = clamp(options.smile ?? 0, -1, 1);
  const maxWidth = options.maxWidth ?? 34;
  const maxHeight = options.maxHeight ?? 24;

  const width = maxWidth * spec.widthScale;
  const height = maxHeight * spec.heightScale * (spec.open > 0 ? lerp(0.45, 1, mouthOpen) : 0);
  const cornerLift = -smile * 4.5;
  const hw = width * 0.5;
  const hh = height * 0.5;

  let path;
  if (spec.code === 'X' || height < 1.2) {
    // Closed expressive mouth curve controlled by emotion `smile`.
    const ctrlY = smile * 6;
    path = `M ${(-hw).toFixed(2)} ${cornerLift.toFixed(2)} Q 0 ${ctrlY.toFixed(2)} ${hw.toFixed(2)} ${cornerLift.toFixed(2)}`;
  } else if (spec.pressed) {
    // Pressed M/B/P line with subtle outer lip curve.
    path = `M ${(-hw).toFixed(2)} ${(cornerLift * 0.4).toFixed(2)} Q 0 ${(-1.5).toFixed(2)} ${hw.toFixed(2)} ${(cornerLift * 0.4).toFixed(2)}`;
  } else {
    const r = spec.roundness;
    const topCtrlY = -hh * (0.85 + r * 0.45) + cornerLift * 0.3;
    const botCtrlY = hh * (1.05 + r * 0.4) + cornerLift * 0.25;
    const sideY = cornerLift * 0.35;
    path = [
      `M ${(-hw).toFixed(2)} ${sideY.toFixed(2)}`,
      `Q ${(-hw * 0.45).toFixed(2)} ${topCtrlY.toFixed(2)} 0 ${topCtrlY.toFixed(2)}`,
      `Q ${(hw * 0.45).toFixed(2)} ${topCtrlY.toFixed(2)} ${hw.toFixed(2)} ${sideY.toFixed(2)}`,
      `Q ${(hw * 0.45).toFixed(2)} ${botCtrlY.toFixed(2)} 0 ${botCtrlY.toFixed(2)}`,
      `Q ${(-hw * 0.45).toFixed(2)} ${botCtrlY.toFixed(2)} ${(-hw).toFixed(2)} ${sideY.toFixed(2)} Z`,
    ].join(' ');
  }

  return {
    spec,
    width,
    height,
    hw,
    hh,
    cornerLift,
    isClosed: spec.code === 'X' || spec.pressed || height < 1.2,
    path,
  };
}

/**
 * Three original open-source studio preset characters (`nova`, `chalk`, `bit`).
 */
export const CHARACTER_PRESETS = Object.freeze({
  nova: Object.freeze({
    id: 'nova',
    name: 'Nova',
    style: 'clean-vector',
    proportions: {
      pelvisHeight: 54,
      spineLength: 62,
      neckLength: 14,
      headRadiusX: 44,
      headRadiusY: 46,
      shoulderHalfWidth: 32,
      hipHalfWidth: 18,
      upperArmLength: 42,
      forearmLength: 38,
      thighLength: 44,
      shinLength: 42,
      limbThickness: 12,
    },
    palette: {
      skin: '#FAD3BA',
      skinShadow: '#E7B191',
      hair: '#1E1B4B',
      hairHighlight: '#4338CA',
      primary: '#3B4CCA',
      secondary: '#38BDF8',
      accent: '#FBBF24',
      outline: '#1E1B4B',
      eyeWhite: '#FFFFFF',
      iris: '#2563EB',
      pupil: '#0F172A',
      mouthInterior: '#581C32',
      tongue: '#FB7185',
      teeth: '#F8FAFC',
      blush: '#FDA4AF',
      shoe: '#0F172A',
    },
  }),
  chalk: Object.freeze({
    id: 'chalk',
    name: 'Chalk',
    style: 'sketchbook',
    proportions: {
      pelvisHeight: 52,
      spineLength: 64,
      neckLength: 14,
      headRadiusX: 42,
      headRadiusY: 45,
      shoulderHalfWidth: 30,
      hipHalfWidth: 17,
      upperArmLength: 41,
      forearmLength: 38,
      thighLength: 43,
      shinLength: 41,
      limbThickness: 11.5,
    },
    palette: {
      skin: '#F7E1C6',
      skinShadow: '#E2C09E',
      hair: '#3F2E26',
      hairHighlight: '#715648',
      primary: '#E05A47',
      secondary: '#4D9078',
      accent: '#EAB308',
      outline: '#262322',
      eyeWhite: '#FFFDF8',
      iris: '#3F6212',
      pupil: '#1C1917',
      mouthInterior: '#681D2B',
      tongue: '#F472B6',
      teeth: '#FFFBEB',
      blush: '#FDBA74',
      shoe: '#44403C',
    },
  }),
  bit: Object.freeze({
    id: 'bit',
    name: 'Bit',
    style: 'geometric-bot',
    proportions: {
      pelvisHeight: 50,
      spineLength: 56,
      neckLength: 13,
      headRadiusX: 48,
      headRadiusY: 40,
      shoulderHalfWidth: 34,
      hipHalfWidth: 19,
      upperArmLength: 38,
      forearmLength: 36,
      thighLength: 40,
      shinLength: 38,
      limbThickness: 11,
    },
    palette: {
      skin: '#0F172A',
      skinShadow: '#1E293B',
      hair: '#CBD5E1',
      hairHighlight: '#FB7185',
      primary: '#334155',
      secondary: '#22D3EE',
      accent: '#FB7185',
      outline: '#0F172A',
      eyeWhite: '#0F172A',
      iris: '#22D3EE',
      pupil: '#E0F2FE',
      mouthInterior: '#082F49',
      tongue: '#38BDF8',
      teeth: '#BAE6FD',
      blush: '#F43F5E',
      shoe: '#1E293B',
    },
  }),
});

function rotatePoint(x, y, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

/**
 * Hierarchical 2D Character Rig supporting 2-bone IK limbs, 9-emotion facial & posture engine,
 * Preston Blair lip-sync visemes, and Canvas2D + SVG renderers.
 */
export class CharacterRig2D {
  /**
   * @param {string | object} [presetOrOptions='nova']
   * @param {object} [overrides]
   */
  constructor(presetOrOptions = 'nova', overrides = {}) {
    const presetName =
      typeof presetOrOptions === 'string'
        ? presetOrOptions
        : (presetOrOptions?.preset ?? 'nova');
    const basePreset = CHARACTER_PRESETS[presetName] ?? CHARACTER_PRESETS.nova;
    const opts = typeof presetOrOptions === 'object' ? { ...presetOrOptions, ...overrides } : overrides;

    this.presetId = basePreset.id;
    this.name = opts.name ?? basePreset.name;
    this.style = opts.style ?? basePreset.style;
    this.proportions = { ...basePreset.proportions, ...(opts.proportions ?? {}) };
    this.palette = { ...basePreset.palette, ...(opts.palette ?? {}) };
  }

  /**
   * Evaluate the full character hierarchy, 2-bone IK limbs, emotion state, and viseme mouth for a frame.
   * Local rig origin `(0, 0)` sits at ground level between the character's feet (`y` grows downward).
   *
   * @param {{
   *   frame?: number,
   *   fps?: number,
   *   emotion?: string,
   *   nextEmotion?: string | null,
   *   emotionBlend?: number,
   *   emotionIntensity?: number,
   *   viseme?: string,
   *   mouthOpen?: number,
   *   lookAt?: { x: number, y: number } | null,
   *   x?: number,
   *   y?: number,
   *   scale?: number,
   *   facing?: 1 | -1,
   *   handTargetL?: { x: number, y: number } | null,
   *   handTargetR?: { x: number, y: number } | null,
   *   footTargetL?: { x: number, y: number } | null,
   *   footTargetR?: { x: number, y: number } | null,
   *   gesture?: 'idle' | 'wave' | 'explain' | 'point' | 'celebrate',
   *   blink?: number | null,
   *   squash?: { scaleX?: number, scaleY?: number } | number | null
   * }} [params]
   */
  evaluate(params = {}) {
    const {
      frame = 0,
      fps = 30,
      emotion = 'neutral',
      nextEmotion = null,
      emotionBlend = 0,
      emotionIntensity = 1,
      viseme = 'X',
      mouthOpen = 1,
      lookAt = null,
      x = 0,
      y = 0,
      scale = 1,
      facing = 1,
      handTargetL = null,
      handTargetR = null,
      footTargetL = null,
      footTargetR = null,
      gesture = 'idle',
      blink = null,
      squash = null,
    } = params;

    const p = this.proportions;
    const tSec = frame / Math.max(1, fps);

    const emoPose = nextEmotion
      ? blendEmotions(emotion, nextEmotion, emotionBlend)
      : getEmotionPose(emotion, emotionIntensity);

    const blinkVal =
      blink !== null && blink !== undefined
        ? clamp(blink, 0, 1)
        : computeBlink({ frame, fps, emotion });

    const breath = Math.sin(tSec * Math.PI * 2 * 0.45 * emoPose.breathRate) * emoPose.breathAmp;
    const bounceOffset =
      emotion === 'excited'
        ? -Math.abs(Math.sin(tSec * Math.PI * 3.2)) * 5
        : 0;

    const squashObj =
      typeof squash === 'number'
        ? squashAndStretch({ amount: squash })
        : squash && typeof squash === 'object'
          ? { scaleX: squash.scaleX ?? 1, scaleY: squash.scaleY ?? 1 }
          : { scaleX: 1, scaleY: 1 };

    // Pelvis sits above ground (`y = 0` is ground floor).
    const legStandingHeight = p.thighLength + p.shinLength - 6;
    const pelvis = {
      x: 0,
      y: -legStandingHeight + bounceOffset + breath * 0.35,
    };

    const spineOffset = rotatePoint(0, -p.spineLength, emoPose.postureLean);
    const chest = {
      x: pelvis.x + spineOffset.x,
      y: pelvis.y + spineOffset.y + breath * 0.5,
    };

    const neckOffset = rotatePoint(0, -p.neckLength, emoPose.postureLean * 0.65);
    const neck = {
      x: chest.x + neckOffset.x,
      y: chest.y + neckOffset.y,
    };

    const headAngle = emoPose.postureLean * 0.4 + emoPose.headTilt;
    const headOffset = rotatePoint(0, -p.headRadiusY * 0.92, headAngle);
    const headCenter = {
      x: neck.x + headOffset.x,
      y: neck.y + headOffset.y,
    };

    const shoulderL = {
      x: chest.x - p.shoulderHalfWidth,
      y: chest.y + 8 + emoPose.shoulderLift,
    };
    const shoulderR = {
      x: chest.x + p.shoulderHalfWidth,
      y: chest.y + 8 + emoPose.shoulderLift,
    };

    // Default procedural gesture hand targets when caller does not override IK targets.
    const sway = Math.sin(tSec * 2.4) * 4;
    let defaultHandL = {
      x: shoulderL.x - 16 + sway * 0.5,
      y: shoulderL.y + p.upperArmLength + p.forearmLength - 14,
    };
    let defaultHandR = {
      x: shoulderR.x + 16 - sway * 0.5,
      y: shoulderR.y + p.upperArmLength + p.forearmLength - 14,
    };

    if (gesture === 'wave') {
      defaultHandR = {
        x: shoulderR.x + 36 + Math.sin(tSec * 9) * 14,
        y: shoulderR.y - 44 + Math.cos(tSec * 9) * 6,
      };
    } else if (gesture === 'explain') {
      defaultHandL = {
        x: shoulderL.x - 28 + Math.sin(tSec * 4) * 6,
        y: shoulderL.y + 18 + Math.cos(tSec * 4) * 5,
      };
      defaultHandR = {
        x: shoulderR.x + 34 + Math.cos(tSec * 4) * 7,
        y: shoulderR.y + 12 + Math.sin(tSec * 4) * 6,
      };
    } else if (gesture === 'point') {
      defaultHandR = {
        x: shoulderR.x + p.upperArmLength + p.forearmLength - 6,
        y: shoulderR.y - 6,
      };
    } else if (gesture === 'celebrate') {
      defaultHandL = {
        x: shoulderL.x - 26 + Math.sin(tSec * 6) * 6,
        y: shoulderL.y - 48,
      };
      defaultHandR = {
        x: shoulderR.x + 26 - Math.sin(tSec * 6) * 6,
        y: shoulderR.y - 48,
      };
    }

    const ikArmL = solveTwoBoneIK(
      shoulderL,
      handTargetL ?? defaultHandL,
      p.upperArmLength,
      p.forearmLength,
      { bendDirection: 1 },
    );
    const ikArmR = solveTwoBoneIK(
      shoulderR,
      handTargetR ?? defaultHandR,
      p.upperArmLength,
      p.forearmLength,
      { bendDirection: -1 },
    );

    const hipL = { x: pelvis.x - p.hipHalfWidth, y: pelvis.y + 4 };
    const hipR = { x: pelvis.x + p.hipHalfWidth, y: pelvis.y + 4 };
    const defaultFootL = { x: -p.hipHalfWidth - 4, y: 0 };
    const defaultFootR = { x: p.hipHalfWidth + 4, y: 0 };

    const ikLegL = solveTwoBoneIK(
      hipL,
      footTargetL ?? defaultFootL,
      p.thighLength,
      p.shinLength,
      { bendDirection: 1 },
    );
    const ikLegR = solveTwoBoneIK(
      hipR,
      footTargetR ?? defaultFootR,
      p.thighLength,
      p.shinLength,
      { bendDirection: -1 },
    );

    let lookOffsetX = emoPose.pupilOffsetX;
    let lookOffsetY = emoPose.pupilOffsetY;
    if (lookAt) {
      const dx = lookAt.x - (x + headCenter.x * scale);
      const dy = lookAt.y - (y + headCenter.y * scale);
      const mag = Math.hypot(dx, dy) || 1;
      lookOffsetX = clamp((dx / mag) * 4.2, -4.5, 4.5);
      lookOffsetY = clamp((dy / mag) * 3.2, -3.5, 3.5);
    }

    return {
      presetId: this.presetId,
      frame,
      fps,
      emotion,
      transform: {
        x,
        y,
        scale,
        facing: facing === -1 ? -1 : 1,
        scaleX: squashObj.scaleX,
        scaleY: squashObj.scaleY,
      },
      joints: {
        pelvis,
        chest,
        neck,
        headCenter,
        shoulderL,
        elbowL: ikArmL.joint,
        handL: ikArmL.end,
        shoulderR,
        elbowR: ikArmR.joint,
        handR: ikArmR.end,
        hipL,
        kneeL: ikLegL.joint,
        footL: ikLegL.end,
        hipR,
        kneeR: ikLegR.joint,
        footR: ikLegR.end,
      },
      angles: {
        spine: emoPose.postureLean,
        head: headAngle,
        upperArmL: ikArmL.angle1,
        forearmL: ikArmL.angle2,
        upperArmR: ikArmR.angle1,
        forearmR: ikArmR.angle2,
        thighL: ikLegL.angle1,
        shinL: ikLegL.angle2,
        thighR: ikLegR.angle1,
        shinR: ikLegR.angle2,
      },
      face: {
        ...emoPose,
        pupilOffsetX: lookOffsetX,
        pupilOffsetY: lookOffsetY,
        blink: blinkVal,
        viseme: String(viseme || 'X').toUpperCase(),
        mouthOpen: clamp(mouthOpen, 0, 1.3),
      },
    };
  }

  /**
   * Render the evaluated character state onto a Canvas2D context (`@napi-rs/canvas` or browser Canvas).
   * @param {CanvasRenderingContext2D} ctx
   * @param {ReturnType<CharacterRig2D['evaluate']>} state
   * @param {{ showShadow?: boolean, debugJoints?: boolean }} [options]
   */
  renderCanvas(ctx, state, options = {}) {
    const { showShadow = true, debugJoints = false } = options;
    const pal = this.palette;
    const p = this.proportions;
    const j = state.joints;
    const f = state.face;
    const tr = state.transform;

    ctx.save();
    ctx.translate(tr.x, tr.y);
    ctx.scale(tr.facing * tr.scale * tr.scaleX, tr.scale * tr.scaleY);

    if (showShadow) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, 3, p.hipHalfWidth * 2.2, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const drawLimb = (a, b, c, color, width) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = width + 4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.restore();
    };

    // 1. Back arm & legs
    drawLimb(j.shoulderL, j.elbowL, j.handL, pal.primary, p.limbThickness);
    drawLimb(j.hipL, j.kneeL, j.footL, pal.primary, p.limbThickness + 1);
    drawLimb(j.hipR, j.kneeR, j.footR, pal.primary, p.limbThickness + 1);

    // Shoes / feet
    for (const foot of [j.footL, j.footR]) {
      ctx.fillStyle = pal.shoe;
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(foot.x + 5, foot.y - 2, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 2. Torso
    ctx.save();
    ctx.translate(j.pelvis.x, j.pelvis.y);
    ctx.rotate(state.angles.spine);
    const torsoW = p.shoulderHalfWidth * 1.15;
    const hipW = p.hipHalfWidth * 1.1;
    const torsoH = p.spineLength;
    ctx.fillStyle = pal.primary;
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-hipW, 4);
    ctx.lineTo(-torsoW, -torsoH + 6);
    ctx.quadraticCurveTo(0, -torsoH - 6, torsoW, -torsoH + 6);
    ctx.lineTo(hipW, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Character-specific torso detail
    ctx.fillStyle = pal.secondary;
    if (this.presetId === 'nova') {
      ctx.beginPath();
      ctx.moveTo(-12, -torsoH + 6);
      ctx.lineTo(0, -torsoH + 26);
      ctx.lineTo(12, -torsoH + 6);
      ctx.closePath();
      ctx.fill();
    } else if (this.presetId === 'chalk') {
      ctx.beginPath();
      ctx.roundRect(-torsoW * 0.55, -torsoH + 2, torsoW * 1.1, 14, 7);
      ctx.fill();
      ctx.stroke();
    } else if (this.presetId === 'bit') {
      ctx.beginPath();
      ctx.arc(0, -torsoH * 0.55, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Neck
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(j.chest.x, j.chest.y);
    ctx.lineTo(j.neck.x, j.neck.y);
    ctx.stroke();
    ctx.strokeStyle = this.presetId === 'bit' ? pal.primary : pal.skin;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(j.chest.x, j.chest.y);
    ctx.lineTo(j.neck.x, j.neck.y);
    ctx.stroke();

    // 4. Head + Face
    ctx.save();
    ctx.translate(j.headCenter.x, j.headCenter.y);
    ctx.rotate(state.angles.head);

    if (this.presetId === 'bit') {
      // Robot chassis + glowing visor screen
      ctx.fillStyle = pal.hair;
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-p.headRadiusX, -p.headRadiusY, p.headRadiusX * 2, p.headRadiusY * 2, 18);
      ctx.fill();
      ctx.stroke();

      // Antenna
      ctx.beginPath();
      ctx.moveTo(0, -p.headRadiusY);
      ctx.lineTo(0, -p.headRadiusY - 16);
      ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(0, -p.headRadiusY - 20, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Visor screen
      ctx.fillStyle = pal.skin;
      ctx.beginPath();
      ctx.roundRect(-p.headRadiusX + 8, -p.headRadiusY + 8, (p.headRadiusX - 8) * 2, (p.headRadiusY - 8) * 2, 12);
      ctx.fill();
    } else {
      // Nova & Chalk rounded head
      ctx.fillStyle = pal.skin;
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.headRadiusX, p.headRadiusY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hair crown
      ctx.fillStyle = pal.hair;
      ctx.beginPath();
      ctx.moveTo(-p.headRadiusX + 2, -6);
      ctx.quadraticCurveTo(-p.headRadiusX - 4, -p.headRadiusY - 12, 0, -p.headRadiusY - 8);
      ctx.quadraticCurveTo(p.headRadiusX + 4, -p.headRadiusY - 10, p.headRadiusX - 2, -6);
      ctx.quadraticCurveTo(0, -p.headRadiusY * 0.45, -p.headRadiusX + 2, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (this.presetId === 'nova') {
        // Studio headset ear-beacon
        ctx.fillStyle = pal.secondary;
        ctx.beginPath();
        ctx.arc(-p.headRadiusX - 2, 4, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Cheek blush
    if (f.cheekBlush > 0.05) {
      ctx.save();
      ctx.globalAlpha = clamp(f.cheekBlush * 0.55, 0, 0.7);
      ctx.fillStyle = pal.blush;
      ctx.beginPath();
      ctx.ellipse(-22, 10, 7.5, 4.2, 0, 0, Math.PI * 2);
      ctx.ellipse(22, 10, 7.5, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Eyes & pupils (closed during blink)
    const eyeSpecs = [
      { cx: -15, cy: -5, open: f.eyeOpenLeft, browY: f.browLeftY, browAngle: f.browLeftAngle },
      { cx: 15, cy: -5, open: f.eyeOpenRight, browY: f.browRightY, browAngle: f.browRightAngle },
    ];
    for (const eye of eyeSpecs) {
      const openFactor = clamp(eye.open * (1 - f.blink), 0, 1.35);
      const rx = 9;
      const ry = Math.max(0.8, 10.5 * openFactor);

      if (openFactor < 0.16) {
        // Closed blink lid curve
        ctx.strokeStyle = this.presetId === 'bit' ? pal.iris : pal.outline;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(eye.cx - rx, eye.cy + 1);
        ctx.quadraticCurveTo(eye.cx, eye.cy + 4.5, eye.cx + rx, eye.cy + 1);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(eye.cx, eye.cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = this.presetId === 'bit' ? pal.iris : pal.eyeWhite;
        ctx.fill();
        if (this.presetId !== 'bit') {
          ctx.strokeStyle = pal.outline;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.clip();

        const pr = 4.8 * f.pupilScale;
        if (this.presetId !== 'bit') {
          ctx.fillStyle = pal.iris;
          ctx.beginPath();
          ctx.arc(eye.cx + f.pupilOffsetX, eye.cy + f.pupilOffsetY, pr * 1.25, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = pal.pupil;
        ctx.beginPath();
        ctx.arc(eye.cx + f.pupilOffsetX, eye.cy + f.pupilOffsetY, pr * 0.78, 0, Math.PI * 2);
        ctx.fill();

        // Catchlight highlight
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(eye.cx + f.pupilOffsetX - 1.8, eye.cy + f.pupilOffsetY - 2, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (this.presetId === 'chalk') {
        // Round sketchbook glasses
        ctx.strokeStyle = pal.outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(eye.cx, eye.cy, 12.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Eyebrow
      ctx.save();
      ctx.translate(eye.cx, eye.cy - 16 + eye.browY);
      ctx.rotate(eye.browAngle);
      ctx.strokeStyle = this.presetId === 'bit' ? pal.iris : pal.outline;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.quadraticCurveTo(0, -2.5, 9, 0);
      ctx.stroke();
      ctx.restore();
    }

    if (this.presetId === 'chalk') {
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-2.5, -5);
      ctx.lineTo(2.5, -5);
      ctx.stroke();
    }

    // Preston Blair viseme mouth
    const vis = getVisemeGeometry(f.viseme, {
      mouthOpen: f.mouthOpen,
      smile: f.mouthSmile,
      maxWidth: 32,
      maxHeight: 22,
    });
    ctx.save();
    ctx.translate(0, 19);
    if (vis.isClosed) {
      ctx.strokeStyle = this.presetId === 'bit' ? pal.iris : pal.outline;
      ctx.lineWidth = vis.spec.pressed ? 3.2 : 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-vis.hw, vis.cornerLift);
      ctx.quadraticCurveTo(0, vis.spec.pressed ? -1.5 : f.mouthSmile * 6, vis.hw, vis.cornerLift);
      ctx.stroke();
    } else {
      const topY = -vis.hh * (0.85 + vis.spec.roundness * 0.45) + vis.cornerLift * 0.3;
      const botY = vis.hh * (1.05 + vis.spec.roundness * 0.4) + vis.cornerLift * 0.25;
      const sideY = vis.cornerLift * 0.35;

      ctx.beginPath();
      ctx.moveTo(-vis.hw, sideY);
      ctx.quadraticCurveTo(-vis.hw * 0.45, topY, 0, topY);
      ctx.quadraticCurveTo(vis.hw * 0.45, topY, vis.hw, sideY);
      ctx.quadraticCurveTo(vis.hw * 0.45, botY, 0, botY);
      ctx.quadraticCurveTo(-vis.hw * 0.45, botY, -vis.hw, sideY);
      ctx.closePath();

      ctx.save();
      ctx.fillStyle = pal.mouthInterior;
      ctx.fill();
      ctx.clip();

      if (vis.spec.showTongue) {
        ctx.fillStyle = pal.tongue;
        ctx.beginPath();
        const tongueY = vis.spec.code === 'H' ? botY * 0.2 : botY * 0.72;
        ctx.ellipse(0, tongueY, vis.hw * 0.65, Math.max(4, vis.hh * 0.65), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (vis.spec.showTeethTop) {
        ctx.fillStyle = pal.teeth;
        ctx.fillRect(-vis.hw * 0.72, topY - 1, vis.width * 0.72, Math.max(3.5, vis.hh * 0.48));
      }
      if (vis.spec.showTeethBottom) {
        ctx.fillStyle = pal.teeth;
        ctx.fillRect(-vis.hw * 0.62, botY - Math.max(3, vis.hh * 0.34), vis.width * 0.62, 4);
      }
      if (vis.spec.lipBite) {
        ctx.fillStyle = pal.skin;
        ctx.fillRect(-vis.hw, botY - 3, vis.width, 6);
      }
      ctx.restore();

      ctx.strokeStyle = this.presetId === 'bit' ? pal.iris : pal.outline;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore(); // end head

    // 5. Front arm (drawn over torso)
    drawLimb(j.shoulderR, j.elbowR, j.handR, pal.primary, p.limbThickness);

    // Hands
    for (const hand of [j.handL, j.handR]) {
      ctx.fillStyle = this.presetId === 'bit' ? pal.secondary : pal.skin;
      ctx.strokeStyle = pal.outline;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hand.x, hand.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (debugJoints) {
      ctx.fillStyle = '#EF4444';
      for (const pt of Object.values(j)) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /**
   * Generate crisp vector SVG markup for the evaluated rig state.
   * @param {ReturnType<CharacterRig2D['evaluate']>} state
   * @param {{ width?: number, height?: number, standalone?: boolean }} [options]
   * @returns {string}
   */
  renderSVG(state, options = {}) {
    const { width = 320, height = 360, standalone = true } = options;
    const pal = this.palette;
    const p = this.proportions;
    const j = state.joints;
    const f = state.face;
    const tr = state.transform;

    const fmt = (n) => Number(n.toFixed(2));
    const radToDeg = (r) => (r * 180) / Math.PI;
    const limb = (a, b, c, color, strokeWidth, part) =>
      `<g data-part="${part}" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
      `<path d="M ${fmt(a.x)} ${fmt(a.y)} L ${fmt(b.x)} ${fmt(b.y)} L ${fmt(c.x)} ${fmt(c.y)}" stroke="${pal.outline}" stroke-width="${strokeWidth + 4}" />` +
      `<path d="M ${fmt(a.x)} ${fmt(a.y)} L ${fmt(b.x)} ${fmt(b.y)} L ${fmt(c.x)} ${fmt(c.y)}" stroke="${color}" stroke-width="${strokeWidth}" />` +
      `</g>`;

    const vis = getVisemeGeometry(f.viseme, {
      mouthOpen: f.mouthOpen,
      smile: f.mouthSmile,
      maxWidth: 32,
      maxHeight: 22,
    });

    const eyeMarkup = [
      { id: 'left', cx: -15, cy: -5, open: f.eyeOpenLeft, browY: f.browLeftY, browAngle: f.browLeftAngle },
      { id: 'right', cx: 15, cy: -5, open: f.eyeOpenRight, browY: f.browRightY, browAngle: f.browRightAngle },
    ]
      .map((eye) => {
        const openFactor = clamp(eye.open * (1 - f.blink), 0, 1.35);
        const rx = 9;
        const ry = Math.max(0.8, 10.5 * openFactor);
        const eyeBody =
          openFactor < 0.16
            ? `<path d="M ${eye.cx - rx} ${eye.cy + 1} Q ${eye.cx} ${eye.cy + 4.5} ${eye.cx + rx} ${eye.cy + 1}" fill="none" stroke="${this.presetId === 'bit' ? pal.iris : pal.outline}" stroke-width="2.6" stroke-linecap="round" />`
            : `<g data-part="eye-${eye.id}">` +
              `<ellipse cx="${eye.cx}" cy="${eye.cy}" rx="${rx}" ry="${fmt(ry)}" fill="${this.presetId === 'bit' ? pal.iris : pal.eyeWhite}" stroke="${this.presetId === 'bit' ? 'none' : pal.outline}" stroke-width="2" />` +
              `<circle cx="${fmt(eye.cx + f.pupilOffsetX)}" cy="${fmt(eye.cy + f.pupilOffsetY)}" r="${fmt(3.8 * f.pupilScale)}" fill="${pal.pupil}" />` +
              `<circle cx="${fmt(eye.cx + f.pupilOffsetX - 1.8)}" cy="${fmt(eye.cy + f.pupilOffsetY - 2)}" r="1.7" fill="#FFFFFF" />` +
              `</g>`;
        const brow =
          `<g data-part="brow-${eye.id}" transform="translate(${eye.cx} ${fmt(eye.cy - 16 + eye.browY)}) rotate(${fmt(radToDeg(eye.browAngle))})">` +
          `<path d="M -9 0 Q 0 -2.5 9 0" fill="none" stroke="${this.presetId === 'bit' ? pal.iris : pal.outline}" stroke-width="3.2" stroke-linecap="round" />` +
          `</g>`;
        const glasses =
          this.presetId === 'chalk'
            ? `<circle cx="${eye.cx}" cy="${eye.cy}" r="12.5" fill="none" stroke="${pal.outline}" stroke-width="2" />`
            : '';
        return `${eyeBody}${glasses}${brow}`;
      })
      .join('');

    const mouthColor = this.presetId === 'bit' ? pal.iris : pal.outline;
    let mouthMarkup;
    if (vis.isClosed) {
      mouthMarkup = `<path data-part="mouth" data-viseme="${vis.spec.code}" d="${vis.path}" fill="none" stroke="${mouthColor}" stroke-width="${vis.spec.pressed ? 3.2 : 2.5}" stroke-linecap="round" />`;
    } else {
      const clipId = `mouth-clip-${this.presetId}-${Math.round(state.frame)}`;
      const topY = -vis.hh * (0.85 + vis.spec.roundness * 0.45) + vis.cornerLift * 0.3;
      const botY = vis.hh * (1.05 + vis.spec.roundness * 0.4) + vis.cornerLift * 0.25;
      const teethTop = vis.spec.showTeethTop
        ? `<rect x="${fmt(-vis.hw * 0.72)}" y="${fmt(topY - 1)}" width="${fmt(vis.width * 0.72)}" height="${fmt(Math.max(3.5, vis.hh * 0.48))}" fill="${pal.teeth}" />`
        : '';
      const tongue = vis.spec.showTongue
        ? `<ellipse cx="0" cy="${fmt(vis.spec.code === 'H' ? botY * 0.2 : botY * 0.72)}" rx="${fmt(vis.hw * 0.65)}" ry="${fmt(Math.max(4, vis.hh * 0.65))}" fill="${pal.tongue}" />`
        : '';
      mouthMarkup =
        `<g data-part="mouth" data-viseme="${vis.spec.code}">` +
        `<defs><clipPath id="${clipId}"><path d="${vis.path}" /></clipPath></defs>` +
        `<path d="${vis.path}" fill="${pal.mouthInterior}" />` +
        `<g clip-path="url(#${clipId})">${tongue}${teethTop}</g>` +
        `<path d="${vis.path}" fill="none" stroke="${mouthColor}" stroke-width="2.2" />` +
        `</g>`;
    }

    const torsoW = p.shoulderHalfWidth * 1.15;
    const hipW = p.hipHalfWidth * 1.1;
    const torsoH = p.spineLength;

    const headShape =
      this.presetId === 'bit'
        ? `<rect x="${-p.headRadiusX}" y="${-p.headRadiusY}" width="${p.headRadiusX * 2}" height="${p.headRadiusY * 2}" rx="18" fill="${pal.hair}" stroke="${pal.outline}" stroke-width="3" />` +
          `<line x1="0" y1="${-p.headRadiusY}" x2="0" y2="${-p.headRadiusY - 16}" stroke="${pal.outline}" stroke-width="3" />` +
          `<circle cx="0" cy="${-p.headRadiusY - 20}" r="6" fill="${pal.accent}" stroke="${pal.outline}" stroke-width="2.5" />` +
          `<rect x="${-p.headRadiusX + 8}" y="${-p.headRadiusY + 8}" width="${(p.headRadiusX - 8) * 2}" height="${(p.headRadiusY - 8) * 2}" rx="12" fill="${pal.skin}" />`
        : `<ellipse cx="0" cy="0" rx="${p.headRadiusX}" ry="${p.headRadiusY}" fill="${pal.skin}" stroke="${pal.outline}" stroke-width="2.6" />` +
          `<path d="M ${-p.headRadiusX + 2} -6 Q ${-p.headRadiusX - 4} ${-p.headRadiusY - 12} 0 ${-p.headRadiusY - 8} Q ${p.headRadiusX + 4} ${-p.headRadiusY - 10} ${p.headRadiusX - 2} -6 Q 0 ${-p.headRadiusY * 0.45} ${-p.headRadiusX + 2} -6 Z" fill="${pal.hair}" stroke="${pal.outline}" stroke-width="2.4" />`;

    const originX = tr.x !== 0 || tr.y !== 0 ? tr.x : width * 0.5;
    const originY = tr.x !== 0 || tr.y !== 0 ? tr.y : height * 0.86;
    const sx = tr.facing * tr.scale * tr.scaleX;
    const sy = tr.scale * tr.scaleY;

    const group =
      `<g data-character="${this.presetId}" data-emotion="${state.emotion}" data-viseme="${f.viseme}" transform="translate(${fmt(originX)} ${fmt(originY)}) scale(${fmt(sx)} ${fmt(sy)})">` +
      `<ellipse cx="0" cy="3" rx="${fmt(p.hipHalfWidth * 2.2)}" ry="8" fill="rgba(15,23,42,0.16)" />` +
      limb(j.shoulderL, j.elbowL, j.handL, pal.primary, p.limbThickness, 'arm-left') +
      limb(j.hipL, j.kneeL, j.footL, pal.primary, p.limbThickness + 1, 'leg-left') +
      limb(j.hipR, j.kneeR, j.footR, pal.primary, p.limbThickness + 1, 'leg-right') +
      `<ellipse cx="${fmt(j.footL.x + 5)}" cy="${fmt(j.footL.y - 2)}" rx="13" ry="6.5" fill="${pal.shoe}" stroke="${pal.outline}" stroke-width="2" />` +
      `<ellipse cx="${fmt(j.footR.x + 5)}" cy="${fmt(j.footR.y - 2)}" rx="13" ry="6.5" fill="${pal.shoe}" stroke="${pal.outline}" stroke-width="2" />` +
      `<g data-part="torso" transform="translate(${fmt(j.pelvis.x)} ${fmt(j.pelvis.y)}) rotate(${fmt(radToDeg(state.angles.spine))})">` +
      `<path d="M ${fmt(-hipW)} 4 L ${fmt(-torsoW)} ${fmt(-torsoH + 6)} Q 0 ${fmt(-torsoH - 6)} ${fmt(torsoW)} ${fmt(-torsoH + 6)} L ${fmt(hipW)} 4 Z" fill="${pal.primary}" stroke="${pal.outline}" stroke-width="2.5" />` +
      `</g>` +
      `<line x1="${fmt(j.chest.x)}" y1="${fmt(j.chest.y)}" x2="${fmt(j.neck.x)}" y2="${fmt(j.neck.y)}" stroke="${pal.outline}" stroke-width="14" stroke-linecap="round" />` +
      `<line x1="${fmt(j.chest.x)}" y1="${fmt(j.chest.y)}" x2="${fmt(j.neck.x)}" y2="${fmt(j.neck.y)}" stroke="${this.presetId === 'bit' ? pal.primary : pal.skin}" stroke-width="10" stroke-linecap="round" />` +
      `<g data-part="head" transform="translate(${fmt(j.headCenter.x)} ${fmt(j.headCenter.y)}) rotate(${fmt(radToDeg(state.angles.head))})">` +
      headShape +
      eyeMarkup +
      `<g transform="translate(0 19)">${mouthMarkup}</g>` +
      `</g>` +
      limb(j.shoulderR, j.elbowR, j.handR, pal.primary, p.limbThickness, 'arm-right') +
      `<circle cx="${fmt(j.handL.x)}" cy="${fmt(j.handL.y)}" r="7" fill="${this.presetId === 'bit' ? pal.secondary : pal.skin}" stroke="${pal.outline}" stroke-width="2" />` +
      `<circle cx="${fmt(j.handR.x)}" cy="${fmt(j.handR.y)}" r="7" fill="${this.presetId === 'bit' ? pal.secondary : pal.skin}" stroke="${pal.outline}" stroke-width="2" />` +
      `</g>`;

    if (!standalone) return group;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${group}</svg>`;
  }
}

/**
 * Convenience factory to instantiate a preset `CharacterRig2D`.
 * @param {'nova' | 'chalk' | 'bit'} [preset='nova']
 * @param {object} [options]
 * @returns {CharacterRig2D}
 */
export function createRig(preset = 'nova', options = {}) {
  return new CharacterRig2D(preset, options);
}
