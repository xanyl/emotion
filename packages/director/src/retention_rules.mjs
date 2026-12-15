/**
 * @module @emotion-studio/director/retention
 * YouTube retention engineering rules, caption line-length enforcement,
 * 10-archetype cinema scene normalization, and manifest validation.
 */

export const CINEMA_ARCHETYPES = [
  'hook_kinetic',
  'dialogue_stage',
  'data_chart',
  'vs_split',
  'code_terminal',
  'timeline_flow',
  'callout_stat',
  'broll_kenburns',
  'manim_math',
  'motion_diagram',
];

export const VALID_TRANSITIONS = ['cut', 'zoom_punch', 'slide_left', 'flash'];

export const VALID_SFX = [
  'whoosh',
  'pop',
  'tap',
  'chalk',
  'paper',
  'footstep',
  'sparkle',
  'thud',
  'bell',
  'chime',
  'riser',
  'swoosh_hit',
  'type_tick',
  'boom_sub',
  'ui_click',
];

export const VALID_EMOTIONS = [
  'neutral',
  'happy',
  'excited',
  'warm',
  'curious',
  'sad',
  'angry',
  'dramatic',
  'surprised',
  'skeptical',
  'whisper',
  'thinking',
  'worried',
];

export const VALID_SPEAKERS = ['nova', 'atlas', 'narrator', 'sage', 'spark'];
export const VALID_CHARACTERS = ['nova', 'chalk', 'bit'];
export const VALID_RATIOS = ['16:9', '9:16'];
export const VALID_MOODS = ['auto', 'ambient_pad', 'curious_pluck', 'upbeat_pulse', 'calm_chords'];
export const VALID_CURVE_TYPES = ['exponential', 'logarithm', 'sine', 'parabola', 'logistic'];
export const VALID_NODE_ROLES = ['input', 'process', 'core', 'output', 'feedback'];

export const COLD_OPEN_MAX_SECONDS = 5.0;
export const BEAT_MIN_SECONDS = 2.5;
export const BEAT_MAX_SECONDS = 4.0;
export const MAX_CAPTION_CHARS_PER_LINE = 44;

/**
 * Wrap spoken text into concise caption lines <= maxChars per line.
 * Preserves all words unless a finite maxLines cap is explicitly provided.
 *
 * @param {string} text
 * @param {number} [maxChars=44]
 * @param {number} [maxLines=Infinity]
 * @returns {string[]}
 */
export function wrapCaptionLines(text, maxChars = MAX_CAPTION_CHARS_PER_LINE, maxLines = Infinity) {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  if (words.length === 0) return [];

  const lines = [];
  let current = '';

  for (const rawWord of words) {
    const word = rawWord.length > maxChars ? rawWord.slice(0, maxChars - 1) + '…' : rawWord;
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (!Number.isFinite(maxLines) || lines.length <= maxLines) return lines;

  // Only trim when caller explicitly requested a finite maxLines cap
  const capped = lines.slice(0, maxLines);
  const last = capped[maxLines - 1];
  if (last.length > maxChars - 3 && lines.length > maxLines) {
    capped[maxLines - 1] = last.slice(0, maxChars - 1).trimEnd() + '…';
  }
  return capped;
}

/**
 * Wrap text into a single newline-delimited string with every line <= 44 chars,
 * preserving all spoken words.
 * @param {string} text
 * @param {number} [maxChars=44]
 * @returns {string}
 */
export function formatConciseSpeechText(text, maxChars = MAX_CAPTION_CHARS_PER_LINE) {
  const lines = wrapCaptionLines(text, maxChars, Infinity);
  return lines.join('\n');
}

export function estimateSpeechDuration(text, minSec = BEAT_MIN_SECONDS, maxSec = BEAT_MAX_SECONDS) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  // Conversational YouTube pacing (~2.8 words/sec + 0.35s breath)
  const raw = words / 2.8 + 0.35;
  return Number(Math.min(maxSec, Math.max(minSec, raw)).toFixed(2));
}

