import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/index.mjs';

describe('core index exports', () => {
  it('re-exports all animation core modules and canvas helpers', () => {
    const required = [
      'cubicBezier',
      'easeInOutCubic',
      'easeOutBack',
      'easeOutElastic',
      'easeOutBounce',
      'spring',
      'squashAndStretch',
      'stagger',
      'Camera2D',
      'getSafeAreas',
      'CharacterRig2D',
      'solveTwoBoneIK',
      'EMOTIONS',
      'VISEMES',
      'CHARACTER_PRESETS',
      'getBoilStep',
      'wobbleLine',
      'sketchPoly',
      'sketchEllipse',
      'createPaperGrain',
      'celShade',
      'drawProgressPath',
      'onionSkinOverlay',
      'createLottie',
      'addShapeLayer',
      'addPulseRing',
      'addWaveformBars',
      'exportLottieJson',
      'OpenStateMachine',
      'RiveBridge',
      'createRiveBridge',
      'createCanvas',
    ];
    for (const key of required) {
      assert.ok(key in core, `Missing export ${key} from index.mjs`);
    }
  });
});
