#!/usr/bin/env node
/**
 * eMotion Autonomous Intent & Retention Director CLI.
 * Expands a short prompt into a retention-engineered manifest.json.
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import { expandPromptToManifest } from './intent_director.mjs';
import { detectHardwareProfile } from '../../core/src/hardware.mjs';

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') {
      flags.help = true;
    } else if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

function printHelp() {
  console.log(`Usage: emotion-director "<prompt>" [options]

Options:
  --prompt <text>       Short or full video idea (e.g. "black holes")
  --out <file.json>     Write manifest JSON to disk (defaults to stdout)
  --series <name>       Optional series name (e.g. "Cosmic Bites")
  --episode <num>       Optional episode number
  --format <fmt>        16:9 | 9:16 | youtube | short (default: 16:9)
  --ratio <ratio>       16:9 | 9:16
  --fps <fps>           24 | 30 | 60 (default: 30)
  --engine <engine>     remotion | hybrid | motion-canvas | manim | drawn (default: remotion)
  --provider <prov>     auto | ollama | openai | heuristic (default: auto)
  --model <name>        Ollama or OpenAI-compatible model name
  --offline             Force offline deterministic heuristic expansion
  --resolve-assets      Fetch/cache free Wikimedia B-roll or offline SVG fallback
`);
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    printHelp();
    return;
  }

  const prompt = String(flags.prompt || positional.join(' ') || '').trim();
  if (!prompt) {
    printHelp();
    process.exitCode = 1;
    return;
  }

  let hardwareProfile = null;
  try {
    hardwareProfile = detectHardwareProfile();
  } catch {
    // Non-fatal
  }

  const manifest = await expandPromptToManifest({
    prompt,
    series: flags.series ? String(flags.series) : undefined,
    episodeNumber: flags.episode ? Number(flags.episode) : undefined,
    format: flags.format ? String(flags.format) : '16:9',
    ratio: flags.ratio ? String(flags.ratio) : undefined,
    fps: flags.fps ? Number(flags.fps) : 30,
    engine: flags.engine ? String(flags.engine) : 'remotion',
    provider: flags.provider ? String(flags.provider) : 'auto',
    model: flags.model ? String(flags.model) : undefined,
    offline: Boolean(flags.offline),
    resolveAssets: Boolean(flags['resolve-assets']),
    hardwareProfile,
  });

  const payload = JSON.stringify(manifest, null, 2) + '\n';
  if (flags.out) {
    const outPath = path.resolve(String(flags.out));
    await fsp.mkdir(path.dirname(outPath), { recursive: true });
    await fsp.writeFile(outPath, payload, 'utf8');
    console.log(
      JSON.stringify({
        ok: true,
        out: outPath,
        title: manifest.title,
        scenes: manifest.scenes.length,
        durationSeconds: manifest.durationSeconds,
        providerUsed: manifest.meta?.providerUsed,
        retentionPassed: manifest.retentionReport?.passed,
      }),
    );
  } else {
    process.stdout.write(payload);
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain) {
  main().catch((err) => {
    console.error(`[emotion-director] ${err?.message || err}`);
    process.exit(1);
  });
}
