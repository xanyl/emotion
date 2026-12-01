import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  lerp,
  invLerp,
  linear,
  easeInOutCubic,
  easeOutBack,
  easeOutElastic,
  easeOutBounce,
  cubicBezier,
  remap,
  interpolateKeyframes,
  spring,
  springDuration,
  SPRING_PRESETS,
  squashAndStretch,
  impactSquash,
  stagger,
  staggerValues,
} from '../src/motion.mjs';

describe('motion module', () => {
  it('supports basic math helpers', () => {
    assert.equal(clamp(15, 0, 10), 10);
    assert.equal(clamp(-3, 0, 10), 0);
    assert.equal(lerp(10, 20, 0.25), 12.5);
    assert.equal(invLerp(10, 20, 15), 0.5);
  });

  it('solves cubic-bezier curves accurately and monotonically', () => {
    const ease = cubicBezier(0.42, 0, 0.58, 1);
    assert.equal(ease(0), 0);
    assert.equal(ease(1), 1);
    assert.ok(Math.abs(ease(0.5) - 0.5) < 1e-4);

    // Steep edge curve tests Newton-Raphson + bisection fallback
    const snap = cubicBezier(0.16, 1, 0.3, 1);
    let prev = 0;
    for (let i = 0; i <= 20; i++) {
      const val = snap(i / 20);
      assert.ok(val >= prev - 1e-9);
      prev = val;
    }
    assert.throws(() => cubicBezier(-0.1, 0, 0.5, 1), RangeError);
  });

  it('evaluates named easing functions with expected curve properties', () => {
    for (const fn of [linear, easeInOutCubic, easeOutBack, easeOutElastic, easeOutBounce]) {
      assert.ok(Math.abs(fn(0)) < 1e-6);
      assert.ok(Math.abs(fn(1) - 1) < 1e-6);
    }
    // easeOutBack overshoots past 1 before settling
    assert.ok(easeOutBack(0.6) > 1);
    // easeOutElastic oscillates above and below 1 (peak near 0.15, trough near 0.35)
    assert.ok(easeOutElastic(0.15) > 1);
    assert.ok(easeOutElastic(0.35) < 1);
    // easeOutBounce stays within [0, 1] and hits peak at ~0.36
    assert.ok(easeOutBounce(0.36) > 0.9);
  });

  it('remaps and interpolates keyframes cleanly', () => {
    assert.equal(remap(5, 0, 10, 100, 200), 150);
    assert.equal(remap(-5, 0, 10, 100, 200, { extrapolateLeft: 'clamp' }), 100);
    assert.equal(remap(15, 0, 10, 100, 200, { extrapolateRight: 'extend' }), 250);

    const kfs = [
      { t: 0, value: 0 },
      { t: 10, value: 100, easing: 'linear' },
      { t: 20, value: 50, hold: true },
      { t: 30, value: 200 },
    ];
    assert.equal(interpolateKeyframes(kfs, 5), 50);
    assert.equal(interpolateKeyframes(kfs, 25), 50);
    assert.equal(interpolateKeyframes(kfs, 35), 200);
  });

  it('simulates analytical spring physics across underdamped and clamped modes', () => {
    assert.equal(spring({ frame: 0, fps: 30, from: 10, to: 100 }), 10);

    // Underdamped bouncy spring overshoots target
    const values = [];
    for (let f = 0; f <= 60; f++) {
      values.push(
        spring({
          frame: f,
          fps: 30,
          from: 0,
          to: 1,
          ...SPRING_PRESETS.bouncy,
        }),
      );
    }
    assert.ok(Math.max(...values) > 1.05, 'bouncy spring should overshoot');
    assert.ok(Math.abs(values[values.length - 1] - 1) < 0.02, 'spring should settle near target');

    // Overshoot clamping prevents exceeding target range
    for (let f = 0; f <= 40; f++) {
      const val = spring({
        frame: f,
        fps: 30,
        stiffness: 220,
        damping: 8,
        mass: 1,
        overshootClamping: true,
      });
      assert.ok(val >= 0 && val <= 1);
    }

    const dur = springDuration({ fps: 30, ...SPRING_PRESETS.snappy });
    assert.ok(dur > 5 && dur < 120);
    assert.equal(spring({ frame: dur, durationInFrames: dur, fps: 30 }), 1);
  });

  it('preserves 2D volume in squashAndStretch and impactSquash', () => {
    const stretched = squashAndStretch({ amount: 0.25, axis: 'y' });
    assert.ok(Math.abs(stretched.scaleY - 1.25) < 1e-9);
    assert.ok(Math.abs(stretched.areaRatio - 1) < 1e-9);
    assert.ok(Math.abs(stretched.scaleX * stretched.scaleY - 1) < 1e-9);

    const velDriven = squashAndStretch({ velocity: 120, axis: 'x' });
    assert.ok(velDriven.scaleX > 1);
    assert.ok(velDriven.scaleY < 1);
    assert.ok(Math.abs(velDriven.scaleX * velDriven.scaleY - 1) < 1e-9);

    const hit = impactSquash({ frame: 10, impactFrame: 10, intensity: 0.3 });
    assert.ok(hit.scaleY < 1);
    assert.ok(hit.scaleX > 1);
    assert.ok(Math.abs(hit.areaRatio - 1) < 1e-9);
  });

  it('computes stagger timing for start, end, center, and edges origins', () => {
    const startOrder = staggerValues(4, { frame: 6, stepFrames: 4, durationFrames: 10, from: 'start' });
    assert.ok(startOrder[0].progress > startOrder[3].progress);

    const endOrder = staggerValues(4, { frame: 6, stepFrames: 4, durationFrames: 10, from: 'end' });
    assert.ok(endOrder[3].progress > endOrder[0].progress);

    const centerOrder = staggerValues(5, { frame: 5, stepFrames: 4, durationFrames: 10, from: 'center' });
    assert.equal(centerOrder[2].delayFrames, 0);
    assert.ok(centerOrder[2].progress > centerOrder[0].progress);

    const single = stagger({ index: 0, count: 3, frame: 20, durationFrames: 10 });
    assert.equal(single.finished, true);
  });
});
