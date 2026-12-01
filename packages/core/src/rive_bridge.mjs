/**
 * @module rive_bridge
 * Open State-Machine JSON schema + evaluator (`OpenStateMachine`) and
 * `@rive-app/canvas` runtime wrapper (`RiveBridge`) with zero-cost Canvas2D fallback
 * when no `.riv` file is supplied.
 */

import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { clamp, easeInOutCubic, lerp } from './motion.mjs';
import { parseLottieColor } from './lottie.mjs';

export const OPEN_STATE_MACHINE_VERSION = '1.0';

const VALID_INPUT_TYPES = new Set(['boolean', 'number', 'string', 'trigger']);
const VALID_OPS = new Set(['==', '===', '!=', '!==', '>', '>=', '<', '<=', 'in']);

function lerpHexColor(colorA, colorB, t) {
  const [r1, g1, b1, a1] = parseLottieColor(colorA);
  const [r2, g2, b2, a2] = parseLottieColor(colorB);
  const u = clamp(t, 0, 1);
  const r = Math.round(lerp(r1, r2, u) * 255);
  const g = Math.round(lerp(g1, g2, u) * 255);
  const b = Math.round(lerp(b1, b2, u) * 255);
  const a = lerp(a1, a2, u);
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

function isColorString(v) {
  return typeof v === 'string' && (v.startsWith('#') || v.startsWith('rgb'));
}

function interpolatePose(poseA = {}, poseB = {}, t) {
  const u = easeInOutCubic(clamp(t, 0, 1));
  const keys = new Set([...Object.keys(poseA), ...Object.keys(poseB)]);
  const result = {};
  for (const key of keys) {
    const a = poseA[key];
    const b = poseB[key];
    if (typeof a === 'number' && typeof b === 'number') {
      result[key] = lerp(a, b, u);
    } else if (isColorString(a) && isColorString(b)) {
      result[key] = lerpHexColor(a, b, u);
    } else {
      result[key] = u < 0.5 ? (a ?? b) : (b ?? a);
    }
  }
  return result;
}

function evaluateCondition(cond, inputs) {
  const actual = inputs.get(cond.input);
  const expected = cond.value;
  switch (cond.op ?? '==') {
    case '==':
    case '===':
      return actual === expected;
    case '!=':
    case '!==':
      return actual !== expected;
    case '>':
      return Number(actual) > Number(expected);
    case '>=':
      return Number(actual) >= Number(expected);
    case '<':
      return Number(actual) < Number(expected);
    case '<=':
      return Number(actual) <= Number(expected);
    case 'in':
      return Array.isArray(expected) && expected.includes(actual);
    default:
      return false;
  }
}

/**
 * Validate an OpenStateMachine JSON definition.
 * @param {object} schema
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateOpenStateMachine(schema) {
  const errors = [];
  if (!schema || typeof schema !== 'object') {
    return { valid: false, errors: ['State machine schema must be an object'] };
  }
  if (!Array.isArray(schema.states) || schema.states.length === 0) {
    errors.push('Schema requires a non-empty `states` array');
  } else {
    const names = new Set();
    for (const [idx, st] of schema.states.entries()) {
      if (!st?.name || typeof st.name !== 'string') {
        errors.push(`State at index ${idx} missing string \`name\``);
      } else if (names.has(st.name)) {
        errors.push(`Duplicate state name: ${st.name}`);
      } else {
        names.add(st.name);
      }
    }
    if (schema.initialState && !names.has(schema.initialState)) {
      errors.push(`initialState "${schema.initialState}" not found in states`);
    }
    if (Array.isArray(schema.transitions)) {
      for (const [idx, tr] of schema.transitions.entries()) {
        if (!tr?.from || (tr.from !== '*' && !names.has(tr.from))) {
          errors.push(`Transition ${idx} has unknown \`from\` state: ${tr?.from}`);
        }
        if (!tr?.to || !names.has(tr.to)) {
          errors.push(`Transition ${idx} has unknown \`to\` state: ${tr?.to}`);
        }
        if (Array.isArray(tr?.conditions)) {
          for (const cond of tr.conditions) {
            if (cond.op && !VALID_OPS.has(cond.op)) {
              errors.push(`Transition ${idx} uses unsupported condition op: ${cond.op}`);
            }
          }
        }
      }
    }
  }

  if (schema.inputs !== undefined) {
    if (!Array.isArray(schema.inputs)) {
      errors.push('`inputs` must be an array');
    } else {
      for (const [idx, inp] of schema.inputs.entries()) {
        if (!inp?.name || typeof inp.name !== 'string') {
          errors.push(`Input at index ${idx} missing string \`name\``);
        }
        if (inp?.type && !VALID_INPUT_TYPES.has(inp.type)) {
          errors.push(`Input "${inp.name}" has invalid type "${inp.type}"`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Pure-JS Open State-Machine runtime supporting boolean/number/string/trigger inputs,
 * guard conditions, exit times, wildcard (`*`) transitions, and smooth pose blending.
 */
export class OpenStateMachine {
  /**
   * @param {object} schema
   */
  constructor(schema) {
    const validation = validateOpenStateMachine(schema);
    if (!validation.valid) {
      throw new Error(`Invalid OpenStateMachine schema: ${validation.errors.join('; ')}`);
    }

    this.schemaVersion = schema.schemaVersion ?? OPEN_STATE_MACHINE_VERSION;
    this.name = schema.name ?? 'OpenStateMachine';
    this.states = new Map();
    for (const st of schema.states) {
      this.states.set(st.name, {
        name: st.name,
        duration: st.duration ?? 1,
        loop: st.loop !== false,
        pose: { ...(st.pose ?? {}) },
      });
    }

    this.initialState = schema.initialState ?? schema.states[0].name;
    this.currentState = this.initialState;
    this.previousState = null;
    this.stateTime = 0;
    this.transitionElapsed = 0;
    this.transitionDuration = 0;
    this.isTransitioning = false;

    this.inputDefs = new Map();
    this.inputs = new Map();
    this.firedTriggers = new Set();

    for (const inp of schema.inputs ?? []) {
      const type = inp.type ?? (typeof inp.value === 'boolean' ? 'boolean' : typeof inp.value === 'string' ? 'string' : 'number');
      this.inputDefs.set(inp.name, { name: inp.name, type, defaultValue: inp.value });
      if (type === 'trigger') {
        this.inputs.set(inp.name, false);
      } else if (inp.value !== undefined) {
        this.inputs.set(inp.name, inp.value);
      } else {
        this.inputs.set(inp.name, type === 'boolean' ? false : type === 'string' ? '' : 0);
      }
    }

    this.transitions = (schema.transitions ?? []).map((tr) => ({
      from: tr.from,
      to: tr.to,
      duration: tr.duration ?? 0.2,
      exitTime: tr.exitTime ?? null,
      trigger: tr.trigger ?? null,
      conditions: Array.isArray(tr.conditions) ? tr.conditions.map((c) => ({ ...c })) : [],
    }));

    this.listeners = new Set();
  }

  /**
   * Subscribe to state transition events: `(event) => void`.
   * @param {(event: { from: string, to: string, duration: number }) => void} listener
   * @returns {() => void} Unsubscribe callback
   */
  onStateChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Set an input value (coerced according to its declared type if present).
   * @param {string} name
   * @param {boolean | number | string} value
   */
  setInput(name, value) {
    const def = this.inputDefs.get(name);
    if (def?.type === 'trigger') {
      if (value) this.fireTrigger(name);
      return;
    }
    if (def?.type === 'boolean') {
      this.inputs.set(name, Boolean(value));
    } else if (def?.type === 'number') {
      this.inputs.set(name, Number(value));
    } else {
      this.inputs.set(name, value);
    }
  }

  /**
   * Fire a one-shot trigger input consumed on the next matching `advance()` step.
   * @param {string} name
   */
  fireTrigger(name) {
    this.firedTriggers.add(name);
    this.inputs.set(name, true);
  }

  /**
   * Read the current value of an input.
   * @param {string} name
   */
  getInput(name) {
    return this.inputs.get(name);
  }

  /**
   * Return a plain object snapshot of all current input values.
   * @returns {Record<string, any>}
   */
  getInputs() {
    return Object.fromEntries(this.inputs.entries());
  }

  /**
   * Advance the state machine clock by `dtSeconds`, evaluate transitions, and clear triggers.
   * @param {number} [dtSeconds=1/30]
   * @returns {ReturnType<OpenStateMachine['evaluate']>}
   */
  advance(dtSeconds = 1 / 30) {
    const dt = Math.max(0, dtSeconds);
    this.stateTime += dt;

    if (this.isTransitioning) {
      this.transitionElapsed += dt;
      if (this.transitionElapsed >= this.transitionDuration) {
        this.isTransitioning = false;
        this.previousState = null;
        this.transitionElapsed = 0;
        this.transitionDuration = 0;
      }
    }

    const activeSpec = this.states.get(this.currentState);
    const normTime =
      activeSpec.duration > 0 ? this.stateTime / activeSpec.duration : 1;

    // Evaluate transitions in declaration order (specific `from` before wildcard `*`).
    const orderedTransitions = [
      ...this.transitions.filter((tr) => tr.from === this.currentState),
      ...this.transitions.filter((tr) => tr.from === '*' && tr.to !== this.currentState),
    ];

    for (const tr of orderedTransitions) {
      if (tr.exitTime !== null && normTime < tr.exitTime) continue;
      if (tr.trigger && !this.firedTriggers.has(tr.trigger)) continue;
      const allMet = tr.conditions.every((cond) => evaluateCondition(cond, this.inputs));
      if (!allMet) continue;

      const prev = this.currentState;
      this.previousState = prev;
      this.currentState = tr.to;
      this.stateTime = 0;
      this.transitionDuration = Math.max(0, tr.duration);
      this.transitionElapsed = 0;
      this.isTransitioning = this.transitionDuration > 0;

      for (const cb of this.listeners) {
        cb({ from: prev, to: tr.to, duration: this.transitionDuration });
      }
      break;
    }

    // Consume all one-shot triggers after transition evaluation.
    for (const trig of this.firedTriggers) {
      this.inputs.set(trig, false);
    }
    this.firedTriggers.clear();

    return this.evaluate();
  }

  /**
   * Evaluate current state, transition progress, and smoothly interpolated pose.
   */
  evaluate() {
    const currSpec = this.states.get(this.currentState);
    const prevSpec = this.previousState ? this.states.get(this.previousState) : null;
    const progress =
      this.isTransitioning && this.transitionDuration > 0
        ? clamp(this.transitionElapsed / this.transitionDuration, 0, 1)
        : 1;
    const pose =
      this.isTransitioning && prevSpec
        ? interpolatePose(prevSpec.pose, currSpec.pose, progress)
        : { ...currSpec.pose };

    const rawNorm = currSpec.duration > 0 ? this.stateTime / currSpec.duration : 0;
    const normalizedStateTime = currSpec.loop ? rawNorm % 1 : clamp(rawNorm, 0, 1);

    return {
      state: this.currentState,
      previousState: this.previousState,
      isTransitioning: this.isTransitioning,
      transitionProgress: progress,
      stateTime: this.stateTime,
      normalizedStateTime,
      pose,
      inputs: this.getInputs(),
    };
  }

  /**
   * Serialize schema and live input values to plain JSON.
   */
  toJSON() {
    return {
      schemaVersion: this.schemaVersion,
      name: this.name,
      initialState: this.initialState,
      currentState: this.currentState,
      inputs: Array.from(this.inputDefs.values()).map((def) => ({
        ...def,
        value: this.inputs.get(def.name),
      })),
      states: Array.from(this.states.values()),
      transitions: this.transitions,
    };
  }
}

/**
 * Create a default expressive OpenStateMachine schema wired for character emotion & speaking states.
 * @param {string} [initialEmotion='neutral']
 */
export function createEmotionStateMachine(initialEmotion = 'neutral') {
  return new OpenStateMachine({
    schemaVersion: OPEN_STATE_MACHINE_VERSION,
    name: 'EmotionCharacterSM',
    initialState: 'idle',
    inputs: [
      { name: 'emotion', type: 'string', value: initialEmotion },
      { name: 'speaking', type: 'boolean', value: false },
      { name: 'energy', type: 'number', value: 0.35 },
      { name: 'pulse', type: 'trigger' },
    ],
    states: [
      {
        name: 'idle',
        duration: 2.0,
        loop: true,
        pose: { scale: 1.0, glow: 0.25, ringRadius: 48, color: '#38BDF8', bounce: 0, mouthOpen: 0 },
      },
      {
        name: 'speaking',
        duration: 0.6,
        loop: true,
        pose: { scale: 1.04, glow: 0.72, ringRadius: 60, color: '#818CF8', bounce: 4, mouthOpen: 0.75 },
      },
      {
        name: 'excited',
        duration: 0.5,
        loop: true,
        pose: { scale: 1.12, glow: 0.95, ringRadius: 72, color: '#FBBF24', bounce: 9, mouthOpen: 0.85 },
      },
      {
        name: 'pulseAccent',
        duration: 0.35,
        loop: false,
        pose: { scale: 1.18, glow: 1.0, ringRadius: 84, color: '#FB7185', bounce: 6, mouthOpen: 0.4 },
      },
    ],
    transitions: [
      { from: '*', to: 'pulseAccent', trigger: 'pulse', duration: 0.12 },
      { from: 'pulseAccent', to: 'idle', exitTime: 0.95, duration: 0.2 },
      {
        from: '*',
        to: 'excited',
        duration: 0.2,
        conditions: [{ input: 'energy', op: '>=', value: 0.8 }],
      },
      {
        from: 'idle',
        to: 'speaking',
        duration: 0.18,
        conditions: [{ input: 'speaking', op: '==', value: true }],
      },
      {
        from: 'speaking',
        to: 'idle',
        duration: 0.22,
        conditions: [{ input: 'speaking', op: '==', value: false }],
      },
      {
        from: 'excited',
        to: 'idle',
        duration: 0.25,
        conditions: [{ input: 'energy', op: '<', value: 0.8 }],
      },
    ],
  });
}

function defaultFallbackRender(ctx, evalResult, width, height) {
  const { pose, stateTime, state } = evalResult;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const scale = pose.scale ?? 1;
  const color = pose.color ?? '#38BDF8';
  const glow = clamp(pose.glow ?? 0.4, 0, 1);
  const pulseWave = Math.sin(stateTime * Math.PI * 3) * 0.5 + 0.5;
  const baseRadius = (pose.ringRadius ?? Math.min(width, height) * 0.22) * scale;
  const bounceY = Math.sin(stateTime * Math.PI * 4) * (pose.bounce ?? 0);

  ctx.save();
  ctx.translate(cx, cy - bounceY);

  // Outer ambient aura ring
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.25 + glow * 0.45;
  ctx.lineWidth = 4 + glow * 4;
  ctx.beginPath();
  ctx.arc(0, 0, baseRadius + pulseWave * 10, 0, Math.PI * 2);
  ctx.stroke();

  // Inner core badge
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0F172A';
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, baseRadius * 0.72, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Expressive indicator bars / eyes inside core
  const barCount = 5;
  const gap = 8;
  const barW = 5;
  const startX = -((barCount - 1) * gap) * 0.5;
  ctx.fillStyle = color;
  for (let i = 0; i < barCount; i++) {
    const amp = 0.35 + 0.65 * Math.abs(Math.sin(stateTime * 8 + i * 0.8));
    const h = (8 + (pose.mouthOpen ?? 0.3) * 26) * amp;
    ctx.beginPath();
    ctx.roundRect(startX + i * gap - barW * 0.5, -h * 0.5, barW, h, 2.5);
    ctx.fill();
  }

  // Subtle state label tag
  ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(state).toUpperCase(), 0, baseRadius + 24);
  ctx.restore();
}