function normalizeSfxList(sfxList, archetype) {
  const defaultByArchetype = {
    hook_kinetic: [
      { name: 'riser', time: 0.0, intensity: 0.85 },
      { name: 'boom_sub', time: 0.15, intensity: 0.9 },
    ],
    callout_stat: [
      { name: 'boom_sub', time: 0.05, intensity: 0.85 },
      { name: 'ui_click', time: 0.35, intensity: 0.65 },
    ],
    dialogue_stage: [{ name: 'swoosh_hit', time: 0.0, intensity: 0.72 }],
    broll_kenburns: [{ name: 'whoosh', time: 0.0, intensity: 0.68 }],
    vs_split: [{ name: 'swoosh_hit', time: 0.0, intensity: 0.8 }],
    data_chart: [
      { name: 'pop', time: 0.1, intensity: 0.7 },
      { name: 'ui_click', time: 0.45, intensity: 0.6 },
    ],
    code_terminal: [
      { name: 'type_tick', time: 0.1, intensity: 0.75 },
      { name: 'type_tick', time: 0.55, intensity: 0.7 },
      { name: 'type_tick', time: 1.0, intensity: 0.7 },
    ],
    manim_math: [
      { name: 'chalk', time: 0.05, intensity: 0.7 },
      { name: 'bell', time: 0.6, intensity: 0.6 },
    ],
    timeline_flow: [
      { name: 'swoosh_hit', time: 0.0, intensity: 0.72 },
      { name: 'pop', time: 0.5, intensity: 0.65 },
    ],
    motion_diagram: [
      { name: 'sparkle', time: 0.1, intensity: 0.78 },
      { name: 'chime', time: 0.55, intensity: 0.72 },
    ],
  };

  if (!Array.isArray(sfxList) || sfxList.length === 0) {
    return defaultByArchetype[archetype] || [{ name: 'swoosh_hit', time: 0.0, intensity: 0.7 }];
  }

  const cleaned = [];
  for (const item of sfxList) {
    if (!item || typeof item !== 'object') continue;
    const name = String(item.name || '').toLowerCase();
    if (!VALID_SFX.includes(name)) continue;
    cleaned.push({
      name,
      time: Math.max(0, Number(item.time ?? 0)),
      intensity: Math.min(1, Math.max(0.1, Number(item.intensity ?? 0.75))),
    });
  }
  return cleaned.length > 0 ? cleaned : defaultByArchetype[archetype] || [{ name: 'swoosh_hit', time: 0.0, intensity: 0.7 }];
}

const KNOWN_FORMULA_VARIABLES = new Map([
  ['r_s', 'Horizon radius'],
  ['G', 'Gravity constant'],
  ['M', 'Core mass'],
  ['c', 'Speed of light'],
  ['Δv', 'Velocity budget'],
  ['I_sp', 'Engine efficiency'],
  ['g₀', 'Surface gravity'],
  ['m₀', 'Wet liftoff mass'],
  ['m_f', 'Dry empty mass'],
  ['Q', 'Query vector'],
  ['K', 'Key matrix'],
  ['V', 'Value payload'],
  ['d_k', 'Head dimension'],
  ['P', 'Initial principal'],
  ['r', 'Growth rate'],
  ['n', 'Periods per year'],
  ['t', 'Elapsed time'],
  ['A', 'Amplitude / Value'],
  ['T', 'Cycle period'],
  ['B', 'Baseline offset'],
  ['LTV', 'Lifetime value'],
  ['ARPU', 'Monthly revenue'],
  ['Churn', 'Drop-off rate'],
  ['h', 'Hit probability'],
  ['V₀', 'Initial value'],
  ['i', 'Inflation rate'],
  ['α', '|0⟩ amplitude'],
  ['β', '|1⟩ amplitude'],
  ['λ', 'Decay rate'],
  ['ω', 'Angular frequency'],
  ['x', 'Input driver'],
]);

function inferCurveType(text) {
  const s = String(text || '').toLowerCase();
  if (/\bln\b|\blog\b|logarithm|entropy|decibel|tsiolkovsky|binary search|b-tree|cache/.test(s)) {
    return 'logarithm';
  }
  if (/\bsin\b|\bcos\b|wave|oscillat|circadian|ultradian|sleep|frequency|photon|qubit|superposition|acoust|harmon/.test(s)) {
    return 'sine';
  }
  if (/\bsoftmax\b|logistic|sigmoid|carrying capacity|saturation|s-curve|adoption|churn|ltv|crispr|enzyme|attention/.test(s)) {
    return 'logistic';
  }
  if (/\^2|²|parabola|quadratic|gravity|schwarzschild|kinetic|escape|inverse square|horizon|orbit/.test(s)) {
    return 'parabola';
  }
  if (/exponential|compound|interest|inflation|decay|half-life|e\^|\^\s*t|\*\*|doubling/.test(s)) {
    return 'exponential';
  }
  return 'logistic';
}

function defaultAxisLabelsForCurve(curveType) {
  switch (curveType) {
    case 'logarithm':
      return { x: 'Scale Ratio (x)', y: 'Log Gain' };
    case 'sine':
      return { x: 'Phase / Time (t)', y: 'Wave Amplitude' };
    case 'parabola':
      return { x: 'Input Radius (x)', y: 'Quadratic Curvature' };
    case 'exponential':
      return { x: 'Time Horizon (t)', y: 'Compound Output' };
    case 'logistic':
    default:
      return { x: 'Signal / Effort (x)', y: 'System Yield' };
  }
}

