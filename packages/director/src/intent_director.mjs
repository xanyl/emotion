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
} from './retention_rules.mjs';

const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';

function toTitleCase(input) {
  const minor = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'to', 'for', 'at', 'by', 'vs', 'with']);
  return String(input || '')
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word, idx) => {
      if (!word) return '';
      const lower = word.toLowerCase();
      if (idx > 0 && minor.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function detectTopicDomain(promptLower) {
  if (/black hole|galaxy|star|universe|cosmos|gravity|relativity|planet|orbit|space|quantum|photon/.test(promptLower)) {
    return 'space_physics';
  }
  if (/rocket|stage|propulsion|orbit|launch|aerospace|thruster|delta-v|mars|moon/.test(promptLower)) {
    return 'aerospace';
  }
  if (/startup|founder|business|saas|market|revenue|churn|pmf|venture|product|fail/.test(promptLower)) {
    return 'startups';
  }
  if (/ai|llm|transformer|attention|neural|gpu|code|python|rust|algorithm|software|database/.test(promptLower)) {
    return 'ai_tech';
  }
  if (/money|invest|compound|interest|wealth|inflation|stock|economy|finance|budget/.test(promptLower)) {
    return 'finance';
  }
  if (/sleep|brain|dopamine|cell|dna|biology|heart|muscle|habit|health|neuro/.test(promptLower)) {
    return 'biology';
  }
  return 'general';
}

function buildTitleWithPrefix(seriesPrefix, topic, templateFn) {
  const trimmed = String(topic || '').trim();
  if (/^(why|how|what|when|where)\b/i.test(trimmed)) {
    return `${seriesPrefix}${trimmed}`;
  }
  return `${seriesPrefix}${templateFn(trimmed)}`;
}

function buildDomainBlueprint(rawPrompt, series, episodeNumber) {
  const cleanPrompt = String(rawPrompt || 'Hidden Mechanics').trim().replace(/[?!.]+$/g, '');
  const topic = toTitleCase(cleanPrompt);
  const lower = cleanPrompt.toLowerCase();
  const subjectLower = lower.replace(/^(why|how|what\s+is|what\s+are|what|when|where)\s+/i, '').trim() || lower;
  const subjectTitle = toTitleCase(subjectLower);
  const domain = detectTopicDomain(lower);
  const seriesPrefix = series ? `${series} Ep. ${episodeNumber || 1}: ` : '';

  const blueprints = {
    space_physics: {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Why ${t} Break Intuition`),
      subtitle: 'Gravity, Time Dilation & Cosmic Limits',
      mood: 'ambient_pad',
      bpm: 108,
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
      chartText: 'Cross that line, and every future path points inward at light speed.',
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
      formula: 'r_s = 2GM / c²',
      mathText: 'Double the mass, and the horizon radius scales linearly.',
      timelineSteps: [
        { step: '01', title: 'Core Collapse', detail: 'Fuel runs out in milliseconds' },
        { step: '02', title: 'Horizon Forms', detail: 'Escape speed hits c' },
        { step: '03', title: 'Slow Evaporation', detail: 'Quantum radiation leaks energy' },
      ],
      timelineText: 'From rapid stellar collapse to slow quantum evaporation.',
      payoffText: 'The twist? That boundary stores info like a cosmic hologram.',
    },
    aerospace: {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Why ${t} Actually Work`),
      subtitle: 'Mass Fractions, Staging & Orbital Velocity',
      mood: 'upbeat_pulse',
      bpm: 118,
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
      formula: 'Δv = I_sp · g₀ · ln(m₀ / m_f)',
      mathText: 'Velocity scales with the natural log of the mass ratio.',
      timelineSteps: [
        { step: '01', title: 'Liftoff & Max-Q', detail: 'Punch through thick air' },
        { step: '02', title: 'MECO & Stage Sep', detail: 'Drop empty booster' },
        { step: '03', title: 'Orbital Insertion', detail: 'Hit 7.8 km/s sideways' },
      ],
      timelineText: 'Clear thick air, drop dead weight at MECO, sprint to orbit.',
      payoffText: 'Reusable boosters mean dropping a stage no longer wastes it.',
    },
    startups: {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `${t}: The Real Bottleneck`),
      subtitle: 'Retention, Unit Economics & Market Pull',
      mood: 'upbeat_pulse',
      bpm: 116,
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
      formula: 'LTV = (ARPU × Gross Margin) / Churn',
      mathText: 'Cut churn in half, and your acquisition budget doubles.',
      timelineSteps: [
        { step: '01', title: 'Pain Discovery', detail: '10 real user interviews' },
        { step: '02', title: 'Tight MVP', detail: 'Solve one sharp job' },
        { step: '03', title: 'Retention Lock', detail: 'Repeat weekly habit' },
      ],
      timelineText: 'Find acute pain, ship narrow, and earn repeat weekly use.',
      payoffText: 'Build a painkiller first—then scale becomes pure engineering.',
    },
    ai_tech: {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `How ${t} Actually Work`),
      subtitle: 'Architecture, Parallelism & Signal Flow',
      mood: 'curious_pluck',
      bpm: 118,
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
      formula: 'Attention(Q,K,V) = softmax(QKᵀ / √d_k) V',
      mathText: 'Scale by root-d to steady gradients, then weight values.',
      timelineSteps: [
        { step: '01', title: 'Tokenize & Embed', detail: 'Map text into vectors' },
        { step: '02', title: 'Route Signal', detail: 'Score pairwise context' },
        { step: '03', title: 'Project Next', detail: 'Sample top probability' },
      ],
      timelineText: 'Embed tokens, score context weights, and predict next.',
      payoffText: 'That matrix trick now powers code, vision, and reasoning.',
    },
    finance: {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `The Hidden Math of ${t}`),
      subtitle: 'Exponential Curves & Time Horizon',
      mood: 'calm_chords',
      bpm: 104,
      hookText: `Most underestimate ${subjectLower} by tenfold. Here is why.`,
      hookSub: 'Cold Open · Exponential Blindspot',
      statValue: '7.2 yrs',
      statLabel: 'Time to double at 10% annual return',
      statText: 'At ten percent a year, money doubles every seven years.',
      dialogueLine: 'Why does it feel slow early on? Effort drives year one, not math!',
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
      chartText: 'The final decade creates more wealth than the first twenty years.',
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
      formula: 'A = P · (1 + r / n)^(n·t)',
      mathText: 'Return matters, yet uninterrupted time in the exponent wins.',
      timelineSteps: [
        { step: '01', title: 'Seed Capital', detail: 'Automate tiny deposits' },
        { step: '02', title: 'Reinvest Yield', detail: 'Never break the loop' },
        { step: '03', title: 'Inflection Point', detail: 'Yield passes deposits' },
      ],
      timelineText: 'Automate deposits, reinvest yield, hit the inflection point.',
      payoffText: 'Consistency beats market timing—every single decade.',
    },
    biology: {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `Inside ${t}: How Biology Adapts`),
      subtitle: 'Feedback Loops, Chemistry & Timing',
      mood: 'curious_pluck',
      bpm: 110,
      hookText: `Right now, ${subjectLower} is rewiring how your cells spend energy.`,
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
      chartText: 'Syncing deep work to peak waves lifts clarity past ninety percent.',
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
      formula: 'R(t) = A · sin(2πt / T) + B',
      mathText: 'Period T locks the rhythm; amplitude A tracks recovery.',
      timelineSteps: [
        { step: '01', title: 'Cue Signal', detail: 'Light & chemistry trigger' },
        { step: '02', title: 'Peak Window', detail: 'High neural plasticity' },
        { step: '03', title: 'Reset Phase', detail: 'Clear metabolic waste' },
      ],
      timelineText: 'Trigger the cue, ride the peak window, protect the reset.',
      payoffText: 'Work with biology instead of against it—and focus feels easy.',
    },
    general: {
      title: buildTitleWithPrefix(seriesPrefix, topic, (t) => `${t}: What Most People Miss`),
      subtitle: 'First Principles, Mechanism & Real Impact',
      mood: 'upbeat_pulse',
      bpm: 114,
      hookText: `One hidden rule drives ${subjectLower}. Most people miss it.`,
      hookSub: 'Cold Open · Curiosity Hook',
      statValue: '80%',
      statLabel: `Of ${subjectTitle} outcomes driven by 1 core mechanism`,
      statText: 'Eighty percent of the outcome comes from one feedback loop.',
      dialogueLine: `So ${subjectLower} isn’t random? Not at all—watch the main lever.`,
      brollQuery: `${subjectLower} scientific illustration diagram`,
      brollText: 'Zoom past surface noise, and a simple pattern snaps into focus.',
      vsData: {
        leftLabel: 'Surface Guess',
        leftPoints: ['Focuses on symptoms', 'Linear cause & effect'],
        rightLabel: 'First Principles',
        rightPoints: ['Targets core constraint', 'Compounding leverage'],
        winner: 'right',
      },
      vsText: 'Surface guesses stall; first principles flip the whole picture.',
      chartData: {
        type: 'bar',
        title: `${subjectTitle} Leverage Comparison`,
        unit: '%',
        points: [
          { label: 'Default', value: 22 },
          { label: 'Tuned', value: 59 },
          { label: '1st Principle', value: 92, highlight: true },
        ],
      },
      chartText: 'Fix the core constraint, and output jumps more than fourfold.',
      codeSnippet: {
        language: 'python',
        filename: 'model_system.py',
        lines: [
          `def leverage_score(input_signal, constraint):`,
          '    gain = (input_signal ** 1.4) / max(constraint, 0.1)',
          '    return round(min(100.0, gain), 1)',
        ],
      },
      codeText: 'Removing one bottleneck unlocks nonlinear gains right away.',
      formula: 'Output = (Signal · Leverage) / Friction',
      mathText: 'Lowering friction beats pushing harder—every single time.',
      timelineSteps: [
        { step: '01', title: 'Isolate Signal', detail: 'Strip away surface noise' },
        { step: '02', title: 'Find Bottleneck', detail: 'Spot the tightest limit' },
        { step: '03', title: 'Compound Gain', detail: 'Scale what actually works' },
      ],
      timelineText: 'Isolate signal, clear the bottleneck, let gains compound.',
      payoffText: `Spot that pattern in ${subjectLower}, and you see it everywhere.`,
    },
  };

  return { topic, subjectTitle, domain, ...(blueprints[domain] || blueprints.general) };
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
      title: 'The Governing Law',
      subtitle: bp.formula,
      formula: bp.formula,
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
      title: 'The Big Takeaway',
      subtitle: 'Micro-Payoff & Next Loop',
      character: 'nova',
      speaker: 'nova',
      emotion: 'happy',
      text: bp.payoffText,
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
  - manim_math: formula, manimScene: "EmotionShowcaseScene"
  - timeline_flow / motion_diagram: timelineSteps [{ step, title, detail }]
- Allowed transitions: cut, zoom_punch, slide_left, flash
- Allowed sfx names: whoosh, pop, tap, chalk, paper, footstep, sparkle, thud, bell, chime, riser, swoosh_hit, type_tick, boom_sub, ui_click
- Include "youtube": { "titles": [3 A/B/C titles], "description": "...", "tags": [...], "pinnedCommentHook": "..." }.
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
  let modelUsed = 'deterministic-v2';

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
    modelUsed = 'deterministic-v2';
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