let cachedRiveRuntimePromise = null;

async function loadRiveWasmRuntime() {
  if (!cachedRiveRuntimePromise) {
    cachedRiveRuntimePromise = (async () => {
      const require = createRequire(import.meta.url);
      const rivePkg = require('@rive-app/canvas');
      const wasmPath = require.resolve('@rive-app/canvas/rive.wasm');
      const wasmBuf = await fs.readFile(wasmPath);
      const arrayBuf = wasmBuf.buffer.slice(
        wasmBuf.byteOffset,
        wasmBuf.byteOffset + wasmBuf.byteLength,
      );
      rivePkg.RuntimeLoader.setWasmBinary(arrayBuf);
      const rc = await rivePkg.RuntimeLoader.awaitInstance();
      return { rivePkg, rc };
    })();
  }
  return cachedRiveRuntimePromise;
}

/**
 * Unified Rive runtime bridge wrapping `@rive-app/canvas` when a `.riv` binary is provided,
 * and falling back to zero-cost pure-JS `OpenStateMachine` + Canvas2D rendering when no `.riv` file is supplied.
 */
export class RiveBridge {
  /**
   * @param {{
   *   rivPath?: string | null,
   *   rivBuffer?: Uint8Array | ArrayBuffer | null,
   *   artboard?: string | null,
   *   stateMachine?: string | null,
   *   stateMachineSchema?: object | OpenStateMachine | null,
   *   fallbackRenderer?: ((ctx: CanvasRenderingContext2D, evalResult: any, width: number, height: number) => void) | null,
   *   fallbackOnError?: boolean,
   *   fit?: 'contain' | 'cover' | 'fill' | 'none',
   *   alignment?: 'center' | 'topLeft' | 'topCenter' | 'topRight' | 'bottomCenter'
   * }} [options]
   */
  constructor(options = {}) {
    this.rivPath = options.rivPath ?? null;
    this.rivBuffer = options.rivBuffer ?? null;
    this.artboardName = options.artboard ?? null;
    this.stateMachineName = options.stateMachine ?? null;
    this.fallbackRenderer = options.fallbackRenderer ?? defaultFallbackRender;
    this.fallbackOnError = options.fallbackOnError !== false;
    this.fit = options.fit ?? 'contain';
    this.alignment = options.alignment ?? 'center';

    if (options.stateMachineSchema instanceof OpenStateMachine) {
      this.openStateMachine = options.stateMachineSchema;
    } else if (options.stateMachineSchema) {
      this.openStateMachine = new OpenStateMachine(options.stateMachineSchema);
    } else {
      this.openStateMachine = createEmotionStateMachine();
    }

    this.mode = 'uninitialized';
    this.lastError = null;
    this._rc = null;
    this._file = null;
    this._artboard = null;
    this._smInstance = null;
    this._linearAnim = null;
    this._inputsMap = new Map();
  }

