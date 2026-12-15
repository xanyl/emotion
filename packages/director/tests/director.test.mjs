import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expandPromptToManifest } from '../src/intent_director.mjs';
import {
  CINEMA_ARCHETYPES,
  MAX_CAPTION_CHARS_PER_LINE,
  VALID_CURVE_TYPES,
  VALID_NODE_ROLES,
  enforceRetentionRules,
  validateRetentionManifest,
  wrapCaptionLines,
} from '../src/retention_rules.mjs';

describe('retention rules & caption wrapping', () => {
  it('wraps captions losslessly to <=44 chars per line without dropping words', () => {
    const sentence =
      'This is a deliberately conversational sentence designed to verify automatic wrapping under forty-four characters.';
    const lines = wrapCaptionLines(sentence);
    assert.ok(lines.length >= 2);
    for (const line of lines) {
      assert.ok(line.length <= MAX_CAPTION_CHARS_PER_LINE, `Line too long (${line.length}): ${line}`);
    }
    assert.equal(lines.join(' '), sentence);

    const capped = wrapCaptionLines(sentence, MAX_CAPTION_CHARS_PER_LINE, 2);
    assert.equal(capped.length, 2);
  });

  it('prevents duplicate Why/How prefixes and avoids mid-sentence truncation across domains', async () => {
    const prompts = [
      'why rockets use stages',
      'black holes',
      'why startups fail',
      'attention transformers',
      'compound interest',
      'sleep cycles',
      'quantum computing',
    ];
    for (const prompt of prompts) {
      const m = await expandPromptToManifest({
        prompt,
        series: 'Tech Explained',
        episodeNumber: 1,
        offline: true,
      });
      assert.doesNotMatch(m.title, /\b(Why|How)\s+\1\b/i, `Duplicate prefix in title: ${m.title}`);
      for (const ytTitle of m.youtube.titles) {
        assert.doesNotMatch(ytTitle, /\bAbout\s+(Why|How)\b/i, `Awkward About Why/How in: ${ytTitle}`);
        assert.doesNotMatch(ytTitle, /\b(Why|How)\s+\1\b/i, `Duplicate prefix in ytTitle: ${ytTitle}`);
      }
      for (const sc of m.scenes) {
        assert.ok(!sc.text.includes('…'), `Truncated text in ${prompt}/${sc.id}: ${sc.text}`);
        const lines = sc.text.split('\n');
        assert.ok(lines.length <= 2, `Too many lines in ${prompt}/${sc.id}: ${sc.text}`);
        for (const line of lines) {
          assert.ok(line.length <= 44, `Line too long in ${prompt}/${sc.id}: ${line}`);
        }
      }
    }
  });
});

