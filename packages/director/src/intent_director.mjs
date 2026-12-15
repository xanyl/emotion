/**
 * @module @emotion-studio/director
 * Autonomous Intent & Retention Scriptwriter.
 * Converts even 2-3 word prompts into a 10-archetype high-retention YouTube screenplay
 * and storyboard manifest.json using free local Ollama, OpenAI-compatible env,
 * or a rich deterministic offline heuristic expander.
 */

import {
  CINEMA_ARCHETYPES,
  enforceRetentionRules,
  sanitizeHeadline,
} from './retention_rules.mjs';

const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';

const ACRONYM_MAP = new Map([
  ['ai', 'AI'],
  ['llm', 'LLM'],
  ['llms', 'LLMs'],
  ['gpu', 'GPU'],
  ['gpus', 'GPUs'],
  ['cpu', 'CPU'],
  ['ram', 'RAM'],
  ['ssd', 'SSD'],
  ['dna', 'DNA'],
  ['rna', 'RNA'],
  ['mrna', 'mRNA'],
  ['crispr', 'CRISPR'],
  ['api', 'API'],
  ['sql', 'SQL'],
  ['saas', 'SaaS'],
  ['pmf', 'PMF'],
  ['etf', 'ETF'],
  ['gdp', 'GDP'],
  ['cdn', 'CDN'],
  ['http', 'HTTP'],
]);