  /**
   * Initialize either the `@rive-app/canvas` WASM backend (if `.riv` source is given)
   * or the zero-cost pure-JS Canvas2D fallback (when no `.riv` source is supplied).
   */
  async init() {
    if (!this.rivPath && !this.rivBuffer) {
      this.mode = 'canvas2d-fallback';
      return this;
    }

    try {
      const { rc } = await loadRiveWasmRuntime();
      let bytes;
      if (this.rivBuffer) {
        bytes =
          this.rivBuffer instanceof Uint8Array
            ? this.rivBuffer
            : new Uint8Array(this.rivBuffer);
      } else {
        const fileBuf = await fs.readFile(this.rivPath);
        bytes = new Uint8Array(fileBuf.buffer, fileBuf.byteOffset, fileBuf.byteLength);
      }

      const file = await rc.load(bytes);
      const artboard = this.artboardName
        ? file.artboardByName(this.artboardName)
        : file.defaultArtboard();

      if (!artboard) {
        throw new Error(`Artboard not found in .riv file: ${this.artboardName ?? 'default'}`);
      }

      let smInstance = null;
      let linearAnim = null;
      const smDef = this.stateMachineName
        ? artboard.stateMachineByName(this.stateMachineName)
        : artboard.stateMachineCount() > 0
          ? artboard.stateMachineByIndex(0)
          : null;

      if (smDef) {
        smInstance = new rc.StateMachineInstance(smDef, artboard);
        const count = smInstance.inputCount();
        for (let i = 0; i < count; i++) {
          const inp = smInstance.input(i);
          this._inputsMap.set(inp.name, inp);
        }
      } else if (artboard.animationCount() > 0) {
        linearAnim = new rc.LinearAnimationInstance(artboard.animationByIndex(0), artboard);
      }

      this._rc = rc;
      this._file = file;
      this._artboard = artboard;
      this._smInstance = smInstance;
      this._linearAnim = linearAnim;
      this.mode = 'rive-wasm';
      return this;
    } catch (err) {
      this.lastError = err;
      if (!this.fallbackOnError) throw err;
      this.mode = 'canvas2d-fallback';
      return this;
    }
  }

