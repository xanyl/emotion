import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createLottie,
  addPulseRing,
  addWaveformBars,
  exportLottieJson,
  validateLottie,
} from '../../packages/core/src/lottie.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function buildBadgeLottie() {
  const doc = createLottie({
    name: 'emotion-studio-badge',
    width: 240,
    height: 240,
    fps: 30,
    durationFrames: 90,
  });

  addPulseRing(doc, {
    name: 'Pulse Ring',
    x: 120,
    y: 120,
    rings: 3,
    minRadius: 36,
    maxRadius: 110,
    strokeWidth: 9,
    color: '#38BDF8',
    cycleFrames: 45,
    staggerFrames: 15,
  });

  addWaveformBars(doc, {
    name: 'Voice Waveform',
    x: 120,
    y: 120,
    barCount: 7,
    barWidth: 15,
    gap: 9,
    minHeight: 28,
    maxHeight: 136,
    roundness: 7,
    color: '#38BDF8',
    secondaryColor: '#A855F7',
    sampleStepFrames: 6,
  });

  const check = validateLottie(doc);
  if (!check.valid) {
    throw new Error(`Invalid badge Lottie: ${check.errors.join('; ')}`);
  }
  return doc;
}

const outPath = path.join(__dirname, 'badge.lottie.json');
const lottieDoc = buildBadgeLottie();
await fs.writeFile(outPath, exportLottieJson(lottieDoc, { pretty: true }) + '\n', 'utf8');
console.log(JSON.stringify({ ok: true, outPath, layers: lottieDoc.layers.length, frames: lottieDoc.op }));
