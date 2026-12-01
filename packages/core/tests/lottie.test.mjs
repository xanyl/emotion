import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, LottieAnimation } from '@napi-rs/canvas';
import {
  parseLottieColor,
  createLottie,
  addShapeLayer,
  addPulseRing,
  addWaveformBars,
  validateLottie,
  exportLottieJson,
} from '../src/lottie.mjs';

describe('lottie module', () => {
  it('parses CSS colors into normalized Lottie RGBA arrays', () => {
    const c1 = parseLottieColor('#ff0000');
    assert.deepEqual(c1, [1, 0, 0, 1]);
    const c2 = parseLottieColor('rgba(0, 255, 128, 0.5)');
    assert.equal(c2[0], 0);
    assert.equal(c2[1], 1);
    assert.ok(Math.abs(c2[3] - 0.5) < 1e-6);
  });

  it('builds valid Lottie v5.7+ JSON with shape layers, pulse rings, and waveform bars', () => {
    const doc = createLottie({
      name: 'studio-badge',
      width: 320,
      height: 320,
      fps: 30,
      durationFrames: 60,
      background: '#0F172A',
    });

    addPulseRing(doc, { rings: 3, color: '#38BDF8', maxRadius: 110 });
    addWaveformBars(doc, { barCount: 7, color: '#818CF8', secondaryColor: '#22D3EE' });
    addShapeLayer(doc, {
      name: 'SpinStar',
      position: [160, 56, 0],
      rotation: [
        { t: 0, value: 0 },
        { t: 60, value: 360 },
      ],
      shapes: [
        { type: 'star', points: 5, innerRadius: 10, outerRadius: 22 },
        { type: 'fill', color: '#FBBF24' },
      ],
    });

    const validation = validateLottie(doc);
    assert.equal(validation.valid, true, validation.errors.join(', '));
    assert.equal(doc.v, '5.7.4');
    assert.ok(doc.layers.length >= 5);

    const jsonStr = exportLottieJson(doc);
    const parsed = JSON.parse(jsonStr);
    assert.equal(parsed.w, 320);
    assert.equal(parsed.op, 60);

    // Verify Skia / LottieAnimation loads and rasterizes animated frames cleanly
    const anim = LottieAnimation.loadFromData(jsonStr);
    assert.equal(anim.width, 320);
    assert.equal(anim.height, 320);
    assert.equal(anim.fps, 30);

    const c0 = createCanvas(320, 320);
    const ctx0 = c0.getContext('2d');
    anim.seekFrame(0);
    anim.render(ctx0);

    const c24 = createCanvas(320, 320);
    const ctx24 = c24.getContext('2d');
    anim.seekFrame(24);
    anim.render(ctx24);

    const d0 = ctx0.getImageData(0, 0, 320, 320).data;
    const d24 = ctx24.getImageData(0, 0, 320, 320).data;
    let diff = 0;
    for (let i = 0; i < d0.length; i++) {
      if (d0[i] !== d24[i]) diff++;
    }
    assert.ok(diff > 1000, 'Lottie frames should animate visibly over time');
  });

  it('rejects invalid Lottie schemas during export', () => {
    assert.throws(() => exportLottieJson({ w: 0, layers: null }), /Invalid Lottie JSON/);
  });
});