  /**
   * Ensure fallback mode is ready synchronously when no `.riv` file is supplied.
   */
  _ensureReadySync() {
    if (this.mode === 'uninitialized') {
      if (!this.rivPath && !this.rivBuffer) {
        this.mode = 'canvas2d-fallback';
      } else {
        throw new Error('RiveBridge with `.riv` file requires `await bridge.init()` first');
      }
    }
  }

  /**
   * Set a state machine input on either the Rive WASM state machine or OpenStateMachine fallback.
   * @param {string} name
   * @param {boolean | number | string} value
   */
  setInput(name, value) {
    this._ensureReadySync();
    this.openStateMachine.setInput(name, value);
    if (this.mode === 'rive-wasm') {
      const inp = this._inputsMap.get(name);
      if (inp) {
        if (typeof inp.value === 'boolean' || typeof value === 'boolean') {
          inp.value = Boolean(value);
        } else if (typeof value === 'number') {
          inp.value = value;
        }
      }
    }
  }

  /**
   * Fire a trigger input on the active state machine.
   * @param {string} name
   */
  fireTrigger(name) {
    this._ensureReadySync();
    this.openStateMachine.fireTrigger(name);
    if (this.mode === 'rive-wasm') {
      const inp = this._inputsMap.get(name);
      if (inp && typeof inp.fire === 'function') {
        inp.fire();
      }
    }
  }

