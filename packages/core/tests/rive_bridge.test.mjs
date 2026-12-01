import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import {
  validateOpenStateMachine,
  OpenStateMachine,
  createEmotionStateMachine,
  RiveBridge,
  createRiveBridge,
} from '../src/rive_bridge.mjs';

describe('rive_bridge module', () => {
  it('validates OpenStateMachine schemas and rejects malformed definitions', () => {
    const bad = validateOpenStateMachine({
      initialState: 'missing',
      states: [{ name: 'idle' }],
      transitions: [{ from: 'idle', to: 'ghost' }],
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.length >= 2);
  });

  it('evaluates boolean, numeric, and trigger transitions with pose interpolation', () => {
    const sm = createEmotionStateMachine('neutral');
    const transitions = [];
    sm.onStateChange((ev) => transitions.push(ev));

    assert.equal(sm.evaluate().state, 'idle');

    sm.setInput('speaking', true);
    const started = sm.advance(0.01);
    assert.equal(started.state, 'speaking');
    assert.equal(started.isTransitioning, true);
    assert.equal(started.transitionProgress, 0);

    const mid = sm.advance(0.09);
    assert.equal(mid.state, 'speaking');
    assert.equal(mid.isTransitioning, true);
    assert.ok(mid.pose.scale > 1.0 && mid.pose.scale < 1.04);

    sm.advance(0.2);
    assert.equal(sm.evaluate().isTransitioning, false);

    sm.fireTrigger('pulse');
    sm.advance(0.05);
    assert.equal(sm.evaluate().state, 'pulseAccent');
    assert.equal(sm.getInput('pulse'), false, 'trigger should reset after consumption');

    // ExitTime prevents leaving pulseAccent until duration ~95% complete
    sm.advance(0.1);
    assert.equal(sm.evaluate().state, 'pulseAccent');
    sm.advance(0.3);
    assert.equal(sm.evaluate().state, 'idle');
    assert.ok(transitions.length >= 3);
  });

  it('runs zero-cost Canvas2D fallback cleanly when no .riv file is supplied', async () => {
    const bridge = await createRiveBridge();
    assert.equal(bridge.mode, 'canvas2d-fallback');
    assert.equal(bridge.getStatus().hasRiveFile, false);

    const c1 = createCanvas(240, 240);
    bridge.advance(1 / 30);
    const res1 = bridge.render(c1);
    assert.equal(res1.mode, 'canvas2d-fallback');

    bridge.setInput('energy', 0.95);
    bridge.advance(0.35);
    const c2 = createCanvas(240, 240);
    bridge.render(c2);

    const png1 = c1.toBuffer('image/png');
    const png2 = c2.toBuffer('image/png');
    assert.ok(png1.length > 1000);
    assert.notEqual(Buffer.compare(png1, png2), 0);
    bridge.dispose();
  });

  it('handles malformed .riv buffers gracefully with fallbackOnError and strictly when disabled', async () => {
    const corrupt = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const bridgeFallback = await createRiveBridge({
      rivBuffer: corrupt,
      fallbackOnError: true,
    });
    assert.equal(bridgeFallback.mode, 'canvas2d-fallback');
    assert.ok(bridgeFallback.getStatus().lastError);

    const strictBridge = new RiveBridge({
      rivBuffer: corrupt,
      fallbackOnError: false,
    });
    await assert.rejects(() => strictBridge.init());
  });
});