function defaultFormulaForCurve(curveType) {
  switch (curveType) {
    case 'logarithm':
      return 'y = k · ln(x / x₀)';
    case 'sine':
      return 'y(t) = A · sin(2πt / T) + B';
    case 'parabola':
      return 'y(x) = a · x² + c';
    case 'exponential':
      return 'A(t) = P · (1 + r)^t';
    case 'logistic':
    default:
      return 'S(t) = K / (1 + e^(-r(t - t₀)))';
  }
}

function extractVariablesFromFormula(formula, curveType) {
  const f = String(formula || '');
  const found = [];
  const seen = new Set();

  for (const [sym, label] of KNOWN_FORMULA_VARIABLES.entries()) {
    if (f.includes(sym) && !seen.has(sym)) {
      seen.add(sym);
      found.push({ symbol: sym, label, highlight: found.length === 0 });
      if (found.length >= 4) break;
    }
  }

  if (found.length >= 2) return found;

  const fallbackByCurve = {
    logarithm: [
      { symbol: 'x', label: 'Input ratio', highlight: true },
      { symbol: 'k', label: 'Scaling constant', highlight: false },
      { symbol: 'y', label: 'Diminishing gain', highlight: false },
    ],
    sine: [
      { symbol: 'T', label: 'Cycle period', highlight: true },
      { symbol: 'A', label: 'Peak amplitude', highlight: false },
      { symbol: 't', label: 'Elapsed time', highlight: false },
    ],
    parabola: [
      { symbol: 'x', label: 'Primary variable', highlight: true },
      { symbol: 'a', label: 'Curvature gain', highlight: false },
      { symbol: 'y', label: 'Squared response', highlight: false },
    ],
    exponential: [
      { symbol: 't', label: 'Time in exponent', highlight: true },
      { symbol: 'r', label: 'Compounding rate', highlight: false },
      { symbol: 'P', label: 'Starting base', highlight: false },
    ],
    logistic: [
      { symbol: 'r', label: 'Growth steepness', highlight: true },
      { symbol: 'K', label: 'Carrying limit', highlight: false },
      { symbol: 't₀', label: 'Inflection point', highlight: false },
    ],
  };

  return fallbackByCurve[curveType] || fallbackByCurve.logistic;
}

function normalizeVariablesList(rawVars, formula, curveType) {
  if (Array.isArray(rawVars) && rawVars.length > 0) {
    const normalized = [];
    for (const item of rawVars) {
      if (typeof item === 'string') {
        const parts = item.split(/[:=\-–]/);
        const symbol = String(parts[0] || '').trim();
        const label = String(parts.slice(1).join(' ') || symbol).trim();
        if (symbol) normalized.push({ symbol, label, highlight: normalized.length === 0 });
      } else if (item && typeof item === 'object') {
        const symbol = String(item.symbol || item.sym || item.name || '').trim();
        const label = String(item.label || item.meaning || item.description || symbol).trim();
        if (symbol) {
          normalized.push({
            symbol,
            label,
            highlight: Boolean(item.highlight),
          });
        }
      }
    }
    if (normalized.length > 0) {
      if (!normalized.some((v) => v.highlight)) {
        normalized[0].highlight = true;
      }
      return normalized.slice(0, 4);
    }
  }
  return extractVariablesFromFormula(formula, curveType);
}

function buildDefaultDerivationSteps(formula, curveType, topicTitle) {
  const byCurve = {
    logarithm: [
      `Start with the governing relation ${formula}`,
      'Early ratio gains jump steeply before flattening',
      `Optimize the ratio to maximize ${topicTitle || 'output'}`,
    ],
    sine: [
      `Model periodic oscillation via ${formula}`,
      'Period T locks the rise-and-fall rhythm',
      'Align action with crests instead of fighting dips',
    ],
    parabola: [
      `Relate curvature quadratically via ${formula}`,
      'Doubling the input multiplies response fourfold',
      'Pinpoint the threshold where curvature dominates',
    ],
    exponential: [
      `Compound each step using ${formula}`,
      'Early growth looks flat before the knee bends',
      'Uninterrupted time in the exponent drives scale',
    ],
    logistic: [
      `Track constrained growth via ${formula}`,
      'Feedback accelerates past the inflection point',
      'System stabilizes smoothly at capacity K',
    ],
  };
  return byCurve[curveType] || byCurve.logistic;
}

