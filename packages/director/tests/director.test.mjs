import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expandPromptToManifest } from '../src/intent_director.mjs';
import {
  CINEMA_ARCHETYPES,
  MAX_CAPTION_CHARS_PER_LINE,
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
});