function toTitleCase(input) {
  const minor = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'to', 'for', 'at', 'by', 'vs', 'with']);
  return String(input || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word, idx) => {
      if (!word) return '';
      const lower = word.toLowerCase();
      if (ACRONYM_MAP.has(lower)) return ACRONYM_MAP.get(lower);
      if (idx > 0 && minor.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function isPluralPhrase(phrase) {
  const clean = String(phrase || '').trim().toLowerCase();
  const last = clean.split(/\s+/).pop() || '';
  if (!last.endsWith('s')) return false;
  if (/(ss|us|is|ics|news|series|mars|physics|chaos|cosmos)$/.test(last)) return false;
  return true;
}

function agreeVerb(subject, singularVerb, pluralVerb) {
  return isPluralPhrase(subject) ? pluralVerb : singularVerb;
}

function parsePromptTopic(rawPrompt, series, episodeNumber) {
  const cleanPrompt = String(rawPrompt || 'Hidden Mechanics').trim().replace(/[?!.]+$/g, '');
  const topic = sanitizeHeadline(toTitleCase(cleanPrompt));
  const lower = cleanPrompt.toLowerCase();
  const isInterrogative = /^(why|how|what|when|where)\b/i.test(lower);
  const subjectLower = lower
    .replace(/^(why\s+do|why\s+does|why\s+are|why\s+is|why|how\s+do|how\s+does|how\s+to|how|what\s+is|what\s+are|what|when|where)\s+/i, '')
    .trim() || lower;
  const isClause = isInterrogative && !/^(what\s+is|what\s+are)\b/i.test(lower);
  const subjectTitle = sanitizeHeadline(toTitleCase(subjectLower));
  const seriesPrefix = series ? `${series} Ep. ${episodeNumber || 1}: ` : '';
  return { cleanPrompt, topic, lower, isInterrogative, isClause, subjectLower, subjectTitle, seriesPrefix };
}

function detectTopicDomain(promptLower) {
  if (/\b(quantum comput\w*|qubit\w*|superposition|entanglement|shor|grover|zero knowledge|cryptograph\w*)\b/.test(promptLower)) {
    return 'ai_tech';
  }
  if (/\b(rocket\w*|stage\w*|propulsion|orbital|launch\w*|thruster\w*|delta-v|mars|moon|booster\w*|starship)\b/.test(promptLower)) {
    return 'aerospace';
  }
  if (/\b(black hole\w*|galax\w*|star|stars|universe|cosmos|gravit\w*|relativity|planet\w*|orbit\w*|space|quantum|photon\w*|fusion)\b/.test(promptLower)) {
    return 'space_physics';
  }
  if (/\b(startup\w*|founder\w*|business\w*|saas|market\w*|revenue|churn|pmf|venture\w*|product\w*)\b/.test(promptLower)) {
    return 'startups';
  }
  if (/\b(ai|llm\w*|transformer\w*|attention|neural|gpu\w*|code|python|rust|algorithm\w*|software|database\w*|cache\w*|caching|redis|compiler\w*|api\w*)\b/.test(promptLower)) {
    return 'ai_tech';
  }
  if (/\b(money|invest\w*|compound\w*|interest|wealth|inflation|stock\w*|econom\w*|finance|budget\w*|debt|fed|etf\w*)\b/.test(promptLower)) {
    return 'finance';
  }
  if (/\b(sleep\w*|brain\w*|dopamine|cell\w*|dna|rna|mrna|crispr|gene\w*|protein\w*|enzyme\w*|biolog\w*|biotech\w*|heart|muscle\w*|habit\w*|health|neuro\w*|immune|vaccine\w*)\b/.test(promptLower)) {
    return 'biology';
  }
  return 'general';
}

function buildTitleWithPrefix(seriesPrefix, topic, templateFn) {
  const trimmed = sanitizeHeadline(topic);
  if (/^(why|how|what|when|where)\b/i.test(trimmed)) {
    return `${seriesPrefix}${trimmed}`;
  }
  return sanitizeHeadline(`${seriesPrefix}${templateFn(trimmed)}`);
}

function clampYoutubeTitles(titles) {
  return titles.map((raw) => {
    const t = sanitizeHeadline(raw);
    if (t.length <= 70) return t;
    const cut = t.slice(0, 70);
    const lastSpace = cut.lastIndexOf(' ');
    return (lastSpace > 24 ? cut.slice(0, lastSpace) : cut).trimEnd();
  });
}

function buildSpaceBlueprint(ctx) {
  const { lower, topic, isClause, subjectLower, subjectTitle, seriesPrefix } = ctx;
  const breakVerb = agreeVerb(subjectLower, 'Breaks', 'Break');
  const bendVerb = agreeVerb(subjectLower, 'Bends', 'Bend');
  const workVerb = agreeVerb(subjectLower, 'Works', 'Work');
  const runVerb = agreeVerb(subjectLower, 'Runs', 'Run');

  if (/\b(quantum|photon|wave|fusion)\b/.test(lower)) {
    return {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `How ${t} Really ${workVerb}`),
      subtitle: 'Wave Interference, Energy Quanta & Limits',
      mood: 'ambient_pad',
      bpm: 110,
      youtubeTitles: clampYoutubeTitles(
        isClause
          ? [topic, `The Wave Equation Behind ${topic}`, 'Why Nature Computes With Waves, Not Points']
          : [
              `How ${subjectTitle} ${breakVerb} Classical Physics`,
              `The Wave Equation Behind ${subjectTitle}`,
              `Why ${subjectTitle} ${runVerb} on Pure Probability`,
            ],
      ),
      pinnedCommentHook: `Which part of ${subjectLower} feels most counterintuitive to you?`,
      tags: [subjectLower, 'physics', 'quantum', 'science explainer', 'animation'],
      hookText: `${subjectTitle} obeys waves, not tiny billiard balls.`,
      hookSub: '0-5s Cold Open · Wave Paradox',
      statValue: '10^-34 J·s',
      statLabel: 'Planck action scale governing every jump',
      statText: 'Energy arrives in discrete packets locked by Planck’s constant.',
      dialogueLine: 'Particles act like waves? Only until an interaction measures them!',
      brollQuery: `${subjectLower} wave interference physics`,
      brollText: 'Waves interfere constructively where paths reinforce each other.',
      vsData: {
        leftLabel: 'Classical Picture',
        leftPoints: ['Continuous energy', 'Exact point paths'],
        rightLabel: 'Quantum Reality',
        rightPoints: ['Discrete quanta', 'Wave amplitude math'],
        winner: 'right',
      },
      vsText: 'Classical intuition assumes points; nature computes with waves.',
      chartData: {
        type: 'bar',
        title: 'Relative Energy Scale (log units)',
        unit: 'eV',
        points: [
          { label: 'Thermal', value: 1 },
          { label: 'Visible Photon', value: 18 },
          { label: 'Nuclear Fusion', value: 94, highlight: true },
        ],
      },
      chartText: 'Higher frequency packs exponentially sharper energy per quantum.',
      codeSnippet: {
        language: 'python',
        filename: 'planck_quanta.py',
        lines: [
          'h = 6.626e-34',
          'def photon_energy(freq_hz):',
          '    return h * freq_hz',
        ],
      },
      codeText: 'Three lines tie wave frequency straight to discrete energy.',
      mathTitle: 'Planck–Einstein Wave Law',
      mathSubtitle: 'Discrete Energy & Phase Oscillation',
      formula: 'Ψ(x,t) = A · sin(k·x - ω·t)',
      curveType: 'sine',
      axisLabels: { x: 'Phase (kx - ωt)', y: 'Wave Amplitude Ψ' },
      variables: [
        { symbol: 'A', label: 'Peak wave amplitude', highlight: false },
        { symbol: 'ω', label: 'Angular frequency', highlight: true },
        { symbol: 'k', label: 'Spatial wave number', highlight: false },
      ],
      derivationSteps: [
        'Model state propagation as a harmonic wave Ψ(x,t)',
        'Frequency ω scales quantum energy via E = ħω',
        'Square amplitude |Ψ|² gives detection probability',
      ],
      mathText: 'Wave frequency sets energy while squared height sets odds.',
      timelineSteps: [
        { step: '01', title: 'Emit Wave', detail: 'Coherent phase spreads out' },
        { step: '02', title: 'Interfere', detail: 'Paths cancel or amplify' },
        { step: '03', title: 'Collapse', detail: 'Single discrete detection' },
      ],
      timelineText: 'Waves spread, paths interfere, and measurement locks one result.',
      diagramTitle: `${subjectTitle} Wave Pipeline`,
      diagramSubtitle: '4-Node Quantum Architecture',
      diagramNodes: [
        { id: 'emit', label: 'Source Quanta', sublabel: 'Initial wave packet', role: 'input' },
        { id: 'phase', label: 'Phase Evolution', sublabel: 'Harmonic oscillation', role: 'process' },
        { id: 'interfere', label: 'Interference', sublabel: 'Paths add or cancel', role: 'core' },
        { id: 'detect', label: 'Detector Hit', sublabel: 'Discrete energy E=hf', role: 'output' },
      ],
      diagramEdges: [
        { from: 'emit', to: 'phase', label: 'propagates' },
        { from: 'phase', to: 'interfere', label: 'overlaps' },
        { from: 'interfere', to: 'detect', label: 'collapses' },
      ],
      payoffText: 'The universe isn’t fuzzy by mistake—it computes with waves.',
    };
  }

  return {
    title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Why ${t} ${breakVerb} Intuition`),
    subtitle: 'Gravity, Time Dilation & Cosmic Limits',
    mood: 'ambient_pad',
    bpm: 108,
    youtubeTitles: clampYoutubeTitles(
      isClause
        ? [topic, `The Gravity Paradox Behind ${topic}`, 'Stop Picturing Space Curvature Like This']
        : [
            `What Really Happens Near ${subjectTitle}`,
            `Why ${subjectTitle} ${bendVerb} Time Before Space`,
            `Stop Picturing ${subjectTitle} Like This`,
          ],
    ),
    pinnedCommentHook: `Would you ever cross the horizon of ${subjectLower}? Why or why not?`,
    tags: [subjectLower, 'astrophysics', 'relativity', 'space', 'explainer'],
    hookText: `Fall toward ${subjectLower}—and time itself bends first.`,
    hookSub: '0-5s Cold Open · Curiosity Gap',
    statValue: '99.9%',
    statLabel: 'Mass locked behind the horizon',
    statText: 'Almost all gravity locks inside an invisible boundary.',
    dialogueLine: 'Nothing escapes, not even light? Wait—look at Hawking radiation.',
    brollQuery: `${subjectLower} deep space telescope`,
    brollText: 'Extreme curvature turns space and time inside out.',
    vsData: {
      leftLabel: 'Sci-Fi Myth',
      leftPoints: ['Cosmic vacuum cleaner', 'Instant spaghettification'],
      rightLabel: 'General Relativity',
      rightPoints: ['Normal orbit outside', 'Time slows near horizon'],
      winner: 'right',
    },
    vsText: 'Movies paint them as vacuums. Gravity actually acts like any star.',
    chartData: {
      type: 'bar',
      title: 'Relative Escape Velocity (% of c)',
      unit: '%',
      points: [
        { label: 'Earth', value: 0.004 },
        { label: 'Neutron Star', value: 66 },
        { label: 'Event Horizon', value: 100, highlight: true },
      ],
    },
    chartText: 'Cross that line, and future paths point inward at light speed.',
    codeSnippet: {
      language: 'python',
      filename: 'schwarzschild.py',
      lines: [
        'G, c = 6.674e-11, 299_792_458',
        'def horizon_km(mass_kg):',
        '    return (2 * G * mass_kg) / (c ** 2) / 1000',
      ],
    },
    codeText: 'Three lines of Python compute the exact horizon radius.',
    mathTitle: 'Schwarzschild Horizon Law',
    mathSubtitle: 'Escape Velocity & Curvature Threshold',
    formula: 'r_s = 2GM / c²',
    curveType: 'parabola',
    axisLabels: { x: 'Mass Density (M/r)', y: 'Escape Curvature' },
    variables: [
      { symbol: 'r_s', label: 'Event horizon radius', highlight: true },
      { symbol: 'M', label: 'Collapsed core mass', highlight: false },
      { symbol: 'G', label: 'Gravity constant', highlight: false },
      { symbol: 'c', label: 'Speed of light', highlight: false },
    ],
    derivationSteps: [
      'Equate kinetic energy ½v² to potential GM/r',
      'Set escape speed v equal to light speed c',
      'Solve boundary radius r_s = 2GM / c²',
    ],
    mathText: 'Double the mass, and the horizon radius scales linearly.',
    timelineSteps: [
      { step: '01', title: 'Core Collapse', detail: 'Fuel runs out in milliseconds' },
      { step: '02', title: 'Horizon Forms', detail: 'Escape speed hits c' },
      { step: '03', title: 'Slow Evaporation', detail: 'Quantum radiation leaks energy' },
    ],
    timelineText: 'From rapid stellar collapse to slow quantum evaporation.',
    diagramTitle: 'Event Horizon Feedback Loop',
    diagramSubtitle: '4-Node Relativistic Pipeline',
    diagramNodes: [
      { id: 'collapse', label: 'Core Collapse', sublabel: 'Gravity beats fusion', role: 'input' },
      { id: 'horizon', label: 'Event Horizon', sublabel: 'Escape speed = c', role: 'core' },
      { id: 'dilation', label: 'Time Dilation', sublabel: 'Clocks freeze outside', role: 'process' },
      { id: 'hawking', label: 'Hawking Leak', sublabel: 'Slow thermal fade', role: 'output' },
    ],
    diagramEdges: [
      { from: 'collapse', to: 'horizon', label: 'compresses' },
      { from: 'horizon', to: 'dilation', label: 'warps time' },
      { from: 'horizon', to: 'hawking', label: 'radiates' },
    ],
    payoffText: 'The twist? That boundary stores info like a cosmic hologram.',
  };
}

function buildAerospaceBlueprint(ctx) {
  const { topic, subjectLower, subjectTitle, seriesPrefix } = ctx;
  const workVerb = agreeVerb(subjectLower, 'Works', 'Work');
  return {
    title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Why ${t} Actually ${workVerb}`),
    subtitle: 'Mass Fractions, Staging & Orbital Velocity',
    mood: 'upbeat_pulse',
    bpm: 118,
    youtubeTitles: clampYoutubeTitles([
      'Why Rockets Throw Away 90% of Their Mass',
      'The Brutal Logarithm Controlling Spaceflight',
      'Why Single-Stage Rockets Barely Reach Orbit',
    ]),
    pinnedCommentHook: 'Reusable boosters vs expendable upper stages — which wins long-term?',
    tags: [subjectLower, 'rockets', 'aerospace', 'orbital mechanics', 'physics'],
    hookText: 'Why drop half a rocket mid-flight? One equation forces it.',
    hookSub: 'Cold Open · Physics Paradox',
    statValue: '90%',
    statLabel: 'Liftoff mass that is pure propellant',
    statText: 'Ninety percent of liftoff weight is fuel—almost none is payload.',
    dialogueLine: 'Why not use one giant tank? Because dead metal steals delta-v!',
    brollQuery: `${subjectLower} orbital launch`,
    brollText: 'Every empty tank kilogram drags down the entire climb.',
    vsData: {
      leftLabel: 'Single Stage (SSTO)',
      leftPoints: ['Carries empty tanks', 'Tiny payload margin'],
      rightLabel: 'Multi-Stage Rocket',
      rightPoints: ['Drops dead mass', 'Exponential delta-v'],
      winner: 'right',
    },
    vsText: 'Hauling empty tanks to orbit is like racing with a bag of bricks.',
    chartData: {
      type: 'bar',
      title: 'Payload to Orbit (% of Liftoff Mass)',
      unit: '%',
      points: [
        { label: 'Single Stage', value: 0.8 },
        { label: '2-Stage', value: 3.4 },
        { label: '3-Stage', value: 4.5, highlight: true },
      ],
    },
    chartText: 'Dropping stage one quadruples payload mass before orbit.',
    codeSnippet: {
      language: 'python',
      filename: 'tsiolkovsky.py',
      lines: [
        'import math',
        'def delta_v(isp, m0, mf):',
        '    return isp * 9.81 * math.log(m0 / mf)',
      ],
    },
    codeText: 'In code, that logarithm punishes dead dry mass ruthlessly.',
    mathTitle: 'Tsiolkovsky Rocket Equation',
    mathSubtitle: 'Logarithmic Mass-Ratio Law',
    formula: 'Δv = I_sp · g₀ · ln(m₀ / m_f)',
    curveType: 'logarithm',
    axisLabels: { x: 'Mass Ratio (m₀ / m_f)', y: 'Delta-v (km/s)' },
    variables: [
      { symbol: 'Δv', label: 'Orbital velocity budget', highlight: true },
      { symbol: 'I_sp', label: 'Engine exhaust efficiency', highlight: false },
      { symbol: 'm₀', label: 'Wet liftoff mass', highlight: false },
      { symbol: 'm_f', label: 'Dry empty mass', highlight: false },
    ],
    derivationSteps: [
      'Integrate exhaust momentum as propellant burns off',
      'Dry mass m_f sits in the denominator of ln(m₀/m_f)',
      'Dropping spent tanks resets m_f so Δv climbs fast',
    ],
    mathText: 'Velocity scales with the natural log of the mass ratio.',
    timelineSteps: [
      { step: '01', title: 'Liftoff & Max-Q', detail: 'Punch through thick air' },
      { step: '02', title: 'MECO & Stage Sep', detail: 'Drop empty booster' },
      { step: '03', title: 'Orbital Insertion', detail: 'Hit 7.8 km/s sideways' },
    ],
    timelineText: 'Clear thick air, drop dead weight at MECO, sprint to orbit.',
    diagramTitle: `${subjectTitle} Staging Architecture`,
    diagramSubtitle: '4-Node Orbital Mass Loop',
    diagramNodes: [
      { id: 'liftoff', label: 'Max-Q Climb', sublabel: '90% fuel burn', role: 'input' },
      { id: 'meco', label: 'Stage Sep', sublabel: 'Jettison dry tank', role: 'core' },
      { id: 'vacuum', label: 'Vacuum Burn', sublabel: 'High-Isp nozzle', role: 'process' },
      { id: 'orbit', label: '7.8 km/s Orbit', sublabel: 'Payload deployed', role: 'output' },
    ],
    diagramEdges: [
      { from: 'liftoff', to: 'meco', label: 'depletes' },
      { from: 'meco', to: 'vacuum', label: 'sheds mass' },
      { from: 'vacuum', to: 'orbit', label: 'inserts' },
    ],
    payoffText: 'Reusable boosters mean dropping a stage no longer wastes it.',
  };
}