function normalizeManimMathProps(scene, topicTitle) {
  const rawFormula = String(scene.formula || '').trim();
  const isPlaceholderFormula = !rawFormula || /^(tbd|placeholder|formula|none|n\/a)$/i.test(rawFormula);
  const rawCurve = String(scene.curveType || '').toLowerCase().trim();
  const inferredCurve = inferCurveType(`${rawFormula} ${scene.title || ''} ${scene.subtitle || ''} ${topicTitle || ''}`);
  const curveType = VALID_CURVE_TYPES.includes(rawCurve) ? rawCurve : inferredCurve;
  const formula = isPlaceholderFormula ? defaultFormulaForCurve(curveType) : rawFormula;
  const variables = normalizeVariablesList(scene.variables, formula, curveType);

  const rawSteps = Array.isArray(scene.derivationSteps) && scene.derivationSteps.length > 0
    ? scene.derivationSteps
    : Array.isArray(scene.bullets) && scene.bullets.length > 0
      ? scene.bullets
      : null;
  const derivationSteps = rawSteps
    ? rawSteps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
    : buildDefaultDerivationSteps(formula, curveType, topicTitle);

  const axisLabels =
    scene.axisLabels && typeof scene.axisLabels === 'object' && scene.axisLabels.x && scene.axisLabels.y
      ? { x: String(scene.axisLabels.x).trim(), y: String(scene.axisLabels.y).trim() }
      : defaultAxisLabelsForCurve(curveType);

  return {
    manimScene: scene.manimScene || 'EmotionShowcaseScene',
    formula,
    curveType,
    variables,
    derivationSteps: derivationSteps.length > 0 ? derivationSteps : buildDefaultDerivationSteps(formula, curveType, topicTitle),
    axisLabels,
  };
}

