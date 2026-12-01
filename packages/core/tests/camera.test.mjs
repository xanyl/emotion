import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { Camera2D, getSafeAreas } from '../src/camera.mjs';

describe('camera module', () => {
  it('interpolates keyframed pan, zoom, and rotation across sparse channels', () => {
    const cam = new Camera2D({
      width: 1920,
      height: 1080,
      keyframes: [
        { t: 0, x: 0, y: 0, zoom: 1, rotation: 0 },
        { t: 30, x: 200, zoom: 2 },
        { t: 60, y: -120, rotation: 0.5 },
      ],
    });

    const p0 = cam.sample(0);
    assert.equal(p0.x, 0);
    assert.equal(p0.zoom, 1);

    const p30 = cam.sample(30);
    assert.equal(p30.x, 200);
    assert.equal(p30.zoom, 2);
    assert.ok(p30.y < 0 && p30.y > -120);
    assert.ok(p30.rotation > 0 && p30.rotation < 0.5);

    const p60 = cam.sample(60);
    assert.equal(p60.x, 200);
    assert.equal(p60.y, -120);
    assert.equal(p60.rotation, 0.5);
  });

  it('produces deterministic seeded camera shake inside [start, end]', () => {
    const cam = new Camera2D({ width: 1280, height: 720, shakeSeed: 777 });
    cam.addShake({ start: 10, end: 40, amplitudeX: 25, amplitudeY: 15, decay: 2 });

    assert.equal(cam.sample(5).shakeX, 0);
    assert.equal(cam.sample(45).shakeX, 0);

    const s18a = cam.sample(18);
    const s18b = cam.sample(18);
    assert.equal(s18a.shakeX, s18b.shakeX);
    assert.ok(Math.abs(s18a.shakeX) > 0 || Math.abs(s18a.shakeY) > 0);
  });

  it('computes multi-plane parallax transforms and exact world/screen roundtrip', () => {
    const cam = new Camera2D({ width: 1920, height: 1080, x: 120, y: -60, zoom: 1.5, rotation: 0.25 });

    const bg = cam.getLayerTransform({ depth: 0.25 }, 0);
    const mid = cam.getLayerTransform({ depth: 1.0 }, 0);
    const fg = cam.getLayerTransform({ depth: 1.5 }, 0);
    const hud = cam.getLayerTransform({ depth: 0 }, 0);

    assert.equal(hud.effectiveX, 0);
    assert.equal(hud.effectiveZoom, 1);
    assert.ok(Math.abs(bg.effectiveX) < Math.abs(mid.effectiveX));
    assert.ok(Math.abs(fg.effectiveX) > Math.abs(mid.effectiveX));

    const worldPt = { x: 245, y: -115 };
    const screenPt = cam.worldToScreen(worldPt.x, worldPt.y, 0, 1);
    const backPt = cam.screenToWorld(screenPt.x, screenPt.y, 0, 1);
    assert.ok(Math.abs(backPt.x - worldPt.x) < 1e-6);
    assert.ok(Math.abs(backPt.y - worldPt.y) < 1e-6);
  });

  it('applies Canvas2D transforms and draws safe-area guides for 16:9 and 9:16', () => {
    const cam16x9 = new Camera2D({ aspect: '16:9', x: 50, y: 20, zoom: 1.2 });
    const safe16x9 = cam16x9.getSafeAreas();
    assert.equal(safe16x9.aspect, '16:9');
    assert.equal(safe16x9.width, 1920);
    assert.equal(safe16x9.height, 1080);
    assert.equal(safe16x9.ruleOfThirds.intersections.length, 4);

    const safe9x16 = getSafeAreas({ aspect: '9:16' });
    assert.equal(safe9x16.aspect, '9:16');
    assert.equal(safe9x16.width, 1080);
    assert.equal(safe9x16.height, 1920);
    assert.ok(safe9x16.socialSafe.bottom < safe9x16.actionSafe.bottom);

    const focus = cam16x9.focusOn({ x: 100, y: 50, width: 400, height: 200 });
    assert.equal(focus.x, 300);
    assert.equal(focus.y, 150);
    assert.ok(focus.zoom > 1);

    const canvas = createCanvas(320, 180);
    const ctx = canvas.getContext('2d');
    const cSmall = new Camera2D({ width: 320, height: 180, x: 10, zoom: 1.1 });
    ctx.save();
    cSmall.applyLayerTransform(ctx, { depth: 1 }, 0);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(-30, -30, 60, 60);
    ctx.restore();
    cSmall.drawGuides(ctx);
    assert.ok(canvas.toBuffer('image/png').length > 500);
  });
});