function buildAiTechBlueprint(ctx) {
  const { lower, topic, isClause, subjectLower, subjectTitle, seriesPrefix } = ctx;
  const workVerb = agreeVerb(subjectLower, 'Works', 'Work');

  if (/\b(quantum|qubit\w*|superposition|entanglement|shor|grover)\b/.test(lower)) {
    return {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `How ${t} Actually ${workVerb}`),
      subtitle: 'Qubits, Interference & Exponential State Space',
      mood: 'curious_pluck',
      bpm: 116,
      youtubeTitles: clampYoutubeTitles([
        `How ${subjectTitle} Solves Unreachable Math`,
        'Qubits Explained Without the Sci-Fi Hype',
        'Why 50 Qubits Outgrow Supercomputer RAM',
      ]),
      pinnedCommentHook: 'Which bottleneck hits quantum chips first: decoherence or error correction?',
      tags: [subjectLower, 'quantum computing', 'qubits', 'computer science', 'explainer'],
      hookText: 'Qubits don’t try every answer—they cancel wrong ones out.',
      hookSub: '0-5s Cold Open · Myth Buster',
      statValue: '2⁵⁰',
      statLabel: 'Amplitudes tracked by just fifty qubits',
      statText: 'Fifty qubits hold over a quadrillion paired amplitude states.',
      dialogueLine: 'So a qubit is 0 and 1 at once? Better: it carries wave phase!',
      brollQuery: 'quantum computer dilution refrigerator gold',
      brollText: 'Superconducting chips sit near absolute zero to guard phase.',
      vsData: {
        leftLabel: 'Classical Bit',
        leftPoints: ['Strict 0 or 1 state', 'Linear branch search'],
        rightLabel: 'Quantum Qubit',
        rightPoints: ['Complex wave phase', 'Constructive interference'],
        winner: 'right',
      },
      vsText: 'Classical bits flip switches; qubits steer interfering waves.',
      chartData: {
        type: 'bar',
        title: 'State Vector Memory Needed (log₁₀ bytes)',
        unit: 'log',
        points: [
          { label: '20 Qubits', value: 7 },
          { label: '35 Qubits', value: 11 },
          { label: '50 Qubits', value: 16, highlight: true },
        ],
      },
      chartText: 'Each added qubit doubles the state vector instantly.',
      codeSnippet: {
        language: 'python',
        filename: 'hadamard_gate.py',
        lines: [
          'inv_sqrt2 = 0.7071',
          'def hadamard(a, b):',
          '    return inv_sqrt2 * (a + b), inv_sqrt2 * (a - b)',
        ],
      },
      codeText: 'One matrix rotation puts a zero bit into balanced superposition.',
      mathTitle: 'Qubit Normalization Law',
      mathSubtitle: 'Phase Interference & Born Rule',
      formula: '|ψ⟩ = α|0⟩ + β|1⟩',
      curveType: 'sine',
      axisLabels: { x: 'Phase Angle (θ)', y: 'Probability Amplitude' },
      variables: [
        { symbol: 'α', label: '|0⟩ wave amplitude', highlight: false },
        { symbol: 'β', label: '|1⟩ wave amplitude', highlight: false },
        { symbol: '|ψ⟩', label: 'Interfering qubit state', highlight: true },
      ],
      derivationSteps: [
        'Initialize register cleanly in |0⟩ ground state',
        'Rotate amplitudes α, β with unitary gates',
        'Cancel wrong paths so |β|² spikes on readout',
      ],
      mathText: 'Phase rotations amplify right paths while wrong ones vanish.',
      timelineSteps: [
        { step: '01', title: 'Superpose', detail: 'Split amplitude via Hadamard' },
        { step: '02', title: 'Entangle', detail: 'Link multi-qubit phases' },
        { step: '03', title: 'Measure', detail: 'Collapse to crisp bitstring' },
      ],
      timelineText: 'Split amplitude, entangle phases, and read out the peak.',
      diagramTitle: 'Quantum Circuit Pipeline',
      diagramSubtitle: '4-Node Interference Flow',
      diagramNodes: [
        { id: 'init', label: 'Init |0⟩', sublabel: 'Cooled ground state', role: 'input' },
        { id: 'hadamard', label: 'Hadamard Gate', sublabel: 'Equal superposition', role: 'process' },
        { id: 'oracle', label: 'Phase Oracle', sublabel: 'Invert wrong paths', role: 'core' },
        { id: 'measure', label: 'Readout Bits', sublabel: 'Born probability', role: 'output' },
      ],
      diagramEdges: [
        { from: 'init', to: 'hadamard', label: 'prepares' },
        { from: 'hadamard', to: 'oracle', label: 'entangles' },
        { from: 'oracle', to: 'measure', label: 'amplifies' },
      ],
      payoffText: 'Noise is the real enemy—error correction unlocks scale.',
    };
  }

  if (/\b(cache\w*|caching|redis|cdn|latency|database\w*|index\w*|query|memory)\b/.test(lower)) {
    return {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Why ${t} Cuts Latency 100x`),
      subtitle: 'Memory Hierarchy, Hit Rates & Tail Latency',
      mood: 'curious_pluck',
      bpm: 120,
      youtubeTitles: clampYoutubeTitles(
        isClause
          ? [
              'Why Caching Cuts Tail Latency by 100x',
              'The Memory Hierarchy Trick Behind Fast Apps',
              'When Caching Breaks (And How Systems Fix It)',
            ]
          : [
              `Why ${subjectTitle} Cuts Latency by 100x`,
              'The Memory Hierarchy Trick Behind Fast Apps',
              'When Caching Breaks (And How Systems Fix It)',
            ],
      ),
      pinnedCommentHook: 'Cache invalidation or naming things — which actually bites harder?',
      tags: [subjectLower, 'system design', 'latency', 'databases', 'engineering'],
      hookText: 'One cache miss turns half a millisecond into fifty.',
      hookSub: '0-5s Cold Open · Systems Bottleneck',
      statValue: '100x',
      statLabel: 'Speed gap between RAM and SSD seeks',
      statText: 'Reading RAM is roughly a hundred times faster than disk.',
      dialogueLine: 'Just cache everything? Wait—stale writes corrupt state fast!',
      brollQuery: 'data center server rack fiber optics',
      brollText: 'Hot keys live in silicon SRAM while cold rows wait on disk.',
      vsData: {
        leftLabel: 'Cold Origin Query',
        leftPoints: ['Disk seek + index scan', '45 ms tail latency'],
        rightLabel: 'Hot Memory Cache',
        rightPoints: ['O(1) hash lookup', '0.4 ms response'],
        winner: 'right',
      },
      vsText: 'A hash lookup in RAM skips parsing, locks, and disk seeks.',
      chartData: {
        type: 'bar',
        title: 'Typical Read Latency (ms)',
        unit: 'ms',
        points: [
          { label: 'Hot RAM', value: 0.4, highlight: true },
          { label: 'NVMe SSD', value: 12 },
          { label: 'Cold Join', value: 48 },
        ],
      },
      chartText: 'Moving reads up one memory tier cuts latency by orders.',
      codeSnippet: {
        language: 'python',
        filename: 'read_through.py',
        lines: [
          'def fetch(key):',
          '    if key in ram: return ram[key]',
          '    ram[key] = db.query(key); return ram[key]',
        ],
      },
      codeText: 'Three lines guard your database from repeated identical reads.',
      mathTitle: 'Expected Memory Access Time',
      mathSubtitle: 'Hit Ratio vs Miss Penalty',
      formula: 'E[L] = h · L_fast + (1 - h) · L_slow',
      curveType: 'logarithm',
      axisLabels: { x: 'Cache Capacity (MB)', y: 'Hit Ratio Gain' },
      variables: [
        { symbol: 'h', label: 'Cache hit probability', highlight: true },
        { symbol: 'L_fast', label: 'RAM lookup time', highlight: false },
        { symbol: 'L_slow', label: 'Origin DB penalty', highlight: false },
      ],
      derivationSteps: [
        'Weight fast RAM speed by hit rate h',
        'Add miss penalty (1 - h) · L_slow',
        'Hit ratios follow Zipf log gains on hot keys',
      ],
      mathText: 'Even a five-percent miss spike dominates average latency.',
      timelineSteps: [
        { step: '01', title: 'Hash Key', detail: 'Check hot RAM map first' },
        { step: '02', title: 'Miss Backfill', detail: 'Fetch origin on cold miss' },
        { step: '03', title: 'TTL Evict', detail: 'Bound staleness & size' },
      ],
      timelineText: 'Check RAM first, backfill misses, and expire stale keys.',
      diagramTitle: 'Read-Through Cache Architecture',
      diagramSubtitle: '4-Node Request Routing Graph',
      diagramNodes: [
        { id: 'req', label: 'Client Read', sublabel: 'Incoming key lookup', role: 'input' },
        { id: 'cache', label: 'RAM Cache', sublabel: 'O(1) hash check', role: 'core' },
        { id: 'db', label: 'Origin DB', sublabel: 'Cold miss fallback', role: 'process' },
        { id: 'resp', label: 'Fast Reply', sublabel: 'Sub-ms payload', role: 'output' },
      ],
      diagramEdges: [
        { from: 'req', to: 'cache', label: 'probes' },
        { from: 'cache', to: 'resp', label: 'hit (0.4ms)' },
        { from: 'cache', to: 'db', label: 'miss' },
        { from: 'db', to: 'cache', label: 'backfills' },
      ],
      payoffText: 'Protect hot keys with smart TTLs, and databases breathe.',
    };
  }

  return {
    title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `How ${t} Actually ${workVerb}`),
    subtitle: 'Architecture, Parallelism & Signal Flow',
    mood: 'curious_pluck',
    bpm: 118,
    youtubeTitles: clampYoutubeTitles(
      isClause
        ? [topic, 'The Matrix Trick Powering Modern AI', 'Why GPUs Crushed Sequential Loops']
        : [
            `How ${subjectTitle} Replaced Sequential Loops`,
            `The Matrix Trick Powering ${subjectTitle}`,
            `Inside ${subjectTitle}: Why GPUs Love It`,
          ],
    ),
    pinnedCommentHook: `Which part of ${subjectLower} surprised you most—parallelism or attention routing?`,
    tags: [subjectLower, 'ai', 'transformers', 'machine learning', 'architecture'],
    hookText: `Everyone uses ${subjectLower}—yet few see the trick inside.`,
    hookSub: 'Cold Open · Under the Hood',
    statValue: '100x',
    statLabel: 'Parallel speedup on modern GPUs',
    statText: 'One design shift unlocked hundred-times faster training.',
    dialogueLine: 'Why couldn’t old models scale? They read one token at a time!',
    brollQuery: 'server cluster circuit board macro',
    brollText: 'Sequential loops choked GPUs—until matrix math broke free.',
    vsData: {
      leftLabel: 'Sequential Loops',
      leftPoints: ['Step-by-step bottleneck', 'Fading long memory'],
      rightLabel: 'Parallel Matrix Ops',
      rightPoints: ['All tokens at once', 'Direct context links'],
      winner: 'right',
    },
    vsText: 'Instead of reading word by word, attention links ideas at once.',
    chartData: {
      type: 'bar',
      title: 'Effective Context Throughput (Relative)',
      unit: 'x',
      points: [
        { label: 'Legacy RNN', value: 12 },
        { label: 'CNN Seq', value: 38 },
        { label: 'Parallel Core', value: 96, highlight: true },
      ],
    },
    chartText: 'Throughput jumps when every pair computes in one matrix pass.',
    codeSnippet: {
      language: 'python',
      filename: 'core_kernel.py',
      lines: [
        'scores = (Q @ K.T) / math.sqrt(d_k)',
        'weights = softmax(scores, axis=-1)',
        'output = weights @ V',
      ],
    },
    codeText: 'Three matrix lines route context from any token to another.',
    mathTitle: 'Scaled Dot-Product Attention',
    mathSubtitle: 'Softmax Routing & Gradient Stability',
    formula: 'Attention(Q,K,V) = softmax(QKᵀ / √d_k) V',
    curveType: 'logistic',
    axisLabels: { x: 'Dot Score (QKᵀ / √d_k)', y: 'Softmax Weight' },
    variables: [
      { symbol: 'Q', label: 'Query token vector', highlight: false },
      { symbol: 'K', label: 'Key context matrix', highlight: false },
      { symbol: 'V', label: 'Value feature payload', highlight: false },
      { symbol: 'd_k', label: 'Scaling head dimension', highlight: true },
    ],
    derivationSteps: [
      'Score every Query–Key pair in one matrix multiply',
      'Divide by √d_k so softmax gradients stay sharp',
      'Blend Value vectors using normalized probabilities',
    ],
    mathText: 'Scale by root-d to steady gradients, then weight values.',
    timelineSteps: [
      { step: '01', title: 'Tokenize & Embed', detail: 'Map text into vectors' },
      { step: '02', title: 'Route Signal', detail: 'Score pairwise context' },
      { step: '03', title: 'Project Next', detail: 'Sample top probability' },
    ],
    timelineText: 'Embed tokens, score context weights, and predict next.',
    diagramTitle: 'Transformer Routing Architecture',
    diagramSubtitle: '4-Node Parallel Attention Graph',
    diagramNodes: [
      { id: 'embed', label: 'Token Embed', sublabel: 'Vectors + position', role: 'input' },
      { id: 'qkv', label: 'Q / K / V Split', sublabel: 'Linear projections', role: 'process' },
      { id: 'attn', label: 'Scaled Softmax', sublabel: 'All-to-all weights', role: 'core' },
      { id: 'logits', label: 'Next Logits', sublabel: 'Sample top token', role: 'output' },
    ],
    diagramEdges: [
      { from: 'embed', to: 'qkv', label: 'projects' },
      { from: 'qkv', to: 'attn', label: 'QKᵀ / √d_k' },
      { from: 'attn', to: 'logits', label: 'routes V' },
      { from: 'logits', to: 'embed', label: 'autoregress' },
    ],
    payoffText: 'That matrix trick now powers code, vision, and reasoning.',
  };
}

function buildFinanceBlueprint(ctx) {
  const { lower, topic, subjectLower, subjectTitle, seriesPrefix } = ctx;

  if (/\b(inflation|debt|fed|econom\w*|budget\w*|tax|currency)\b/.test(lower)) {
    return {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `How ${t} Quietly Compounds`),
      subtitle: 'Purchasing Power, Rates & Real Yield',
      mood: 'calm_chords',
      bpm: 106,
      youtubeTitles: clampYoutubeTitles([
        `How ${subjectTitle} Cuts Buying Power in Half`,
        `Nominal vs Real: The Trap Inside ${subjectTitle}`,
        `Why 3% ${subjectTitle} Hits Harder Than You Think`,
      ]),
      pinnedCommentHook: 'What metric do you watch most closely for real purchasing power?',
      tags: [subjectLower, 'economics', 'finance', 'purchasing power', 'explainer'],
      hookText: 'Three percent a year sounds tiny—until twenty years pass.',
      hookSub: '0-5s Cold Open · Silent Erosion',
      statValue: '46%',
      statLabel: 'Buying power left after 20 yrs at 4%',
      statText: 'At four percent yearly, cash loses half its power in twenty years.',
      dialogueLine: 'My account balance didn’t drop! Right—what it buys quietly shrank.',
      brollQuery: 'economic price chart currency graph',
      brollText: 'Nominal numbers stay flat while real purchasing power curves down.',
      vsData: {
        leftLabel: 'Nominal Cash',
        leftPoints: ['Same dollar number', 'Hidden buying loss'],
        rightLabel: 'Real Productive Asset',
        rightPoints: ['Adjusts with prices', 'Preserves purchasing power'],
        winner: 'right',
      },
      vsText: 'Nominal balances fool your eye; real purchasing power tells truth.',
      chartData: {
        type: 'bar',
        title: 'Buying Power of $100 (@ 4% Inflation)',
        unit: '$',
        points: [
          { label: 'Year 0', value: 100, highlight: true },
          { label: 'Year 10', value: 68 },
          { label: 'Year 20', value: 46 },
        ],
      },
      chartText: 'Every decade clips roughly a third off uninvested cash.',
      codeSnippet: {
        language: 'python',
        filename: 'real_value.py',
        lines: [
          'def real_dollars(cash, rate, years):',
          '    return round(cash / ((1 + rate) ** years), 2)',
          'print(real_dollars(100, 0.04, 20))',
        ],
      },
      codeText: 'Dividing by one plus the rate reveals the true real curve.',
      mathTitle: 'Purchasing Power Decay',
      mathSubtitle: 'Inverse Exponential Price Erosion',
      formula: 'V(t) = V₀ · (1 + i)^(-t)',
      curveType: 'exponential',
      axisLabels: { x: 'Years (t)', y: 'Real Power V(t)' },
      variables: [
        { symbol: 'V₀', label: 'Starting cash value', highlight: false },
        { symbol: 'i', label: 'Annual inflation rate', highlight: true },
        { symbol: 't', label: 'Elapsed years', highlight: false },
      ],
      derivationSteps: [
        'Price level grows annually by factor (1 + i)',
        'Invert price index to get real value (1 + i)^(-t)',
        'Exponent t turns small annual drift into big gaps',
      ],
      mathText: 'Small annual rates compound negatively inside the exponent.',
      timelineSteps: [
        { step: '01', title: 'Credit Expands', detail: 'Spending demand rises' },
        { step: '02', title: 'Prices Reprice', detail: 'Supply lags demand' },
        { step: '03', title: 'Real Gap Widens', detail: 'Idle cash loses power' },
      ],
      timelineText: 'Demand surges, prices adjust, and idle cash trails behind.',
      diagramTitle: 'Purchasing Power Cycle',
      diagramSubtitle: '4-Node Macro Feedback Graph',
      diagramNodes: [
        { id: 'credit', label: 'Money & Credit', sublabel: 'Liquidity expansion', role: 'input' },
        { id: 'velocity', label: 'Demand Surge', sublabel: 'Faster spending loop', role: 'process' },
        { id: 'prices', label: 'Price Index', sublabel: 'Compounds by (1+i)', role: 'core' },
        { id: 'real', label: 'Real Yield', sublabel: 'Purchasing power shift', role: 'output' },
      ],
      diagramEdges: [
        { from: 'credit', to: 'velocity', label: 'fuels' },
        { from: 'velocity', to: 'prices', label: 'lifts' },
        { from: 'prices', to: 'real', label: 'erodes' },
      ],
      payoffText: 'Measure everything in real yield, never nominal headlines.',
    };
  }

  return {
    title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `The Hidden Math of ${t}`),
    subtitle: 'Exponential Curves & Time Horizon',
    mood: 'calm_chords',
    bpm: 104,
    youtubeTitles: clampYoutubeTitles([
      `The Hidden Exponent Behind ${subjectTitle}`,
      `Why Year 25 Beats Years 1–20 in ${subjectTitle}`,
      `Stop Underestimating ${subjectTitle} by 10x`,
    ]),
    pinnedCommentHook: 'What habit helped you stay consistent during the flat early years?',
    tags: [subjectLower, 'compound interest', 'finance', 'investing', 'math'],
    hookText: `Most underestimate ${subjectLower} by tenfold. Here is why.`,
    hookSub: 'Cold Open · Exponential Blindspot',
    statValue: '7.2 yrs',
    statLabel: 'Time to double at 10% annual return',
    statText: 'At ten percent a year, money doubles every seven years.',
    dialogueLine: 'Why does it feel slow early? Effort drives year one, not math!',
    brollQuery: 'financial chart growth geometric visualization',
    brollText: 'Linear brains misread the flat early curve and quit too soon.',
    vsData: {
      leftLabel: 'Linear Saving',
      leftPoints: ['Constant flat slope', 'Relies only on labor'],
      rightLabel: 'Compounding Loop',
      rightPoints: ['Gains earn gains', 'Vertical late curve'],
      winner: 'right',
    },
    vsText: 'Linear saving stacks bricks; compounding turns bricks into builders.',
    chartData: {
      type: 'bar',
      title: 'Growth of $100/mo @ 8% Annual Return',
      unit: 'k',
      points: [
        { label: 'Year 10', value: 18 },
        { label: 'Year 20', value: 59 },
        { label: 'Year 30', value: 149, highlight: true },
      ],
    },
    chartText: 'The final decade creates more wealth than the first twenty.',
    codeSnippet: {
      language: 'python',
      filename: 'compound.py',
      lines: [
        'def future_value(principal, rate, years):',
        '    return round(principal * ((1 + rate) ** years), 2)',
        'print(future_value(1000, 0.08, 30))',
      ],
    },
    codeText: 'One exponent runs the show: time sits in the power seat.',
    mathTitle: 'Compound Growth Equation',
    mathSubtitle: 'Exponential Reinvestment Law',
    formula: 'A = P · (1 + r / n)^(n·t)',
    curveType: 'exponential',
    axisLabels: { x: 'Time Horizon (t)', y: 'Total Value (A)' },
    variables: [
      { symbol: 'P', label: 'Initial principal', highlight: false },
      { symbol: 'r', label: 'Annual yield rate', highlight: false },
      { symbol: 't', label: 'Time in exponent', highlight: true },
    ],
    derivationSteps: [
      'Grow principal by (1 + r/n) every period',
      'Reinvest each payout directly back into P',
      'Hold steady so exponent t bends the curve vertical',
    ],
    mathText: 'Return matters, yet uninterrupted time in the exponent wins.',
    timelineSteps: [
      { step: '01', title: 'Seed Capital', detail: 'Automate tiny deposits' },
      { step: '02', title: 'Reinvest Yield', detail: 'Never break the loop' },
      { step: '03', title: 'Inflection Point', detail: 'Yield passes deposits' },
    ],
    timelineText: 'Automate deposits, reinvest yield, hit the inflection point.',
    diagramTitle: 'Compounding Flywheel Architecture',
    diagramSubtitle: '4-Node Reinvestment Loop',
    diagramNodes: [
      { id: 'seed', label: 'Auto Deposit', sublabel: 'Consistent base P', role: 'input' },
      { id: 'yield', label: 'Annual Yield', sublabel: 'Earns r% return', role: 'process' },
      { id: 'reinvest', label: 'Reinvest Loop', sublabel: 'Gains earn gains', role: 'core' },
      { id: 'surge', label: 'Inflection Surge', sublabel: 'Yield > deposits', role: 'output' },
    ],
    diagramEdges: [
      { from: 'seed', to: 'yield', label: 'grows at r' },
      { from: 'yield', to: 'reinvest', label: 'compounds' },
      { from: 'reinvest', to: 'seed', label: 'enlarges P' },
      { from: 'reinvest', to: 'surge', label: 'breaks out' },
    ],
    payoffText: 'Consistency beats market timing—every single decade.',
  };
}

function buildStartupsBlueprint(ctx) {
  const { topic, isClause, subjectLower, subjectTitle, seriesPrefix } = ctx;
  return {
    title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `${t}: The Real Bottleneck`),
    subtitle: 'Retention, Unit Economics & Market Pull',
    mood: 'upbeat_pulse',
    bpm: 116,
    youtubeTitles: clampYoutubeTitles(
      isClause
        ? [
            'Why 42% of Startups Die Before Launch',
            'The Retention Curve Behind Startup Survival',
            'Stop Chasing Signups: Fix This Metric First',
          ]
        : [
            'Why 42% of Startups Die Before Launch',
            `The Retention Curve That Predicts ${subjectTitle}`,
            'Stop Chasing Signups: Fix This Metric First',
          ],
    ),
    pinnedCommentHook: 'What is the single clearest signal of real product-market fit?',
    tags: [subjectLower, 'startups', 'product market fit', 'saas', 'economics'],
    hookText: 'Teams blame funding first. The real killer hits way earlier.',
    hookSub: 'Cold Open · Founder Reality Check',
    statValue: '42%',
    statLabel: 'Fail from zero real market need',
    statText: 'Forty-two percent fail by building what nobody urgently needs.',
    dialogueLine: 'Code speed isn’t the moat? Never—retention decides survival.',
    brollQuery: 'startup team whiteboard product strategy',
    brollText: 'Great code in an empty room flatlines if users never return.',
    vsData: {
      leftLabel: 'Vanity Growth',
      leftPoints: ['Paid signups spike', 'Day-30 retention drops'],
      rightLabel: 'Product-Market Fit',
      rightPoints: ['Organic pull', 'Flat retention curve'],
      winner: 'right',
    },
    vsText: 'Spiking signups feel great—until cohort retention leaks out.',
    chartData: {
      type: 'bar',
      title: 'Day-30 User Retention Benchmark',
      unit: '%',
      points: [
        { label: 'Leaky Bucket', value: 8 },
        { label: 'Average SaaS', value: 24 },
        { label: 'Breakout PMF', value: 56, highlight: true },
      ],
    },
    chartText: 'Flatten retention first, and every growth dollar compounds.',
    codeSnippet: {
      language: 'python',
      filename: 'runway.py',
      lines: [
        'def ltv_to_cac(arpu, margin, churn, cac):',
        '    ltv = (arpu * margin) / max(churn, 0.01)',
        '    return round(ltv / cac, 2)',
      ],
    },
    codeText: 'A tiny drop in churn multiplies lifetime value overnight.',
    mathTitle: 'Unit Economics & Retention Law',
    mathSubtitle: 'Churn Leverage on Lifetime Value',
    formula: 'LTV = (ARPU × Margin) / Churn',
    curveType: 'logistic',
    axisLabels: { x: 'Product-Market Fit', y: 'Retained Growth' },
    variables: [
      { symbol: 'LTV', label: 'Customer lifetime value', highlight: false },
      { symbol: 'ARPU', label: 'Monthly user revenue', highlight: false },
      { symbol: 'Churn', label: 'Monthly drop-off rate', highlight: true },
    ],
    derivationSteps: [
      'Compute monthly contribution as ARPU × Margin',
      'Divide by Churn to capture customer lifespan',
      'Halving churn doubles sustainable growth budget',
    ],
    mathText: 'Cut churn in half, and your acquisition budget doubles.',
    timelineSteps: [
      { step: '01', title: 'Pain Discovery', detail: '10 real user interviews' },
      { step: '02', title: 'Tight MVP', detail: 'Solve one sharp job' },
      { step: '03', title: 'Retention Lock', detail: 'Repeat weekly habit' },
    ],
    timelineText: 'Find acute pain, ship narrow, and earn repeat weekly use.',
    diagramTitle: 'PMF Retention Flywheel',
    diagramSubtitle: '4-Node Growth Loop',
    diagramNodes: [
      { id: 'pain', label: 'Acute Pain', sublabel: 'Urgent user problem', role: 'input' },
      { id: 'mvp', label: 'Focused MVP', sublabel: 'Fast time-to-value', role: 'process' },
      { id: 'retain', label: 'Flat Retention', sublabel: 'Weekly repeat habit', role: 'core' },
      { id: 'scale', label: 'Organic Pull', sublabel: 'Referrals & LTV/CAC', role: 'output' },
    ],
    diagramEdges: [
      { from: 'pain', to: 'mvp', label: 'shapes' },
      { from: 'mvp', to: 'retain', label: 'delivers' },
      { from: 'retain', to: 'scale', label: 'compounds' },
      { from: 'scale', to: 'retain', label: 'word of mouth' },
    ],
    payoffText: 'Build a painkiller first—then scale becomes pure engineering.',
  };
}

function buildBiologyBlueprint(ctx) {
  const { lower, topic, subjectLower, subjectTitle, seriesPrefix } = ctx;

  if (/\b(crispr|dna|rna|mrna|gene\w*|protein\w*|enzyme\w*|biotech\w*|vaccine\w*|immune|virus)\b/.test(lower)) {
    return {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Inside ${t}: Molecular Precision`),
      subtitle: 'Sequence Recognition, Editing & Logistic Spread',
      mood: 'curious_pluck',
      bpm: 112,
      youtubeTitles: clampYoutubeTitles([
        `How ${subjectTitle} Edits Life at Atomic Scale`,
        `The 3-Letter Code Controlling ${subjectTitle}`,
        `Inside ${subjectTitle}: Nature’s Guided Scalpel`,
      ]),
      pinnedCommentHook: 'Which medical breakthrough from gene editing excites you most?',
      tags: [subjectLower, 'biotech', 'genetics', 'biology', 'science'],
      hookText: 'Inside every cell, molecular scissors hunt one 20-letter address.',
      hookSub: '0-5s Cold Open · Molecular Target',
      statValue: '3.2B',
      statLabel: 'DNA base pairs scanned per human cell',
      statText: 'Three billion base pairs pack inside one microscopic nucleus.',
      dialogueLine: 'How does it find one gene? Guide RNA checks a 3-letter PAM tag!',
      brollQuery: 'dna double helix microscope fluorescence',
      brollText: 'RNA guides scan chromatin until base pairs lock into place.',
      vsData: {
        leftLabel: 'Random Mutation',
        leftPoints: ['Shotgun edits', 'High off-target risk'],
        rightLabel: 'Guided RNA Targeting',
        rightPoints: ['20-base address lock', 'Programmable precision'],
        winner: 'right',
      },
      vsText: 'Random radiation guesses; guide RNA navigates like GPS.',
      chartData: {
        type: 'bar',
        title: 'On-Target Editing Specificity (%)',
        unit: '%',
        points: [
          { label: 'Zinc Finger', value: 42 },
          { label: 'TALENs', value: 71 },
          { label: 'Prime CRISPR', value: 96, highlight: true },
        ],
      },
      chartText: 'Programmable RNA guides pushed specificity past ninety-five.',
      codeSnippet: {
        language: 'python',
        filename: 'pam_scanner.py',
        lines: [
          'def find_target(dna, guide):',
          '    pam = dna.find(guide + "NGG")',
          '    return pam if pam >= 0 else None',
        ],
      },
      codeText: 'In code, editing begins only when guide and PAM align.',
      mathTitle: 'Logistic Lineage Expansion',
      mathSubtitle: 'Carrying-Capacity Cellular Growth',
      formula: 'N(t) = K / (1 + e^(-r(t - t₀)))',
      curveType: 'logistic',
      axisLabels: { x: 'Cell Cycles (t)', y: 'Edited Population N(t)' },
      variables: [
        { symbol: 'K', label: 'Tissue carrying limit', highlight: false },
        { symbol: 'r', label: 'Division growth rate', highlight: true },
        { symbol: 't₀', label: 'Inflection cycle', highlight: false },
      ],
      derivationSteps: [
        'Edited cells replicate exponentially at rate r',
        'Resource limits smoothly cap growth at K',
        'Inflection t₀ marks fastest tissue turnover',
      ],
      mathText: 'Edited cells multiply fast until tissue capacity caps them.',
      timelineSteps: [
        { step: '01', title: 'PAM Scan', detail: 'Spot 3-base NGG anchor' },
        { step: '02', title: 'Strand Lock', detail: 'Match 20-nt guide RNA' },
        { step: '03', title: 'Clean Repair', detail: 'Write corrected template' },
      ],
      timelineText: 'Scan the PAM tag, lock the guide, and write the clean repair.',
      diagramTitle: `${subjectTitle} Molecular Pipeline`,
      diagramSubtitle: '4-Node Cellular Edit Flow',
      diagramNodes: [
        { id: 'guide', label: 'Guide RNA', sublabel: '20-nt target code', role: 'input' },
        { id: 'pam', label: 'PAM Lock', sublabel: 'Scan 3.2B base pairs', role: 'process' },
        { id: 'cas9', label: 'Cas9 Complex', sublabel: 'Site-specific cut', role: 'core' },
        { id: 'repair', label: 'Edited DNA', sublabel: 'Template fixed', role: 'output' },
      ],
      diagramEdges: [
        { from: 'guide', to: 'pam', label: 'navigates' },
        { from: 'pam', to: 'cas9', label: 'activates' },
        { from: 'cas9', to: 'repair', label: 'rewrites' },
      ],
      payoffText: 'Programming biology now reads and writes like software.',
    };
  }

  return {
    title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Inside ${t}: How Biology Adapts`),
    subtitle: 'Feedback Loops, Chemistry & Timing',
    mood: 'curious_pluck',
    bpm: 110,
    youtubeTitles: clampYoutubeTitles([
      `Your Brain’s Hidden 90-Minute ${subjectTitle} Clock`,
      `Why Fighting ${subjectTitle} Burns Focus Fast`,
      `The Sine Wave Controlling ${subjectTitle}`,
    ]),
    pinnedCommentHook: 'When during the day do you feel your sharpest mental peak?',
    tags: [subjectLower, 'neuroscience', 'biology', 'circadian', 'focus'],
    hookText: `Right now, ${subjectLower} shifts your brain in rhythmic waves.`,
    hookSub: 'Cold Open · Biological Signal',
    statValue: '90 min',
    statLabel: 'Core ultradian biological cycle',
    statText: 'Every ninety minutes, your nervous system shifts in a wave.',
    dialogueLine: 'We run on ninety-minute waves? Yes—fighting them drains focus!',
    brollQuery: 'microscope neuron cellular biology',
    brollText: 'Chemical signals coordinate millions of cells automatically.',
    vsData: {
      leftLabel: 'Forced Grind',
      leftPoints: ['Spikes stress cortisol', 'Crashes recovery'],
      rightLabel: 'Rhythm-Aligned',
      rightPoints: ['Follows natural wave', 'Sharper recall'],
      winner: 'right',
    },
    vsText: 'Pushing through a trough wastes energy; timing beats brute force.',
    chartData: {
      type: 'bar',
      title: 'Alertness Efficiency Across Cycle',
      unit: '%',
      points: [
        { label: 'Sleep Debt', value: 42 },
        { label: 'Baseline', value: 68 },
        { label: 'Synced Wave', value: 94, highlight: true },
      ],
    },
    chartText: 'Syncing deep work to peak waves lifts clarity past ninety.',
    codeSnippet: {
      language: 'python',
      filename: 'ultradian.py',
      lines: [
        'import math',
        'def alertness(minute):',
        '    return 0.5 + 0.45 * math.sin(2 * math.pi * minute / 90)',
      ],
    },
    codeText: 'One sine wave captures that ninety-minute rise and dip.',
    mathTitle: 'Ultradian Oscillation Law',
    mathSubtitle: '90-Minute Neural Wave Function',
    formula: 'R(t) = A · sin(2πt / T) + B',
    curveType: 'sine',
    axisLabels: { x: 'Minutes (t)', y: 'Alertness R(t)' },
    variables: [
      { symbol: 'T', label: '90-minute cycle period', highlight: true },
      { symbol: 'A', label: 'Recovery wave amplitude', highlight: false },
      { symbol: 'B', label: 'Baseline neural tone', highlight: false },
    ],
    derivationSteps: [
      'Anchor cycle period T at 90 minutes',
      'Oscillate arousal smoothly via sin(2πt / T)',
      'Schedule deep output near crests, rest in dips',
    ],
    mathText: 'Period T locks the rhythm; amplitude A tracks recovery.',
    timelineSteps: [
      { step: '01', title: 'Cue Signal', detail: 'Light & chemistry trigger' },
      { step: '02', title: 'Peak Window', detail: 'High neural plasticity' },
      { step: '03', title: 'Reset Phase', detail: 'Clear metabolic waste' },
    ],
    timelineText: 'Trigger the cue, ride the peak window, protect the reset.',
    diagramTitle: 'Neural Wave Feedback Cycle',
    diagramSubtitle: '4-Node Biological Loop',
    diagramNodes: [
      { id: 'cue', label: 'Light & Cue', sublabel: 'Circadian pacemaker', role: 'input' },
      { id: 'crest', label: 'Peak Focus', sublabel: 'High plasticity crest', role: 'core' },
      { id: 'dip', label: 'Ultradian Dip', sublabel: 'Adenosine buildup', role: 'process' },
      { id: 'reset', label: 'Deep Reset', sublabel: 'Glymphatic clear', role: 'output' },
    ],
    diagramEdges: [
      { from: 'cue', to: 'crest', label: 'elevates' },
      { from: 'crest', to: 'dip', label: 'depletes' },
      { from: 'dip', to: 'reset', label: 'signals' },
      { from: 'reset', to: 'cue', label: 'restores' },
    ],
    payoffText: 'Work with biology instead of against it—and focus feels easy.',
  };
}

function buildGeneralBlueprint(ctx) {
  const { lower, topic, isClause, subjectLower, subjectTitle, seriesPrefix } = ctx;
  const slug = subjectLower.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 16) || 'system';
  const isEnergy = /\b(batter(y|ies)|solar|energy|grid|engine\w*|motor\w*|heat|thermo\w*|power|electric\w*)\b/.test(lower);
  const isStrategy = /\b(chess|game\w*|poker|strateg\w*|cit(y|ies)|traffic|supply|network\w*|design)\b/.test(lower);
  const workVerb = agreeVerb(subjectLower, 'Works', 'Work');
  const scaleVerb = agreeVerb(subjectLower, 'Scales', 'Scale');
  const controlVerb = agreeVerb(subjectLower, 'controls', 'control');

  const statValue = isEnergy ? '3.8x' : isStrategy ? '80%' : '4.2x';
  const statLabel = isEnergy
    ? `Efficiency gain in modern ${subjectLower} loops`
    : isStrategy
      ? `Of ${subjectLower} advantage locked in early moves`
      : `Output jump when ${subjectLower} clears its bottleneck`;

  const formula = isEnergy
    ? 'η = E_out / E_in'
    : 'S(x) = K / (1 + e^(-r(x - x₀)))';
  const curveType = isEnergy ? 'logarithm' : 'logistic';
  const variables = isEnergy
    ? [
        { symbol: 'η', label: 'Net conversion efficiency', highlight: true },
        { symbol: 'E_out', label: 'Delivered useful work', highlight: false },
        { symbol: 'E_in', label: 'Total input energy', highlight: false },
      ]
    : [
        { symbol: 'K', label: `${subjectTitle} ceiling`, highlight: false },
        { symbol: 'r', label: 'Feedback gain rate', highlight: true },
        { symbol: 'x₀', label: 'Tipping threshold', highlight: false },
      ];
  const derivationSteps = isEnergy
    ? [
        'Measure delivered work E_out against input E_in',
        'Cut internal resistance and thermal losses',
        'Capture regenerative energy back into storage',
      ]
    : [
        `Map ${subjectLower} inputs to system capacity K`,
        'Spot threshold x₀ where feedback kicks in',
        'Lift rate r by removing the tightest friction',
      ];

  return {
    title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `How ${t} Actually ${workVerb}`),
    subtitle: 'Constraints, Feedback Loops & Leverage',
    mood: 'upbeat_pulse',
    bpm: 114,
    youtubeTitles: clampYoutubeTitles(
      isClause
        ? [topic, 'The Hidden Bottleneck Most Explanations Miss', 'How One Constraint Drives Nonlinear Gains']
        : [
            `The Hidden Bottleneck Inside ${subjectTitle}`,
            `Why Most Intuition About ${subjectTitle} Fails`,
            `How ${subjectTitle} ${scaleVerb} Nonlinearly`,
          ],
    ),
    pinnedCommentHook: `Where have you seen this ${subjectLower} bottleneck show up in real life?`,
    tags: [subjectLower, 'first principles', 'systems', 'explainer', 'animation'],
    hookText: `One hidden constraint ${controlVerb} ${subjectLower} from inside.`,
    hookSub: 'Cold Open · Curiosity Hook',
    statValue,
    statLabel,
    statText: `Most of ${subjectLower} performance hinges on one core bottleneck.`,
    dialogueLine: `Wait—${subjectLower} isn’t linear? No, one feedback loop flips it!`,
    brollQuery: `${subjectLower} engineering mechanism diagram`,
    brollText: 'Zoom past surface noise, and one feedback loop snaps clear.',
    vsData: {
      leftLabel: 'Brute Force',
      leftPoints: ['Pushes harder on inputs', 'Hits early ceiling'],
      rightLabel: 'Constraint Leverage',
      rightPoints: ['Clears core bottleneck', 'Nonlinear compounding'],
      winner: 'right',
    },
    vsText: 'Pushing harder stalls fast; clearing the bottleneck unlocks scale.',
    chartData: {
      type: 'bar',
      title: `${subjectTitle} Output by Bottleneck Control`,
      unit: '%',
      points: [
        { label: 'Unoptimized', value: 21 },
        { label: 'Tuned Flow', value: 58 },
        { label: 'Constraint Free', value: 93, highlight: true },
      ],
    },
    chartText: 'Fix that single constraint, and net output jumps fourfold.',
    codeSnippet: {
      language: 'python',
      filename: `${slug}.py`,
      lines: [
        `def ${slug}_gain(signal, friction):`,
        '    ratio = signal / max(friction, 0.05)',
        '    return round(100 / (1 + 2.718 ** (-0.6 * (ratio - 4))), 1)',
      ],
    },
    codeText: 'Three lines model how lowering friction bends the whole curve.',
    mathTitle: `${subjectTitle} Governing Curve`,
    mathSubtitle: isEnergy ? 'Gradient Efficiency Law' : 'Feedback S-Curve Dynamics',
    formula,
    curveType,
    axisLabels: isEnergy
      ? { x: 'Gradient Ratio', y: 'Efficiency η' }
      : { x: 'Leverage Input (x)', y: 'System Output S(x)' },
    variables,
    derivationSteps,
    mathText: 'Lowering core friction outperforms brute force every single time.',
    timelineSteps: [
      { step: '01', title: 'Measure Flow', detail: 'Track where energy stalls' },
      { step: '02', title: 'Clear Limit', detail: 'Remove tightest choke' },
      { step: '03', title: 'Lock Feedback', detail: 'Let gains compound' },
    ],
    timelineText: 'Measure the flow, clear the choke, and let gains compound.',
    diagramTitle: `${subjectTitle} System Architecture`,
    diagramSubtitle: '4-Node Feedback Pipeline',
    diagramNodes: [
      { id: 'input', label: 'Raw Input', sublabel: `${subjectTitle} signal`, role: 'input' },
      { id: 'filter', label: 'Bottleneck Gate', sublabel: 'Tightest constraint', role: 'process' },
      { id: 'engine', label: 'Feedback Core', sublabel: 'Amplifies net flow', role: 'core' },
      { id: 'output', label: 'Peak Output', sublabel: '4x stable yield', role: 'output' },
    ],
    diagramEdges: [
      { from: 'input', to: 'filter', label: 'enters' },
      { from: 'filter', to: 'engine', label: 'clears limit' },
      { from: 'engine', to: 'output', label: 'delivers' },
      { from: 'output', to: 'engine', label: 'reinforces' },
    ],
    payoffText: `Spot that loop in ${subjectLower}, and you spot it everywhere.`,
  };
}

function buildDomainBlueprint(rawPrompt, series, episodeNumber) {
  const ctx = parsePromptTopic(rawPrompt, series, episodeNumber);
  const domain = detectTopicDomain(ctx.lower);

  const builders = {
    space_physics: buildSpaceBlueprint,
    aerospace: buildAerospaceBlueprint,
    ai_tech: buildAiTechBlueprint,
    finance: buildFinanceBlueprint,
    startups: buildStartupsBlueprint,
    biology: buildBiologyBlueprint,
    general: buildGeneralBlueprint,
  };

  const selected = (builders[domain] || buildGeneralBlueprint)(ctx);
  return {
    topic: ctx.topic,
    subjectTitle: ctx.subjectTitle,
    domain,
    ...selected,
  };
}

function buildHeuristicManifest(options) {
  const bp = buildDomainBlueprint(options.prompt, options.series, options.episodeNumber);
  const ratio = options.ratio || (options.format === 'short' || options.format === '9:16' ? '9:16' : '16:9');
  const fps = Number(options.fps || 30);
  const engine = options.engine || 'remotion';

  const scenes = [
    {
      id: 'scene-1-hook',
      archetype: 'hook_kinetic',
      title: bp.topic,
      subtitle: bp.hookSub,
      badgeLabel: 'COLD OPEN',
      character: 'nova',
      speaker: 'nova',
      emotion: 'excited',
      text: bp.hookText,
      transition: 'zoom_punch',
      sfx: [
        { name: 'riser', time: 0.0, intensity: 0.85 },
        { name: 'boom_sub', time: 0.18, intensity: 0.9 },
      ],
    },
    {
      id: 'scene-2-stat',
      archetype: 'callout_stat',
      title: 'The Surprising Number',
      subtitle: bp.statLabel,
      character: 'bit',
      speaker: 'atlas',
      emotion: 'surprised',
      text: bp.statText,
      statValue: bp.statValue,
      statLabel: bp.statLabel,
      transition: 'flash',
      sfx: [
        { name: 'boom_sub', time: 0.05, intensity: 0.85 },
        { name: 'ui_click', time: 0.4, intensity: 0.65 },
      ],
    },
    {
      id: 'scene-3-dialogue',
      archetype: 'dialogue_stage',
      title: 'The Core Question',
      subtitle: 'Curiosity Gap',
      character: 'nova',
      speaker: 'nova',
      secondaryCharacter: 'bit',
      secondarySpeaker: 'atlas',
      emotion: 'curious',
      text: bp.dialogueLine,
      transition: 'slide_left',
      sfx: [{ name: 'swoosh_hit', time: 0.0, intensity: 0.75 }],
    },
    {
      id: 'scene-4-broll',
      archetype: 'broll_kenburns',
      title: 'Zooming In',
      subtitle: bp.topic,
      character: 'chalk',
      speaker: 'sage',
      emotion: 'warm',
      text: bp.brollText,
      brollQuery: bp.brollQuery,
      transition: 'cut',
      sfx: [{ name: 'whoosh', time: 0.0, intensity: 0.7 }],
    },
    {
      id: 'scene-5-vs',
      archetype: 'vs_split',
      title: 'Myth vs Reality',
      subtitle: 'Mental Model Shift',
      character: 'nova',
      speaker: 'atlas',
      emotion: 'skeptical',
      text: bp.vsText,
      vsData: bp.vsData,
      transition: 'slide_left',
      sfx: [{ name: 'swoosh_hit', time: 0.0, intensity: 0.8 }],
    },
    {
      id: 'scene-6-chart',
      archetype: 'data_chart',
      title: bp.chartData.title,
      subtitle: 'Data Breakdown',
      character: 'bit',
      speaker: 'sage',
      emotion: 'thinking',
      text: bp.chartText,
      chartData: bp.chartData,
      transition: 'zoom_punch',
      sfx: [
        { name: 'pop', time: 0.1, intensity: 0.7 },
        { name: 'ui_click', time: 0.45, intensity: 0.6 },
      ],
    },
    {
      id: 'scene-7-code',
      archetype: 'code_terminal',
      title: 'In 3 Lines of Logic',
      subtitle: bp.codeSnippet.filename,
      character: 'bit',
      speaker: 'spark',
      emotion: 'excited',
      text: bp.codeText,
      codeSnippet: bp.codeSnippet,
      transition: 'cut',
      sfx: [
        { name: 'type_tick', time: 0.1, intensity: 0.75 },
        { name: 'type_tick', time: 0.55, intensity: 0.7 },
        { name: 'type_tick', time: 1.0, intensity: 0.7 },
      ],
    },
    {
      id: 'scene-8-math',
      archetype: 'manim_math',
      title: bp.mathTitle || 'The Governing Law',
      subtitle: bp.mathSubtitle || bp.formula,
      formula: bp.formula,
      curveType: bp.curveType,
      axisLabels: bp.axisLabels,
      variables: bp.variables,
      derivationSteps: bp.derivationSteps,
      manimScene: 'EmotionShowcaseScene',
      character: 'chalk',
      speaker: 'sage',
      emotion: 'dramatic',
      text: bp.mathText,
      transition: 'flash',
      sfx: [
        { name: 'chalk', time: 0.05, intensity: 0.72 },
        { name: 'bell', time: 0.65, intensity: 0.6 },
      ],
    },
    {
      id: 'scene-9-timeline',
      archetype: 'timeline_flow',
      title: 'How It Unfolds',
      subtitle: '3-Step Mechanism',
      character: 'nova',
      speaker: 'nova',
      emotion: 'curious',
      text: bp.timelineText,
      timelineSteps: bp.timelineSteps,
      transition: 'slide_left',
      sfx: [
        { name: 'swoosh_hit', time: 0.0, intensity: 0.72 },
        { name: 'pop', time: 0.5, intensity: 0.65 },
      ],
    },
    {
      id: 'scene-10-payoff',
      archetype: 'motion_diagram',
      title: bp.diagramTitle || 'The Big Takeaway',
      subtitle: bp.diagramSubtitle || 'Conceptual Architecture & Loop',
      character: 'nova',
      speaker: 'nova',
      emotion: 'happy',
      text: bp.payoffText,
      nodes: bp.diagramNodes,
      edges: bp.diagramEdges,
      timelineSteps: bp.timelineSteps,
      transition: 'zoom_punch',
      sfx: [
        { name: 'sparkle', time: 0.1, intensity: 0.8 },
        { name: 'chime', time: 0.5, intensity: 0.75 },
      ],
    },
  ];

  return enforceRetentionRules(
    {
      title: bp.title,
      subtitle: bp.subtitle,
      topic: bp.topic,
      series: options.series,
      episodeNumber: options.episodeNumber,
      ratio,
      fps,
      engine,
      character: 'nova',
      speaker: 'nova',
      emotion: 'curious',
      music: {
        mood: bp.mood,
        bpm: bp.bpm,
        gainDb: -14,
        duckDb: -10,
      },
      youtube: {
        titles: bp.youtubeTitles,
        tags: bp.tags,
        pinnedCommentHook: bp.pinnedCommentHook,
      },
      scenes,
    },
    { topic: bp.topic, ratio, engine },
  );
}

function stripReasoningAndFences(rawText) {
  const withoutThink = String(rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  const fenceMatch = withoutThink.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) return fenceMatch[1].trim();
  const start = withoutThink.indexOf('{');
  const end = withoutThink.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return withoutThink.slice(start, end + 1);
  }
  return withoutThink;
}

function buildLlmSystemPrompt(ratio, engine) {
  return `You are eMotion Video Studio's Autonomous Retention Scriptwriter.
Expand the user's short prompt into a high-retention YouTube screenplay & storyboard JSON object (NO markdown outside JSON).
Never reference paid TTS, video, or image APIs.

Rules:
- Ratio: "${ratio}", fps: 30, engine: "${engine}".
- Exactly 10 scenes cycling across all 10 archetypes in order or logical flow:
  ${CINEMA_ARCHETYPES.join(', ')}
- Scene 1 MUST be "hook_kinetic" (0-5s cold open with curiosity gap).
- Every scene spoken "text" MUST be conversational, human, 7-13 words (~2.5-4.0s), with each line <= 44 characters.
- Populate structured props matching each archetype:
  - callout_stat: statValue, statLabel
  - dialogue_stage: secondaryCharacter ("nova"|"chalk"|"bit"), secondarySpeaker ("nova"|"atlas"|"narrator"|"sage"|"spark")
  - broll_kenburns: brollQuery
  - vs_split: vsData { leftLabel, leftPoints, rightLabel, rightPoints, winner }
  - data_chart: chartData { type: "bar", title, unit, points: [{ label, value, highlight }] }
  - code_terminal: codeSnippet { language, filename, lines }
  - manim_math: formula, curveType ("exponential"|"logarithm"|"sine"|"parabola"|"logistic"), variables [{ symbol, label, highlight }], derivationSteps [string], axisLabels { x, y }, manimScene: "EmotionShowcaseScene"
  - timeline_flow: timelineSteps [{ step, title, detail }]
  - motion_diagram: nodes [{ id, label, sublabel, role ("input"|"process"|"core"|"output"|"feedback") }], edges [{ from, to, label }], timelineSteps [{ step, title, detail }]
- Allowed transitions: cut, zoom_punch, slide_left, flash
- Allowed sfx names: whoosh, pop, tap, chalk, paper, footstep, sparkle, thud, bell, chime, riser, swoosh_hit, type_tick, boom_sub, ui_click
- Include "youtube": { "titles": [3 tight curiosity-gap A/B/C titles <= 70 chars without duplicate prefixes], "description": "...", "tags": [...], "pinnedCommentHook": "..." }.
Output valid JSON only.`;
}

async function callOpenAiCompatible({ baseUrl, apiKey, model, prompt, ratio, engine, fetchImpl, timeoutMs }) {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.45,
        messages: [
          { role: 'system', content: buildLlmSystemPrompt(ratio, engine) },
          { role: 'user', content: `Expand this video prompt into a retention-engineered manifest.json:\n"${prompt}"` },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`LLM endpoint ${endpoint} returned HTTP ${res.status}`);
    }
    const json = await res.json();
    const content = json?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Empty completion content from LLM endpoint');
    }
    const cleaned = stripReasoningAndFences(content);
    return JSON.parse(cleaned);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Expand a short or vague prompt (even 2-3 words like "black holes") into a complete,
 * retention-engineered eMotion manifest.json with 10 cinema archetypes, structured scene props,
 * 9:16 shortRange, and YouTube SEO metadata seed.
 *
 * @param {Object} options
 * @param {string} options.prompt
 * @param {string} [options.series]
 * @param {number} [options.episodeNumber]
 * @param {'16:9'|'9:16'|'youtube'|'short'} [options.format='16:9']
 * @param {'16:9'|'9:16'} [options.ratio]
 * @param {number} [options.fps=30]
 * @param {string} [options.engine='remotion']
 * @param {Object} [options.hardwareProfile]
 * @param {'auto'|'ollama'|'openai'|'heuristic'|'offline'} [options.provider='auto']
 * @param {string} [options.model]
 * @param {string} [options.baseUrl]
 * @param {string} [options.apiKey]
 * @param {Function} [options.fetchImpl]
 * @param {boolean} [options.offline=false]
 * @param {boolean} [options.resolveAssets=false]
 * @param {string} [options.assetCacheDir]
 * @returns {Promise<Object>} Validated eMotion manifest.json
 */
export async function expandPromptToManifest(options = {}) {
  const prompt = String(options.prompt || '').trim();
  if (!prompt) {
    throw new Error('expandPromptToManifest requires a non-empty "prompt".');
  }

  const ratio =
    options.ratio === '9:16' || options.format === '9:16' || options.format === 'short'
      ? '9:16'
      : '16:9';
  const fps = Number(options.fps || 30);
  const engine = options.engine || 'remotion';
  const provider = String(options.provider || (options.offline ? 'heuristic' : 'auto')).toLowerCase();
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  const hwModel = options.hardwareProfile?.recommendedOllamaModel;
  const ollamaModel = options.model || hwModel || process.env.OLLAMA_MODEL || 'qwen2.5:3b';
  const ollamaBaseUrl =
    options.baseUrl ||
    process.env.OLLAMA_BASE_URL ||
    (process.env.OLLAMA_HOST ? `${process.env.OLLAMA_HOST.replace(/\/+$/, '')}/v1` : DEFAULT_OLLAMA_BASE_URL);

  const openaiBaseUrl = options.baseUrl || process.env.OPENAI_BASE_URL || process.env.DEEPSEEK_BASE_URL || '';
  const openaiApiKey = options.apiKey || process.env.OPENAI_API_KEY || process.env.DEEPSEEK_API_KEY || '';
  const openaiModel = options.model || process.env.OPENAI_MODEL || process.env.DEEPSEEK_MODEL || 'deepseek-chat';

  let manifest = null;
  let providerUsed = 'heuristic';
  let modelUsed = 'deterministic-v3';

  const shouldTryOllama =
    !options.offline &&
    typeof fetchImpl === 'function' &&
    (provider === 'ollama' || provider === 'auto');

  const shouldTryOpenAi =
    !options.offline &&
    typeof fetchImpl === 'function' &&
    (provider === 'openai' || (provider === 'auto' && Boolean(openaiBaseUrl && openaiApiKey)));

  if (shouldTryOllama) {
    try {
      const candidate = await callOpenAiCompatible({
        baseUrl: ollamaBaseUrl,
        apiKey: '',
        model: ollamaModel,
        prompt,
        ratio,
        engine,
        fetchImpl,
        timeoutMs: provider === 'ollama' ? 30000 : 2500,
      });
      manifest = enforceRetentionRules(
        {
          ...candidate,
          series: options.series ?? candidate.series,
          episodeNumber: options.episodeNumber ?? candidate.episodeNumber,
          ratio,
          fps,
          engine,
        },
        { topic: toTitleCase(prompt), ratio, engine },
      );
      providerUsed = 'ollama';
      modelUsed = ollamaModel;
    } catch (err) {
      if (provider === 'ollama') {
        throw new Error(`Ollama expansion failed: ${err?.message || err}`);
      }
    }
  }

  if (!manifest && shouldTryOpenAi) {
    try {
      const candidate = await callOpenAiCompatible({
        baseUrl: openaiBaseUrl,
        apiKey: openaiApiKey,
        model: openaiModel,
        prompt,
        ratio,
        engine,
        fetchImpl,
        timeoutMs: 30000,
      });
      manifest = enforceRetentionRules(
        {
          ...candidate,
          series: options.series ?? candidate.series,
          episodeNumber: options.episodeNumber ?? candidate.episodeNumber,
          ratio,
          fps,
          engine,
        },
        { topic: toTitleCase(prompt), ratio, engine },
      );
      providerUsed = 'openai';
      modelUsed = openaiModel;
    } catch (err) {
      if (provider === 'openai') {
        throw new Error(`OpenAI-compatible expansion failed: ${err?.message || err}`);
      }
    }
  }

  if (!manifest) {
    manifest = buildHeuristicManifest({
      ...options,
      prompt,
      ratio,
      fps,
      engine,
    });
    providerUsed = 'heuristic';
    modelUsed = 'deterministic-v3';
  }

  // Optional free Wikimedia / Iconify B-roll resolution with offline SVG fallback
  if (options.resolveAssets) {
    try {
      const { fetchFreeMediaAsset } = await import('../../core/src/assets_fetcher.mjs');
      for (const sc of manifest.scenes) {
        if (sc.archetype === 'broll_kenburns' && sc.brollQuery && !sc.brollImage) {
          const asset = await fetchFreeMediaAsset({
            query: sc.brollQuery,
            kind: 'image',
            outDir: options.assetCacheDir,
            offline: Boolean(options.offline),
            fetchImpl: options.assetFetchImpl || options.fetchImpl,
          });
          sc.brollImage = asset.dataUrl;
          sc.brollPath = asset.path;
        }
      }
    } catch {
      // Non-fatal: BrollKenBurnsScene renders a rich procedural SVG backdrop when brollImage is absent
    }
  }

  manifest.meta = {
    generator: '@emotion-studio/director',
    providerUsed,
    modelUsed,
    hardwareOptimized: Boolean(options.hardwareProfile),
    ...(options.hardwareProfile?.recommendedOllamaModel
      ? { recommendedOllamaModel: options.hardwareProfile.recommendedOllamaModel }
      : {}),
  };

  return manifest;
}