function normalizeMotionDiagramProps(scene, topicTitle, fallbackSteps) {
  const rawNodes = Array.isArray(scene.nodes) ? scene.nodes : [];
  const nodes = [];
  const usedIds = new Set();

  for (let i = 0; i < rawNodes.length; i++) {
    const n = rawNodes[i];
    if (!n || typeof n !== 'object') continue;
    const baseId = String(n.id || `node-${i + 1}`).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || `node-${i + 1}`;
    const id = usedIds.has(baseId) ? `${baseId}-${i + 1}` : baseId;
    usedIds.add(id);
    const label = String(n.label || n.title || `Stage ${i + 1}`).trim();
    const sublabel = String(n.sublabel || n.detail || n.description || '').trim();
    const defaultRole = i === 0 ? 'input' : i === rawNodes.length - 1 ? 'output' : i === 1 ? 'core' : 'process';
    const rawRole = String(n.role || '').toLowerCase().trim();
    const role = VALID_NODE_ROLES.includes(rawRole) ? rawRole : defaultRole;
    nodes.push({ id, label, ...(sublabel ? { sublabel } : {}), role });
  }

  if (nodes.length < 2) {
    const sourceSteps =
      Array.isArray(fallbackSteps) && fallbackSteps.length > 0
        ? fallbackSteps
        : Array.isArray(scene.steps) && scene.steps.length > 0
          ? scene.steps
          : Array.isArray(scene.bullets) && scene.bullets.length > 0
            ? scene.bullets
            : null;

    nodes.length = 0;
    usedIds.clear();

    if (sourceSteps) {
      sourceSteps.slice(0, 5).forEach((st, idx, arr) => {
        const obj = typeof st === 'string' ? { title: st, detail: '' } : st || {};
        const id = `stage-${idx + 1}`;
        usedIds.add(id);
        const role = idx === 0 ? 'input' : idx === arr.length - 1 ? 'output' : idx === 1 ? 'core' : 'process';
        nodes.push({
          id,
          label: String(obj.label || obj.title || `Stage ${idx + 1}`).trim(),
          sublabel: String(obj.sublabel || obj.detail || obj.description || '').trim() || `${topicTitle || 'System'} step`,
          role,
        });
      });
    } else {
      const cleanTopic = String(topicTitle || 'System').trim();
      nodes.push(
        { id: 'trigger', label: 'Input Signal', sublabel: `${cleanTopic} trigger`, role: 'input' },
        { id: 'mechanism', label: 'Core Engine', sublabel: 'Constraint & routing', role: 'core' },
        { id: 'amplify', label: 'Feedback Loop', sublabel: 'Nonlinear gain', role: 'process' },
        { id: 'outcome', label: 'System Output', sublabel: 'Measurable shift', role: 'output' },
      );
      nodes.forEach((n) => usedIds.add(n.id));
    }
  }

  const rawEdges = Array.isArray(scene.edges) ? scene.edges : [];
  const edges = [];
  for (const e of rawEdges) {
    if (!e || typeof e !== 'object') continue;
    const from = String(e.from || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    const to = String(e.to || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    if (usedIds.has(from) && usedIds.has(to) && from !== to) {
      edges.push({
        from,
        to,
        label: String(e.label || 'feeds').trim(),
      });
    }
  }

  if (edges.length === 0) {
    const defaultLabels = ['triggers', 'transforms', 'drives', 'loops'];
    for (let i = 0; i < nodes.length - 1; i++) {
      edges.push({
        from: nodes[i].id,
        to: nodes[i + 1].id,
        label: defaultLabels[i % defaultLabels.length],
      });
    }
    if (nodes.length >= 3) {
      edges.push({
        from: nodes[nodes.length - 1].id,
        to: nodes[1].id,
        label: 'feedback',
      });
    }
  }

  const timelineSteps =
    Array.isArray(fallbackSteps) && fallbackSteps.length > 0
      ? fallbackSteps
      : nodes.slice(0, 4).map((n, idx) => ({
          step: String(idx + 1).padStart(2, '0'),
          title: n.label,
          detail: n.sublabel || n.role,
        }));

  return { nodes, edges, timelineSteps };
}

function defaultArchetypeProps(archetype, scene, topicTitle) {
  const title = scene.title || topicTitle || 'Key Insight';
  const props = {};

  if (archetype === 'dialogue_stage') {
    props.secondaryCharacter = VALID_CHARACTERS.includes(scene.secondaryCharacter)
      ? scene.secondaryCharacter
      : scene.character === 'nova'
        ? 'bit'
        : 'nova';
    props.secondarySpeaker = VALID_SPEAKERS.includes(scene.secondarySpeaker)
      ? scene.secondarySpeaker
      : scene.speaker === 'atlas'
        ? 'nova'
        : 'atlas';
  }

  if (archetype === 'data_chart') {
    props.chartData = scene.chartData && Array.isArray(scene.chartData.points) && scene.chartData.points.length > 0
      ? scene.chartData
      : {
          type: 'bar',
          title,
          unit: '%',
          points: [
            { label: 'Baseline', value: 24 },
            { label: 'Phase 2', value: 58 },
            { label: 'Peak', value: 91, highlight: true },
          ],
        };
  }

  if (archetype === 'vs_split') {
    props.vsData = scene.vsData && scene.vsData.leftLabel && scene.vsData.rightLabel
      ? scene.vsData
      : {
          leftLabel: 'Common Myth',
          leftPoints: ['Linear intuition', 'Ignores feedback'],
          rightLabel: 'Actual Mechanism',
          rightPoints: ['Exponential curve', 'Compounding gain'],
          winner: 'right',
        };
  }

  if (archetype === 'code_terminal') {
    props.codeSnippet = scene.codeSnippet && Array.isArray(scene.codeSnippet.lines) && scene.codeSnippet.lines.length > 0
      ? scene.codeSnippet
      : {
          language: 'python',
          filename: 'model.py',
          lines: [
            `def simulate(topic="${String(topicTitle || 'system').toLowerCase().slice(0, 18)}"):`,
            '    signal = gain * feedback_loop',
            '    return round(signal, 3)',
          ],
        };
  }

  if (archetype === 'timeline_flow') {
    props.timelineSteps = Array.isArray(scene.timelineSteps) && scene.timelineSteps.length > 0
      ? scene.timelineSteps
      : [
          { step: '01', title: 'Trigger', detail: 'Initial imbalance' },
          { step: '02', title: 'Cascade', detail: 'Rapid amplification' },
          { step: '03', title: 'Outcome', detail: 'Measurable shift' },
        ];
  }

  if (archetype === 'motion_diagram') {
    const diagramProps = normalizeMotionDiagramProps(scene, topicTitle, scene.timelineSteps);
    props.nodes = diagramProps.nodes;
    props.edges = diagramProps.edges;
    props.timelineSteps = diagramProps.timelineSteps;
  }

  if (archetype === 'callout_stat') {
    props.statValue = String(scene.statValue || '90%');
    props.statLabel = String(scene.statLabel || `${title} impact`);
  }

  if (archetype === 'broll_kenburns') {
    props.brollQuery = String(scene.brollQuery || topicTitle || title);
    if (scene.brollImage) {
      props.brollImage = scene.brollImage;
    }
  }

  if (archetype === 'manim_math') {
    Object.assign(props, normalizeManimMathProps(scene, topicTitle));
  }

  return props;
}

function formatTimestampMmSs(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function sanitizeHeadline(text) {
  let out = String(text || '').replace(/\s+/g, ' ').trim();
  // Collapse accidental repeated interrogatives ("Why Why ...", "How How ...")
  out = out.replace(/\b(why|how|what|when|where)\s+\1\b/gi, '$1');
  // Avoid awkward "About Why/How ..." phrasing
  out = out.replace(/\babout\s+(why|how|what)\b/gi, '$1');
  return out;
}

function buildDefaultYoutubeTitles(topicTitle, baseTitle, totalDuration) {
  const cleanTopic = sanitizeHeadline(topicTitle);
  const cleanBase = sanitizeHeadline(baseTitle || cleanTopic);
  const isInterrogative = /^(why|how|what|when|where)\b/i.test(cleanTopic);
  const strippedCopula = cleanTopic.replace(/^(what\s+is|what\s+are|what's)\s+/i, '').trim();
  const hasCopulaNoun = strippedCopula !== cleanTopic && strippedCopula.length > 0;

  if (hasCopulaNoun) {
    return [
      `${cleanBase} (${Math.round(totalDuration)}s Breakdown)`,
      `The Hidden Mechanism Driving ${strippedCopula}`,
      `Why Most People Misread ${strippedCopula}`,
    ];
  }

  if (isInterrogative) {
    return [
      cleanBase !== cleanTopic ? cleanBase : `${cleanTopic} (${Math.round(totalDuration)}s Breakdown)`,
      `What Most Explanations Miss: ${cleanTopic}`,
      `${cleanTopic} — Explained Visually`,
    ];
  }

  return [
    cleanBase !== cleanTopic ? cleanBase : `How ${cleanTopic} Actually Works`,
    `The Hidden Rule Behind ${cleanTopic}`,
    `Why Most People Misread ${cleanTopic}`,
  ];
}

/**
 * Normalize and enforce retention rules on any candidate manifest.
 * Guarantees 0-5s cold open, 2.5-4s beats, <=44-char caption lines,
 * all structured archetype props, shortRange, and YouTube SEO seed.
 *
 * @param {Object} rawManifest
 * @param {Object} [opts]
 * @returns {Object} Enforced manifest
 */
export function enforceRetentionRules(rawManifest, opts = {}) {
  const topicTitle = String(rawManifest.topic || rawManifest.title || opts.topic || 'Explainer').trim();
  const ratio = VALID_RATIOS.includes(rawManifest.ratio) ? rawManifest.ratio : (opts.ratio || '16:9');
  const fps = [24, 30, 60].includes(Number(rawManifest.fps)) ? Number(rawManifest.fps) : 30;
  const rootEngine = ['remotion', 'hybrid', 'motion-canvas', 'manim', 'drawn', 'rive'].includes(rawManifest.engine)
    ? rawManifest.engine
    : (opts.engine || 'remotion');
  const defaultSpeaker = VALID_SPEAKERS.includes(rawManifest.speaker) ? rawManifest.speaker : 'nova';
  const defaultEmotion = VALID_EMOTIONS.includes(rawManifest.emotion) ? rawManifest.emotion : 'curious';
  const defaultCharacter = VALID_CHARACTERS.includes(rawManifest.character) ? rawManifest.character : 'nova';

  const inputScenes = Array.isArray(rawManifest.scenes) && rawManifest.scenes.length > 0
    ? rawManifest.scenes
    : [];

  let cursor = 0;
  const scenes = inputScenes.map((rawSc, idx) => {
    const archetype = idx === 0
      ? 'hook_kinetic'
      : CINEMA_ARCHETYPES.includes(rawSc.archetype)
        ? rawSc.archetype
        : CINEMA_ARCHETYPES[idx % CINEMA_ARCHETYPES.length];

    const character = VALID_CHARACTERS.includes(rawSc.character) ? rawSc.character : defaultCharacter;
    const speaker = VALID_SPEAKERS.includes(rawSc.speaker) ? rawSc.speaker : defaultSpeaker;
    const emotion = idx === 0 && !rawSc.emotion
      ? 'excited'
      : VALID_EMOTIONS.includes(rawSc.emotion)
        ? rawSc.emotion
        : defaultEmotion;

    const rawText = String(rawSc.text || rawSc.narration || rawSc.subtitle || rawSc.title || topicTitle).trim();
    const captionLines = wrapCaptionLines(rawText, MAX_CAPTION_CHARS_PER_LINE, Infinity);
    const text = captionLines.join('\n');

    const rawDur = Number(rawSc.duration);
    const duration = Number.isFinite(rawDur)
      ? Number(Math.min(idx === 0 ? COLD_OPEN_MAX_SECONDS : BEAT_MAX_SECONDS, Math.max(BEAT_MIN_SECONDS, rawDur)).toFixed(2))
      : estimateSpeechDuration(text, BEAT_MIN_SECONDS, idx === 0 ? 3.8 : BEAT_MAX_SECONDS);

    const start = Number(cursor.toFixed(2));
    const end = Number((cursor + duration).toFixed(2));
    cursor = end;

    const transition = VALID_TRANSITIONS.includes(rawSc.transition)
      ? rawSc.transition
      : idx === 0
        ? 'zoom_punch'
        : VALID_TRANSITIONS[idx % VALID_TRANSITIONS.length];

    let sceneEngine = rawSc.engine;
    if (rootEngine === 'hybrid') {
      if (archetype === 'manim_math') sceneEngine = 'manim';
      else if (archetype === 'motion_diagram') sceneEngine = 'motion-canvas';
      else sceneEngine = sceneEngine || 'remotion';
    } else {
      sceneEngine = rootEngine;
    }

    const extraProps = defaultArchetypeProps(archetype, { ...rawSc, character, speaker }, topicTitle);

    return {
      ...rawSc,
      id: String(rawSc.id || `scene-${idx + 1}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      title: String(rawSc.title || `Beat ${idx + 1}`).trim(),
      subtitle: String(rawSc.subtitle || '').trim(),
      archetype,
      engine: sceneEngine,
      character,
      speaker,
      emotion,
      text,
      captionLines,
      start,
      end,
      duration,
      pauseAfter: Number(Math.min(0.25, Math.max(0.08, Number(rawSc.pauseAfter ?? 0.12))).toFixed(2)),
      transition,
      sfx: normalizeSfxList(rawSc.sfx, archetype),
      ...extraProps,
    };
  });

  const totalDuration = Number(cursor.toFixed(2));

  // Build high-retention 9:16 shortRange (15s-30s starting with 0-5s cold-open hook)
  let shortEnd = 0;
  const shortSceneIds = [];
  for (const sc of scenes) {
    if (shortEnd >= 24 && shortSceneIds.length >= 4) break;
    shortSceneIds.push(sc.id);
    shortEnd = sc.end;
  }
  const shortRange = rawManifest.shortRange && typeof rawManifest.shortRange === 'object'
    ? {
        start: Number(rawManifest.shortRange.start ?? 0),
        end: Number(rawManifest.shortRange.end ?? Math.min(totalDuration, Math.max(shortEnd, 15))),
        duration: Number(((rawManifest.shortRange.end ?? shortEnd) - (rawManifest.shortRange.start ?? 0)).toFixed(2)),
        hookSceneId: rawManifest.shortRange.hookSceneId || scenes[0]?.id || 'scene-1',
        sceneIds: Array.isArray(rawManifest.shortRange.sceneIds) && rawManifest.shortRange.sceneIds.length > 0
          ? rawManifest.shortRange.sceneIds
          : shortSceneIds,
      }
    : {
        start: 0,
        end: Number(shortEnd.toFixed(2)),
        duration: Number(shortEnd.toFixed(2)),
        hookSceneId: scenes[0]?.id || 'scene-1',
        sceneIds: shortSceneIds,
      };

  // Build YouTube SEO seed
  const baseTitle = sanitizeHeadline(rawManifest.title || topicTitle);
  const chapters = scenes.map((sc) => ({
    time: formatTimestampMmSs(sc.start),
    seconds: sc.start,
    title: sc.title,
  }));

  const defaultTitles = buildDefaultYoutubeTitles(topicTitle, baseTitle, totalDuration);
  const ytSeed = rawManifest.youtube && typeof rawManifest.youtube === 'object'
    ? rawManifest.youtube
    : {};

  const youtube = {
    titles: (Array.isArray(ytSeed.titles) && ytSeed.titles.length >= 3
      ? ytSeed.titles.slice(0, 3)
      : defaultTitles
    ).map((t) => sanitizeHeadline(t)),
    description:
      ytSeed.description ||
      `${baseTitle}\n\nChapters:\n${chapters.map((c) => `${c.time} ${c.title}`).join('\n')}`,
    tags: Array.isArray(ytSeed.tags) && ytSeed.tags.length > 0
      ? ytSeed.tags
      : [topicTitle.toLowerCase(), 'explainer', 'animation', 'science', 'shorts'],
    pinnedCommentHook:
      ytSeed.pinnedCommentHook || `What surprised you most about ${topicTitle}? Drop your take below!`,
    chapters,
  };

  const musicMood = VALID_MOODS.includes(rawManifest.music?.mood)
    ? rawManifest.music.mood
    : 'upbeat_pulse';

  const manifest = {
    title: baseTitle,
    subtitle: String(rawManifest.subtitle || `${topicTitle} — Visual Breakdown`).trim(),
    topic: topicTitle,
    ...(rawManifest.series ? { series: rawManifest.series } : {}),
    ...(rawManifest.episodeNumber !== undefined ? { episodeNumber: rawManifest.episodeNumber } : {}),
    ratio,
    fps,
    engine: rootEngine,
    character: defaultCharacter,
    speaker: defaultSpeaker,
    emotion: defaultEmotion,
    durationSeconds: totalDuration,
    targetLufs: -16.0,
    targetTp: -1.5,
    music: {
      mood: musicMood,
      bpm: Number(rawManifest.music?.bpm || 114),
      gainDb: Number(rawManifest.music?.gainDb ?? -14),
      duckDb: Number(rawManifest.music?.duckDb ?? -10),
    },
    scenes,
    shortRange,
    youtube,
    ...(rawManifest.meta ? { meta: rawManifest.meta } : {}),
  };

  manifest.retentionReport = validateRetentionManifest(manifest);
  return manifest;
}

/**
 * Validate a manifest against all retention engineering constraints.
 *
 * @param {Object} manifest
 * @returns {{ passed: boolean, score: number, coldOpenDuration: number, beatCount: number, avgBeatDuration: number, maxCaptionLineLength: number, archetypesUsed: string[], issues: string[], warnings: string[] }}
 */
export function validateRetentionManifest(manifest) {
  const issues = [];
  const warnings = [];
  const scenes = Array.isArray(manifest?.scenes) ? manifest.scenes : [];

  if (scenes.length === 0) {
    return {
      passed: false,
      score: 0,
      coldOpenDuration: 0,
      beatCount: 0,
      avgBeatDuration: 0,
      maxCaptionLineLength: 0,
      archetypesUsed: [],
      issues: ['Manifest has no scenes'],
      warnings: [],
    };
  }

  const first = scenes[0];
  const coldOpenDuration = Number(first.duration || (first.end - first.start) || 0);
  if (first.archetype !== 'hook_kinetic') {
    issues.push(`Scene 1 must use archetype "hook_kinetic" (found "${first.archetype}")`);
  }
  if (coldOpenDuration > COLD_OPEN_MAX_SECONDS || coldOpenDuration <= 0) {
    issues.push(`Cold open duration ${coldOpenDuration}s must be within (0, ${COLD_OPEN_MAX_SECONDS}s]`);
  }

  let maxCaptionLineLength = 0;
  let totalDur = 0;
  const archetypesUsed = new Set();

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    const dur = Number(sc.duration || (sc.end - sc.start) || 0);
    totalDur += dur;

    if (dur < BEAT_MIN_SECONDS || dur > (i === 0 ? COLD_OPEN_MAX_SECONDS : BEAT_MAX_SECONDS)) {
      issues.push(`Scene ${sc.id || i + 1} duration ${dur}s outside [2.5s, 4.0s] retention pacing`);
    }

    if (!CINEMA_ARCHETYPES.includes(sc.archetype)) {
      issues.push(`Scene ${sc.id || i + 1} has unknown archetype "${sc.archetype}"`);
    } else {
      archetypesUsed.add(sc.archetype);
    }

    const lines = String(sc.text || '').split(/\r?\n/);
    for (const line of lines) {
      if (line.length > maxCaptionLineLength) maxCaptionLineLength = line.length;
      if (line.length > MAX_CAPTION_CHARS_PER_LINE) {
        issues.push(`Scene ${sc.id || i + 1} caption line exceeds ${MAX_CAPTION_CHARS_PER_LINE} chars (${line.length})`);
      }
    }

    if (sc.archetype === 'manim_math') {
      if (!sc.formula || !String(sc.formula).trim()) {
        issues.push(`Scene ${sc.id || i + 1} (manim_math) missing formula`);
      }
      if (!VALID_CURVE_TYPES.includes(sc.curveType)) {
        issues.push(`Scene ${sc.id || i + 1} (manim_math) has invalid curveType "${sc.curveType}"`);
      }
      if (!Array.isArray(sc.variables) || sc.variables.length === 0) {
        issues.push(`Scene ${sc.id || i + 1} (manim_math) missing variables`);
      }
      if (!Array.isArray(sc.derivationSteps) || sc.derivationSteps.length === 0) {
        issues.push(`Scene ${sc.id || i + 1} (manim_math) missing derivationSteps`);
      }
    }

    if (sc.archetype === 'motion_diagram') {
      if (!Array.isArray(sc.nodes) || sc.nodes.length < 2) {
        issues.push(`Scene ${sc.id || i + 1} (motion_diagram) needs >= 2 structured nodes`);
      }
      if (!Array.isArray(sc.edges) || sc.edges.length === 0) {
        issues.push(`Scene ${sc.id || i + 1} (motion_diagram) missing edges`);
      }
    }
  }

  if (!manifest.shortRange || typeof manifest.shortRange.end !== 'number') {
    issues.push('Manifest missing shortRange for 9:16 Short extraction');
  }
  if (!manifest.youtube || !Array.isArray(manifest.youtube.titles) || manifest.youtube.titles.length < 1) {
    issues.push('Manifest missing youtube SEO metadata seed');
  }

  const missingArchetypes = CINEMA_ARCHETYPES.filter((a) => !archetypesUsed.has(a));
  if (missingArchetypes.length > 0) {
    warnings.push(`Missing archetypes: ${missingArchetypes.join(', ')}`);
  }

  const avgBeatDuration = Number((totalDur / scenes.length).toFixed(2));
  const penalty = issues.length * 15 + missingArchetypes.length * 3;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  return {
    passed: issues.length === 0,
    score,
    coldOpenDuration,
    beatCount: scenes.length,
    avgBeatDuration,
    maxCaptionLineLength,
    archetypesUsed: Array.from(archetypesUsed),
    issues,
    warnings,
  };
}
