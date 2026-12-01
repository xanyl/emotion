import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import {
  solveTwoBoneIK,
  EMOTIONS,
  EMOTION_NAMES,
  getEmotionPose,
  blendEmotions,
  computeBlink,
  VISEMES,
  VISEME_CODES,
  getVisemeGeometry,
  CHARACTER_PRESETS,
  CharacterRig2D,
  createRig,
} from '../src/rig.mjs';

describe('rig module', () => {
  it('solves analytical 2-bone IK accurately and handles clamping & bend directions', () => {
    const root = { x: 0, y: 0 };
    const target = { x: 60, y: 40 };
    const l1 = 50;
    const l2 = 45;

    const solPos = solveTwoBoneIK(root, target, l1, l2, { bendDirection: 1 });
    const solNeg = solveTwoBoneIK(root, target, l1, l2, { bendDirection: -1 });

    assert.equal(solPos.clamped, false);
    assert.ok(Math.abs(Math.hypot(solPos.joint.x - root.x, solPos.joint.y - root.y) - l1) < 1e-6);
    assert.ok(Math.abs(Math.hypot(solPos.end.x - solPos.joint.x, solPos.end.y - solPos.joint.y) - l2) < 1e-6);
    assert.ok(Math.hypot(solPos.end.x - target.x, solPos.end.y - target.y) < 1e-6);
    assert.notEqual(Math.round(solPos.joint.y * 100), Math.round(solNeg.joint.y * 100));

    // Out-of-reach target clamps cleanly without NaN
    const far = solveTwoBoneIK(root, { x: 500, y: 0 }, l1, l2);
    assert.equal(far.clamped, true);
    assert.ok(Number.isFinite(far.joint.x) && Number.isFinite(far.end.x));
    assert.ok(far.reach <= l1 + l2);

    // Zero-distance target stays finite
    const zero = solveTwoBoneIK(root, { x: 0, y: 0 }, l1, l2);
    assert.ok(Number.isFinite(zero.joint.x) && Number.isFinite(zero.joint.y));
  });

  it('defines all 9 emotions, blending, and deterministic blink cycles', () => {
    const expected = [
      'neutral',
      'happy',
      'excited',
      'sad',
      'angry',
      'surprised',
      'thinking',
      'skeptical',
      'worried',
    ];
    for (const emo of expected) {
      assert.ok(emo in EMOTIONS, `Missing emotion ${emo}`);
      assert.ok(EMOTION_NAMES.includes(emo));
    }

    const blended = blendEmotions('sad', 'happy', 0.5);
    assert.ok(blended.mouthSmile > EMOTIONS.sad.mouthSmile);
    assert.ok(blended.mouthSmile < EMOTIONS.happy.mouthSmile);

    const intense = getEmotionPose('surprised', 1.2);
    assert.ok(intense.eyeOpenLeft > EMOTIONS.surprised.eyeOpenLeft);

    const blinkVals = [];
    for (let f = 0; f < 150; f++) {
      const b = computeBlink({ frame: f, fps: 30 });
      assert.ok(b >= 0 && b <= 1);
      blinkVals.push(b);
    }
    assert.ok(Math.max(...blinkVals) > 0.5, 'character should blink at least once in 5 seconds');
  });

  it('provides all Preston Blair viseme shapes (X, A, B, C, D, E, F, G, H)', () => {
    const expected = ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    assert.deepEqual(VISEME_CODES, expected);
    for (const code of expected) {
      assert.ok(code in VISEMES);
      const geom = getVisemeGeometry(code, { mouthOpen: 0.9, smile: 0.2 });
      assert.ok(geom.path.startsWith('M '));
    }
    const wide = getVisemeGeometry('D', { mouthOpen: 1 });
    const pucker = getVisemeGeometry('F', { mouthOpen: 1 });
    assert.ok(wide.height > pucker.height);
    assert.ok(wide.width > pucker.width);
  });

  it('renders all 3 presets (nova, chalk, bit) via both Canvas2D and SVG', () => {
    assert.deepEqual(Object.keys(CHARACTER_PRESETS), ['nova', 'chalk', 'bit']);

    for (const preset of ['nova', 'chalk', 'bit']) {
      const rig = createRig(preset);
      assert.ok(rig instanceof CharacterRig2D);

      const stateHappyD = rig.evaluate({
        frame: 12,
        fps: 30,
        emotion: 'happy',
        viseme: 'D',
        mouthOpen: 0.9,
        gesture: 'wave',
        x: 160,
        y: 310,
      });
      const stateAngryX = rig.evaluate({
        frame: 12,
        fps: 30,
        emotion: 'angry',
        viseme: 'X',
        mouthOpen: 0,
        gesture: 'explain',
        x: 160,
        y: 310,
      });

      const svg1 = rig.renderSVG(stateHappyD, { width: 320, height: 360 });
      const svg2 = rig.renderSVG(stateAngryX, { width: 320, height: 360 });
      assert.ok(svg1.startsWith('<svg ') && svg1.endsWith('</svg>'));
      assert.ok(svg1.includes(`data-character="${preset}"`));
      assert.ok(svg1.includes('data-viseme="D"'));
      assert.ok(svg2.includes('data-viseme="X"'));
      assert.notEqual(svg1, svg2);

      const c1 = createCanvas(320, 360);
      const ctx1 = c1.getContext('2d');
      rig.renderCanvas(ctx1, stateHappyD, { debugJoints: true });

      const c2 = createCanvas(320, 360);
      const ctx2 = c2.getContext('2d');
      rig.renderCanvas(ctx2, stateAngryX);

      const png1 = c1.toBuffer('image/png');
      const png2 = c2.toBuffer('image/png');
      assert.ok(png1.length > 2000);
      assert.equal(Buffer.compare(png1, png2) !== 0, true);
    }
  });
});