describe('intent & retention scriptwriter', () => {
  it('expands a 2-word vague prompt ("black holes") offline into all 10 cinema archetypes', async () => {
    const manifest = await expandPromptToManifest({
      prompt: 'black holes',
      series: 'Cosmic Bites',
      episodeNumber: 3,
      format: '16:9',
      offline: true,
    });

    assert.equal(manifest.ratio, '16:9');
    assert.equal(manifest.fps, 30);
    assert.equal(manifest.series, 'Cosmic Bites');
    assert.equal(manifest.episodeNumber, 3);
    assert.equal(manifest.meta.providerUsed, 'heuristic');
    assert.equal(manifest.scenes.length, 10);

    // 0-5s cold open hook
    assert.equal(manifest.scenes[0].archetype, 'hook_kinetic');
    assert.ok(manifest.scenes[0].start === 0 && manifest.scenes[0].duration <= 5.0);

    // Cycles across all 10 cinema archetypes
    const used = new Set(manifest.scenes.map((s) => s.archetype));
    for (const arch of CINEMA_ARCHETYPES) {
      assert.ok(used.has(arch), `Missing cinema archetype: ${arch}`);
    }

    // Beat pacing 2.5-4.0s and <= 44 chars/line
    for (const sc of manifest.scenes) {
      assert.ok(sc.duration >= 2.5 && sc.duration <= 4.0, `${sc.id} duration ${sc.duration} out of [2.5, 4.0]`);
      for (const line of String(sc.text).split('\n')) {
        assert.ok(line.length <= 44, `${sc.id} line exceeds 44 chars: "${line}"`);
      }
    }

    // Structured scene props & retention SFX
    const chartScene = manifest.scenes.find((s) => s.archetype === 'data_chart');
    assert.ok(chartScene.chartData?.points?.length >= 3);

    const vsScene = manifest.scenes.find((s) => s.archetype === 'vs_split');
    assert.ok(vsScene.vsData?.leftLabel && vsScene.vsData?.rightLabel);

    const codeScene = manifest.scenes.find((s) => s.archetype === 'code_terminal');
    assert.ok(codeScene.codeSnippet?.lines?.length >= 2);
    assert.ok(codeScene.sfx.some((s) => s.name === 'type_tick'));

    const timelineScene = manifest.scenes.find((s) => s.archetype === 'timeline_flow');
    assert.ok(timelineScene.timelineSteps?.length >= 3);

    const statScene = manifest.scenes.find((s) => s.archetype === 'callout_stat');
    assert.ok(statScene.statValue && statScene.statLabel);
    assert.ok(statScene.sfx.some((s) => s.name === 'boom_sub'));

    const dialogueScene = manifest.scenes.find((s) => s.archetype === 'dialogue_stage');
    assert.ok(dialogueScene.secondarySpeaker);
    assert.ok(dialogueScene.sfx.some((s) => s.name === 'swoosh_hit'));

    assert.ok(manifest.scenes[0].sfx.some((s) => s.name === 'riser'));

    // Short extraction range & YouTube SEO seed
    assert.ok(manifest.shortRange && manifest.shortRange.end > manifest.shortRange.start);
    assert.ok(manifest.youtube?.titles?.length === 3);
    assert.ok(manifest.youtube?.chapters?.length === 10);
    assert.ok(manifest.youtube?.tags?.length >= 3);

    const report = validateRetentionManifest(manifest);
    assert.equal(report.passed, true, `Retention report failed: ${report.issues.join('; ')}`);
    assert.equal(report.score, 100);
  });

  it('expands "why startups fail" into native 9:16 short format and resolves offline B-roll SVG fallback', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-director-assets-'));
    try {
      const manifest = await expandPromptToManifest({
        prompt: 'why startups fail',
        format: '9:16',
        engine: 'hybrid',
        offline: true,
        resolveAssets: true,
        assetCacheDir: tmpDir,
      });

      assert.equal(manifest.ratio, '9:16');
      assert.equal(manifest.engine, 'hybrid');
      assert.equal(manifest.retentionReport.passed, true);

      const mathScene = manifest.scenes.find((s) => s.archetype === 'manim_math');
      assert.equal(mathScene.engine, 'manim');

      const diagramScene = manifest.scenes.find((s) => s.archetype === 'motion_diagram');
      assert.equal(diagramScene.engine, 'motion-canvas');

      const brollScene = manifest.scenes.find((s) => s.archetype === 'broll_kenburns');
      assert.ok(brollScene.brollImage?.startsWith('data:image/svg+xml;base64,'));
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports mocked Ollama JSON responses with <think> blocks and enforces retention rules', async () => {
    const mockOllamaResponse = {
      title: 'DeepSeek Mock Video',
      scenes: [
        {
          id: 'open',
          archetype: 'data_chart', // Intentionally wrong archetype on scene 1 to test enforcement!
          title: 'Too Long Line Test',
          text: 'This is a very long first sentence that definitely exceeds forty-four characters if not wrapped properly by the retention director.',
          duration: 8.5, // Intentionally too long to test 0-5s clamping!
        },
        {
          id: 'beat-2',
          archetype: 'callout_stat',
          title: 'Key Stat',
          text: 'Ninety percent of latency disappears instantly.',
          statValue: '90%',
          statLabel: 'Latency drop',
          duration: 3.1,
        },
      ],
    };

    const manifest = await expandPromptToManifest({
      prompt: 'why caches matter',
      provider: 'ollama',
      hardwareProfile: { recommendedOllamaModel: 'qwen2.5:3b' },
      fetchImpl: async (url, init) => {
        assert.ok(url.endsWith('/chat/completions'));
        const body = JSON.parse(init.body);
        assert.equal(body.model, 'qwen2.5:3b');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content: `<think>Planning high retention video...</think>\n\`\`\`json\n${JSON.stringify(mockOllamaResponse)}\n\`\`\``,
                },
              },
            ],
          }),
        };
      },
    });

    assert.equal(manifest.meta.providerUsed, 'ollama');
    assert.equal(manifest.meta.modelUsed, 'qwen2.5:3b');
    assert.equal(manifest.scenes[0].archetype, 'hook_kinetic');
    assert.ok(manifest.scenes[0].duration <= 5.0);
    assert.equal(manifest.retentionReport.passed, true);
  });

  it('falls back gracefully from unreachable Ollama to deterministic heuristic in auto mode', async () => {
    const manifest = await expandPromptToManifest({
      prompt: 'why rockets use stages',
      provider: 'auto',
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED 127.0.0.1:11434');
      },
    });

    assert.equal(manifest.meta.providerUsed, 'heuristic');
    assert.equal(manifest.scenes.length, 10);
    assert.equal(manifest.retentionReport.passed, true);
  });

  it('enriches manim_math and motion_diagram scenes across domains in offline mode', async () => {
    const cases = [
      { prompt: 'why rockets use stages', expectedCurve: 'logarithm' },
      { prompt: 'black holes', expectedCurve: 'parabola' },
      { prompt: 'attention transformers', expectedCurve: 'logistic' },
      { prompt: 'quantum computing', expectedCurve: 'sine' },
      { prompt: 'compound interest', expectedCurve: 'exponential' },
      { prompt: 'sleep cycles', expectedCurve: 'sine' },
      { prompt: 'crispr gene editing', expectedCurve: 'logistic' },
      { prompt: 'lithium batteries', expectedCurve: 'logarithm' },
    ];

    for (const { prompt, expectedCurve } of cases) {
      const m = await expandPromptToManifest({ prompt, offline: true });
      assert.equal(m.retentionReport.passed, true, `Retention failed for ${prompt}`);

      const math = m.scenes.find((s) => s.archetype === 'manim_math');
      assert.ok(math, `Missing manim_math in ${prompt}`);
      assert.ok(math.formula && math.formula.length >= 5);
      assert.equal(math.curveType, expectedCurve, `Unexpected curveType for ${prompt}`);
      assert.ok(VALID_CURVE_TYPES.includes(math.curveType));
      assert.ok(Array.isArray(math.variables) && math.variables.length >= 2);
      assert.ok(math.variables.some((v) => v.highlight === true));
      for (const v of math.variables) {
        assert.ok(v.symbol && v.label && typeof v.highlight === 'boolean');
      }
      assert.ok(Array.isArray(math.derivationSteps) && math.derivationSteps.length >= 3);
      assert.ok(math.axisLabels?.x && math.axisLabels?.y);

      const diagram = m.scenes.find((s) => s.archetype === 'motion_diagram');
      assert.ok(diagram, `Missing motion_diagram in ${prompt}`);
      assert.ok(Array.isArray(diagram.nodes) && diagram.nodes.length >= 3);
      const nodeIds = new Set(diagram.nodes.map((n) => n.id));
      for (const node of diagram.nodes) {
        assert.ok(node.id && node.label && node.sublabel);
        assert.ok(VALID_NODE_ROLES.includes(node.role), `Invalid node role: ${node.role}`);
      }
      assert.ok(Array.isArray(diagram.edges) && diagram.edges.length >= 2);
      for (const edge of diagram.edges) {
        assert.ok(nodeIds.has(edge.from), `Edge from "${edge.from}" missing in nodes`);
        assert.ok(nodeIds.has(edge.to), `Edge to "${edge.to}" missing in nodes`);
        assert.notEqual(edge.from, edge.to);
        assert.ok(edge.label);
      }
    }
  });

  it('normalizes partial LLM manim_math and motion_diagram scenes and validates schema', async () => {
    const partialLlm = {
      title: 'Rocket Staging Math',
      scenes: [
        {
          id: 's1',
          archetype: 'hook_kinetic',
          title: 'Cold Open',
          text: 'Why do rockets drop tanks mid-flight?',
        },
        {
          id: 's2',
          archetype: 'manim_math',
          title: 'Mass Ratio Law',
          formula: 'Δv = I_sp · g₀ · ln(m₀ / m_f)',
          text: 'Velocity climbs with the natural log of mass.',
        },
        {
          id: 's3',
          archetype: 'motion_diagram',
          title: 'Staging Pipeline',
          text: 'Drop dead weight, ignite upper engine, hit orbit.',
          timelineSteps: [
            { step: '01', title: 'Liftoff', detail: 'Burn stage one' },
            { step: '02', title: 'Separate', detail: 'Drop empty tank' },
            { step: '03', title: 'Orbit', detail: 'Reach 7.8 km/s' },
          ],
        },
      ],
    };

    const m = await expandPromptToManifest({
      prompt: 'rocket staging',
      provider: 'ollama',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify(partialLlm) } }],
        }),
      }),
    });

    const math = m.scenes.find((s) => s.archetype === 'manim_math');
    assert.equal(math.curveType, 'logarithm');
    assert.ok(math.variables.length >= 2);
    assert.ok(math.variables.some((v) => v.symbol === 'Δv'));
    assert.ok(math.derivationSteps.length >= 3);

    const diagram = m.scenes.find((s) => s.archetype === 'motion_diagram');
    assert.equal(diagram.nodes.length, 3);
    assert.ok(diagram.edges.length >= 2);
    assert.equal(m.retentionReport.passed, true);

    // Direct validation rejects raw un-normalized manim_math / motion_diagram missing required fields
    const badReport = validateRetentionManifest({
      scenes: [
        { id: 'h', archetype: 'hook_kinetic', text: 'Short hook line here.', duration: 3.0 },
        { id: 'm', archetype: 'manim_math', text: 'Math without formula or vars.', duration: 3.0 },
        { id: 'd', archetype: 'motion_diagram', text: 'Diagram without nodes.', duration: 3.0 },
      ],
      shortRange: { start: 0, end: 9 },
      youtube: { titles: ['Test'] },
    });
    assert.equal(badReport.passed, false);
    assert.ok(badReport.issues.some((i) => i.includes('manim_math')));
    assert.ok(badReport.issues.some((i) => i.includes('motion_diagram')));

    // Direct enforceRetentionRules replaces placeholder formula and builds diagram nodes from bullets
    const normalized = enforceRetentionRules({
      title: 'Exponential Growth',
      scenes: [
        { id: 's1', archetype: 'hook_kinetic', text: 'Watch growth bend vertical fast.' },
        { id: 's2', archetype: 'manim_math', formula: 'TBD', text: 'Compound growth bends exponentially.' },
        {
          id: 's3',
          archetype: 'motion_diagram',
          text: 'Inputs loop into compounding gains.',
          bullets: ['Seed Capital', 'Reinvest Gains', 'Compound Surge'],
        },
      ],
    });
    const normMath = normalized.scenes[1];
    assert.notEqual(normMath.formula, 'TBD');
    assert.equal(normMath.curveType, 'exponential');
    assert.ok(normMath.variables.length >= 2);
    const normDiag = normalized.scenes[2];
    assert.equal(normDiag.nodes.length, 3);
    assert.ok(normDiag.edges.length >= 2);
  });

  it('produces diverse domain storytelling, concrete comparisons, and tight A/B/C YouTube titles', async () => {
    const prompts = [
      'quantum computing',
      'why caches matter',
      'black holes',
      'compound interest',
      'crispr gene editing',
      'chess endgames',
    ];

    const formulas = new Set();
    const statValues = new Set();
    const vsRights = new Set();
    const codeFiles = new Set();

    for (const prompt of prompts) {
      const m = await expandPromptToManifest({
        prompt,
        series: 'Deep Dive',
        episodeNumber: 2,
        offline: true,
      });

      formulas.add(m.scenes.find((s) => s.archetype === 'manim_math').formula);
      statValues.add(m.scenes.find((s) => s.archetype === 'callout_stat').statValue);
      vsRights.add(m.scenes.find((s) => s.archetype === 'vs_split').vsData.rightLabel);
      codeFiles.add(m.scenes.find((s) => s.archetype === 'code_terminal').codeSnippet.filename);

      assert.equal(m.youtube.titles.length, 3);
      assert.equal(new Set(m.youtube.titles).size, 3, `Duplicate A/B/C titles for ${prompt}`);
      for (const ytTitle of m.youtube.titles) {
        assert.ok(ytTitle.length <= 70, `Title exceeds 70 chars: ${ytTitle}`);
        assert.doesNotMatch(ytTitle, /\b(Why|How|What)\s+\1\b/i);
        assert.doesNotMatch(ytTitle, /\bAbout\s+(Why|How|What)\b/i);
      }
    }

    assert.equal(formulas.size, prompts.length, 'Expected distinct formulas across domains/sub-topics');
    assert.equal(statValues.size, prompts.length, 'Expected distinct callout_stat values');
    assert.equal(vsRights.size, prompts.length, 'Expected distinct vs_split comparisons');
    assert.equal(codeFiles.size, prompts.length, 'Expected distinct code_terminal filenames');
  });
});