  /**
   * Advance simulation by `dtSeconds`.
   * @param {number} [dtSeconds=1/30]
   */
  advance(dtSeconds = 1 / 30) {
    this._ensureReadySync();
    const evalState = this.openStateMachine.advance(dtSeconds);
    if (this.mode === 'rive-wasm') {
      if (this._smInstance) {
        this._smInstance.advanceAndApply(dtSeconds);
      } else if (this._linearAnim) {
        this._linearAnim.advance(dtSeconds);
        this._linearAnim.apply(1);
        this._artboard.advance(dtSeconds);
      } else {
        this._artboard.advance(dtSeconds);
      }
    }
    return evalState;
  }

  /**
   * Render the current frame onto a Canvas2D context (or `@napi-rs/canvas` Canvas).
   * @param {CanvasRenderingContext2D | import('@napi-rs/canvas').Canvas} target
   * @param {{ width?: number, height?: number }} [options]
   */
  render(target, options = {}) {
    this._ensureReadySync();
    const isCanvas = typeof target?.getContext === 'function';
    const ctx = isCanvas ? target.getContext('2d') : target;
    const width = options.width ?? (isCanvas ? target.width : target?.canvas?.width) ?? 512;
    const height = options.height ?? (isCanvas ? target.height : target?.canvas?.height) ?? 512;

    if (this.mode === 'rive-wasm' && this._rc && this._artboard) {
      const rc = this._rc;
      const renderer = new rc.CanvasRenderer(ctx);
      try {
        if (typeof renderer.beginFrame === 'function') {
          renderer.beginFrame(Boolean(options.clear));
        } else if (options.clear && typeof renderer.clear === 'function') {
          renderer.clear();
        }
        renderer.save();
        const fitMap = {
          contain: rc.Fit.contain,
          cover: rc.Fit.cover,
          fill: rc.Fit.fill,
          none: rc.Fit.none,
        };
        const alignMap = {
          center: rc.Alignment.center,
          topLeft: rc.Alignment.topLeft,
          topCenter: rc.Alignment.topCenter,
          topRight: rc.Alignment.topRight,
          bottomCenter: rc.Alignment.bottomCenter,
        };
        const fit = fitMap[this.fit] ?? rc.Fit.contain;
        const align = alignMap[this.alignment] ?? rc.Alignment.center;
        const frameBounds = { minX: 0, minY: 0, maxX: width, maxY: height };
        if (typeof renderer.align === 'function') {
          renderer.align(fit, align, frameBounds, this._artboard.bounds, 1);
        } else {
          const mat = rc.computeAlignment(fit, align, frameBounds, this._artboard.bounds, 1);
          renderer.transform(mat);
        }
        this._artboard.draw(renderer);
        renderer.restore();
        if (typeof renderer.flush === 'function') {
          renderer.flush();
        }
      } finally {
        renderer.delete();
      }
      return { mode: this.mode };
    }

    const evalState = this.openStateMachine.evaluate();
    this.fallbackRenderer(ctx, evalState, width, height);
    return { mode: this.mode, evaluation: evalState };
  }

  /**
   * Return current runtime mode, state name, and input snapshot.
   */
  getStatus() {
    return {
      mode: this.mode,
      hasRiveFile: Boolean(this.rivPath || this.rivBuffer),
      lastError: this.lastError ? String(this.lastError.message ?? this.lastError) : null,
      stateMachine: this.openStateMachine.evaluate(),
    };
  }

  /**
   * Release any allocated WASM objects.
   */
  dispose() {
    for (const inp of this._inputsMap.values()) {
      inp?.delete?.();
    }
    this._inputsMap.clear();
    this._smInstance?.delete?.();
    this._linearAnim?.delete?.();
    this._artboard?.delete?.();
    this._file?.delete?.();
    this._smInstance = null;
    this._linearAnim = null;
    this._artboard = null;
    this._file = null;
  }
}

/**
 * Convenience factory creating a `RiveBridge` instance (calls `init()` automatically if `autoInit` is true).
 * @param {ConstructorParameters<typeof RiveBridge>[0] & { autoInit?: boolean }} [options]
 */
export async function createRiveBridge(options = {}) {
  const bridge = new RiveBridge(options);
  if (options.autoInit !== false) {
    await bridge.init();
  }
  return bridge;
}
