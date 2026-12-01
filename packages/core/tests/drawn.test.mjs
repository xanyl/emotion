import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import {
  createRng,
  getBoilStep,
  wobbleLine,
  wobbleLineSVG,
  sketchPoly,
  sketchEllipse,
  createPaperGrain,
  celShade,
  slicePolylineByProgress,
  drawProgressPath,
  onionSkinOverlay,
} from '../src/drawn.mjs';

function countNonZeroAlpha(ctx, width, height) {
  const data = ctx.getImageData(0, 0, width, height).data;
  let count = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 0) count++;
  }
  return count;
}

describe('drawn module', () => {
  it('computes seeded line boil on twos and threes at 8/12fps', () => {
    const b8_0 = getBoilStep({ frame: 0, fps: 24, boilFps: 8 });
    const b8_2 = getBoilStep({ frame: 2, fps: 24, boilFps: 8 });
    const b8_3 = getBoilStep({ frame: 3, fps: 24, boilFps: 8 });
    assert.equal(b8_0.holdFrames, 3);
    assert.equal(b8_0.boilStep, b8_2.boilStep);
    assert.notEqual(b8_0.boilStep, b8_3.boilStep);

    const b12_0 = getBoilStep({ frame: 0, fps: 24, boilFps: 12 });
    const b12_1 = getBoilStep({ frame: 1, fps: 24, boilFps: 12 });
    const b12_2 = getBoilStep({ frame: 2, fps: 24, boilFps: 12 });
    assert.equal(b12_0.holdFrames, 2);
    assert.equal(b12_0.boilStep, b12_1.boilStep);
    assert.notEqual(b12_0.boilStep, b12_2.boilStep);

    const rng1 = createRng(99);
    const rng2 = createRng(99);
    assert.equal(rng1(), rng2());
  });

  it('draws deterministic wobbly lines, polygons, and ellipses', () => {
    const ptsA = wobbleLine(null, 10, 20, 180, 90, { seed: 55, boilStep: 1 });
    const ptsB = wobbleLine(null, 10, 20, 180, 90, { seed: 55, boilStep: 1 });
    const ptsC = wobbleLine(null, 10, 20, 180, 90, { seed: 55, boilStep: 2 });
    assert.deepEqual(ptsA, ptsB);
    assert.notDeepEqual(ptsA, ptsC);

    const svgPath = wobbleLineSVG(0, 0, 100, 50, { seed: 12, boilStep: 0 });
    assert.ok(svgPath.startsWith('M '));

    const canvas = createCanvas(220, 220);
    const ctx = canvas.getContext('2d');
    wobbleLine(ctx, 20, 20, 200, 30, { strokeStyle: '#111827', lineWidth: 3 });
    sketchPoly(
      ctx,
      [
        { x: 40, y: 60 },
        { x: 180, y: 60 },
        { x: 150, y: 140 },
        { x: 60, y: 140 },
      ],
      { fillStyle: '#FDE68A', strokeStyle: '#111827' },
    );
    sketchEllipse(ctx, 110, 165, 55, 25, { fillStyle: '#BAE6FD', strokeStyle: '#0F172A' });
    assert.ok(countNonZeroAlpha(ctx, 220, 220) > 8000);
  });

  it('generates paper grain and renders hard-edged cel shading', () => {
    const paper = createPaperGrain(128, 128, { seed: 404, intensity: 28 });
    assert.equal(paper.data.length, 128 * 128 * 4);
    const uniqueR = new Set();
    for (let i = 0; i < 400; i += 4) uniqueR.add(paper.data[i]);
    assert.ok(uniqueR.size > 5, 'paper grain should contain varied pixel tones');

    const canvas = createCanvas(160, 160);
    const ctx = canvas.getContext('2d');
    celShade(
      ctx,
      (c) => {
        c.arc(80, 80, 48, 0, Math.PI * 2);
      },
      { baseColor: '#38BDF8', shadowColor: 'rgba(15, 23, 42, 0.35)' },
    );
    paper.applyTo(ctx, 0.25);
    assert.ok(countNonZeroAlpha(ctx, 160, 160) > 6500);
  });

  it('draws arc-length progressive paths and tinted onion skin ghosts', () => {
    const path = [
      { x: 20, y: 80 },
      { x: 90, y: 30 },
      { x: 160, y: 110 },
      { x: 220, y: 40 },
    ];
    assert.equal(slicePolylineByProgress(path, 0).length, 0);
    assert.equal(slicePolylineByProgress(path, 1).length, path.length);

    const counts = [];
    for (const prog of [0.25, 0.65, 1.0]) {
      const c = createCanvas(240, 140);
      const ctx = c.getContext('2d');
      drawProgressPath(ctx, path, prog, { strokeStyle: '#38BDF8', lineWidth: 5, nibColor: '#FBBF24' });
      counts.push(countNonZeroAlpha(ctx, 240, 140));
    }
    assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);

    const onionCanvas = createCanvas(180, 120);
    const oCtx = onionCanvas.getContext('2d');
    const drawDot = (c, f) => {
      c.fillStyle = '#0F172A';
      c.beginPath();
      c.arc(30 + f * 22, 60, 14, 0, Math.PI * 2);
      c.fill();
    };
    onionSkinOverlay(oCtx, drawDot, 3, { prevCount: 2, nextCount: 2, step: 1 });
    drawDot(oCtx, 3);
    assert.ok(countNonZeroAlpha(oCtx, 180, 120) > 1500);
  });
});
