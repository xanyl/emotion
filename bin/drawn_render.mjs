#!/usr/bin/env node
/**
 * Procedural Hand-Drawn & Rive Canvas2D Video Renderer
 * Uses @napi-rs/canvas + packages/core primitives (CharacterRig2D, Camera2D,
 * drawn line-boil & paper grain, spring physics, and RiveBridge fallback).
 */

import {spawn} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  Camera2D,
  CharacterRig2D,
  createCanvas,
  createPaperGrain,
  createRiveBridge,
  getBoilStep,
  getSafeAreas,
  spring,
  wobbleLine,
} from '../packages/core/src/index.mjs';

const EMOTION_ACCENTS = {
  neutral: '#38BDF8',
  happy: '#22C55E',
  excited: '#38BDF8',
  sad: '#60A5FA',
  angry: '#F43F5E',
  surprised: '#FACC15',
  thinking: '#A855F7',
  skeptical: '#FB923C',
  worried: '#F59E0B',
};

const DEMO_VISEMES = ['X', 'A', 'D', 'B', 'C', 'F', 'E', 'H', 'D', 'G', 'B', 'X'];

function resolveViseme(visemesInput, frame, fps) {
  const list = Array.isArray(visemesInput)
    ? visemesInput
    : visemesInput?.frames || visemesInput?.visemes || [];
  if (list.length === 0) {
    const step = Math.floor(frame / Math.max(2, Math.round(fps / 9)));
    const viseme = DEMO_VISEMES[step % DEMO_VISEMES.length];
    return {viseme, mouthOpen: viseme === 'X' || viseme === 'A' ? 0.12 : 0.72};
  }
  const trackFps = (!Array.isArray(visemesInput) && visemesInput?.fps) || fps;
  const targetTime = frame / Math.max(1, fps);
  const idx = Math.min(list.length - 1, Math.max(0, Math.round(targetTime * trackFps)));
  const item = list[idx] || list[0];
  return {
    viseme: String(item.viseme || 'X').toUpperCase(),
    mouthOpen: typeof item.mouthOpen === 'number' ? item.mouthOpen : 0.55,
  };
}

function normalizeCaptions(captionsInput) {
  if (!captionsInput) return [];
  if (Array.isArray(captionsInput)) return captionsInput;
  return Array.isArray(captionsInput.cues) ? captionsInput.cues : [];
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export async function renderDrawnVideo(options = {}) {
  const mode = options.engine === 'rive' ? 'rive' : 'drawn';
  const ratio = options.ratio === '9:16' ? '9:16' : '16:9';
  const isPortrait = ratio === '9:16';
  const width = isPortrait ? 1080 : 1920;
  const height = isPortrait ? 1920 : 1080;
  const fps = Math.max(1, Number(options.fps || 30));
  const durationSeconds = Math.max(0.5, Number(options.durationSeconds || 3));
  const totalFrames = Math.max(1, Math.round(durationSeconds * fps));

  const outPath = path.resolve(options.out);
  await fsp.mkdir(path.dirname(outPath), {recursive: true});

  const characterPreset = ['nova', 'chalk', 'bit'].includes(String(options.character).toLowerCase())
    ? String(options.character).toLowerCase()
    : 'nova';

  const rigs = {
    nova: new CharacterRig2D('nova'),
    chalk: new CharacterRig2D('chalk'),
    bit: new CharacterRig2D('bit'),
  };
  const speakerToCharacter = (sp) => {
    const s = String(sp || '').toLowerCase();
    if (s === 'atlas' || s === 'sage' || s === 'chalk') return 'chalk';
    if (s === 'spark' || s === 'bit') return 'bit';
    if (s === 'nova' || s === 'narrator') return 'nova';
    return characterPreset;
  };
  const paper = createPaperGrain(width, height, {
    seed: 2026,
    intensity: 0.08,
    baseColor: mode === 'drawn' ? '#FAF5EB' : '#090E1A',
  });
  const safeAreas = getSafeAreas({width, height, aspect: ratio});

  const camera = new Camera2D({
    width,
    height,
    aspect: ratio,
    keyframes: [
      {t: 0, x: width * 0.5 - 16, y: height * 0.5 + 8, zoom: 0.98},
      {t: durationSeconds * 0.5, x: width * 0.5, y: height * 0.5, zoom: 1.02},
      {t: durationSeconds, x: width * 0.5 + 12, y: height * 0.5 - 6, zoom: 1.0},
    ],
  });

  let riveBridge = null;
  if (mode === 'rive') {
    riveBridge = await createRiveBridge({
      rivPath: options.rivPath || null,
      fallbackOnError: true,
    });
  }

  const cues = normalizeCaptions(options.captions || options.props?.captions);
  const scenes = Array.isArray(options.scenes)
    ? options.scenes
    : Array.isArray(options.props?.scenes)
      ? options.props.scenes
      : [];
  const defaultTitle =
    options.title || options.props?.title || (mode === 'rive' ? 'Rive State Studio' : 'Hand-Drawn Cel Studio');
  const defaultSubtitle =
    options.subtitle ||
    options.props?.subtitle ||
    (mode === 'rive'
      ? 'OpenStateMachine + Preston Blair Lip-Sync'
      : 'Line Boil on Twos + 2-Bone IK Character Rig');

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  const audioPath = options.audio ? path.resolve(options.audio) : '';
  const srtPath = options.srt ? path.resolve(options.srt) : '';
  const hasAudio = Boolean(audioPath && fs.existsSync(audioPath));
  const hasSrt = Boolean(srtPath && fs.existsSync(srtPath));

  const runPipeAttempt = async (useHardwareEncoder) => {
    const encoder = options.encoder;
    const hwPre = useHardwareEncoder && Array.isArray(encoder?.preInputArgs) ? encoder.preInputArgs : [];
    const hwVideoArgs =
      useHardwareEncoder && encoder?.hardwareAccelerated && Array.isArray(encoder?.ffmpegArgs)
        ? encoder.ffmpegArgs
        : ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p'];

    const ffmpegArgs = [
      '-y',
      ...hwPre,
      '-f',
      'image2pipe',
      '-vcodec',
      'png',
      '-framerate',
      String(fps),
      '-i',
      '-',
    ];
    if (hasAudio) ffmpegArgs.push('-i', audioPath);
    if (hasSrt) ffmpegArgs.push('-i', srtPath);

    ffmpegArgs.push('-map', '0:v:0');
    if (hasAudio) ffmpegArgs.push('-map', '1:a:0');
    if (hasSrt) ffmpegArgs.push('-map', `${hasAudio ? 2 : 1}:0`, '-c:s', 'mov_text');

    if (useHardwareEncoder && encoder?.vfPrefix) {
      ffmpegArgs.push('-vf', encoder.vfPrefix);
    }
    ffmpegArgs.push(...hwVideoArgs);

    if (hasAudio) {
      ffmpegArgs.push('-af', 'apad', '-c:a', 'aac', '-b:a', '192k', '-t', durationSeconds.toFixed(4));
    }
    ffmpegArgs.push(outPath);

    const ffmpeg = spawn('ffmpeg', ffmpegArgs, {stdio: ['pipe', 'pipe', 'pipe']});
    let ffmpegStderr = '';
    let pipeClosed = false;
    ffmpeg.stderr.on('data', (d) => {
      ffmpegStderr += d.toString();
    });
    ffmpeg.stdin.on('error', () => {
      pipeClosed = true;
    });
    ffmpeg.stdin.on('close', () => {
      pipeClosed = true;
    });

    const ffmpegDone = new Promise((resolve, reject) => {
      ffmpeg.on('error', (err) => {
        pipeClosed = true;
        reject(err);
      });
      ffmpeg.on('close', (code) => {
        pipeClosed = true;
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited ${code}:\n${ffmpegStderr}`));
      });
    });
    // Attach an immediate no-op catch so early exit (e.g. broken hw encoder) never triggers unhandledRejection
    // before the frame loop reaches `await targetDone`.
    ffmpegDone.catch(() => {});

    return {ffmpeg, ffmpegDone, isPipeClosed: () => pipeClosed};
  };

  const waitForDrainOrClose = (proc, isClosed) => {
    if (isClosed() || proc.stdin.destroyed) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        proc.stdin.off('drain', done);
        proc.stdin.off('close', done);
        proc.stdin.off('error', done);
        proc.off('close', done);
        proc.off('error', done);
        resolve();
      };
      proc.stdin.once('drain', done);
      proc.stdin.once('close', done);
      proc.stdin.once('error', done);
      proc.once('close', done);
      proc.once('error', done);
    });
  };

  let pipeState = await runPipeAttempt(Boolean(options.encoder?.hardwareAccelerated));
  let ffmpeg = pipeState.ffmpeg;
  let ffmpegDone = pipeState.ffmpegDone;

  const rigCenterX = isPortrait ? width * 0.5 : width * 0.28;
  const rigGroundY = isPortrait ? height * 0.67 : height * 0.78;
  const rigScale = isPortrait ? 1.55 : 1.48;

  const renderFramesToFfmpeg = async (targetFfmpeg, targetDone, isClosed) => {
    try {
      for (let frame = 0; frame < totalFrames; frame++) {
        if (isClosed()) break;
        const t = frame / fps;
      const activeCue = cues.find((c) => t >= c.start && t <= c.end);
      const activeScene =
        scenes.find((s) => typeof s.start === 'number' && typeof s.end === 'number' && t >= s.start && t <= s.end) ||
        scenes[Math.min(scenes.length - 1, Math.floor((frame / totalFrames) * Math.max(1, scenes.length)))];

      const emotion = String(activeCue?.emotion || activeScene?.emotion || options.emotion || 'excited').toLowerCase();
      const speaker = activeCue?.speaker || activeScene?.speaker || options.speaker;
      const accent = options.accentColor || EMOTION_ACCENTS[emotion] || '#38BDF8';
      const {viseme, mouthOpen} = resolveViseme(options.visemes, frame, fps);
      const boil = getBoilStep({frame, fps, boilFps: 12});

      // Clear canvas with paper or slate studio backdrop
      ctx.save();
      if (mode === 'drawn') {
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, '#FFFDF7');
        grad.addColorStop(1, '#EEF2FF');
        ctx.fillStyle = grad;
      } else {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, '#090E1A');
        grad.addColorStop(1, '#131C31');
        ctx.fillStyle = grad;
      }
      ctx.fillRect(0, 0, width, height);
      ctx.restore();

      // Parallax Layer 1: Background hand-drawn horizon & studio cards
      ctx.save();
      camera.applyLayerTransform(ctx, {depth: 0.4}, t);
      const horizonY = isPortrait ? height * 0.65 : height * 0.76;
      wobbleLine(ctx, -100, horizonY, width + 100, horizonY, {
        seed: boil.seed + 11,
        amplitude: mode === 'drawn' ? 3.5 : 1.2,
        strokeStyle: mode === 'drawn' ? '#334155' : `${accent}88`,
        lineWidth: 3,
      });
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 340 + frame * 1.8) % (width + 300)) - 150;
        const cy = isPortrait ? 220 + (i % 3) * 160 : 150 + (i % 3) * 180;
        ctx.fillStyle = mode === 'drawn' ? `${accent}18` : `${accent}14`;
        ctx.beginPath();
        ctx.arc(cx, cy, 42 + (i % 3) * 18, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Parallax Layer 2: Character Rig with Preston Blair Lip-Sync
      ctx.save();
      camera.applyLayerTransform(ctx, {depth: 1.0}, t);
      const gesture =
        emotion === 'excited' || emotion === 'happy'
          ? 'celebrate'
          : emotion === 'thinking'
            ? 'explain'
            : 'wave';

      const activeRigKey = ['nova', 'chalk', 'bit'].includes(
        String(activeScene?.character || activeCue?.character || '').toLowerCase(),
      )
        ? String(activeScene?.character || activeCue?.character).toLowerCase()
        : speakerToCharacter(speaker);
      const activeRig = rigs[activeRigKey] || rigs[characterPreset];
      const state = activeRig.evaluate({
        frame,
        fps,
        emotion,
        viseme,
        mouthOpen,
        x: rigCenterX,
        y: rigGroundY,
        scale: rigScale,
        gesture,
      });
      activeRig.renderCanvas(ctx, state, {showShadow: true});

      // Kinetic Title & Subtitle Panel
      const enter = spring({frame, fps, stiffness: 140, damping: 14});
      const titleX = isPortrait ? safeAreas.actionSafe.x + 20 : width * 0.46;
      const titleY = isPortrait ? safeAreas.titleSafe.y + 70 : height * 0.28;
      const titleMaxW = isPortrait ? safeAreas.titleSafe.width - 40 : width * 0.46;

      ctx.save();
      ctx.globalAlpha = Math.min(1, enter * 1.1);
      ctx.translate(0, (1 - enter) * 28);

      // Emotion state badge
      ctx.fillStyle = mode === 'drawn' ? '#0F172A' : '#1E293B';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      const pillLabel = `${mode.toUpperCase()} · ${emotion.toUpperCase()}${speaker ? ` · ${String(speaker).toUpperCase()}` : ''}`;
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      const pillW = Math.min(titleMaxW, ctx.measureText(pillLabel).width + 44);
      const pillX = isPortrait ? (width - pillW) / 2 : titleX;
      ctx.beginPath();
      ctx.roundRect(pillX, titleY - 56, pillW, 42, 21);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillLabel, pillX + pillW / 2, titleY - 35);

      // Title lines
      ctx.textAlign = isPortrait ? 'center' : 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${isPortrait ? 58 : 66}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = mode === 'drawn' ? '#0F172A' : '#F8FAFC';
      const titleText = activeScene?.title || defaultTitle;
      const titleLines = wrapLines(ctx, titleText, titleMaxW);
      titleLines.forEach((line, idx) => {
        const lx = isPortrait ? width / 2 : titleX;
        ctx.fillText(line, lx, titleY + 6 + idx * 72);
      });

      // Subtitle
      const subY = titleY + 18 + titleLines.length * 72;
      ctx.font = `500 ${isPortrait ? 28 : 26}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = mode === 'drawn' ? '#334155' : '#CBD5E1';
      const subLines = wrapLines(ctx, activeScene?.subtitle || defaultSubtitle, titleMaxW);
      subLines.forEach((line, idx) => {
        const lx = isPortrait ? width / 2 : titleX;
        ctx.fillText(line, lx, subY + idx * 36);
      });
      ctx.restore();

      // Rive state machine widget overlay when in rive mode
      if (riveBridge) {
        riveBridge.setInput('emotion', emotion);
        riveBridge.setInput('speaking', viseme !== 'X');
        riveBridge.setInput('energy', emotion === 'excited' ? 0.9 : mouthOpen);
        riveBridge.advance(1 / fps);
        const boxSize = isPortrait ? 190 : 210;
        const boxX = isPortrait ? width - boxSize - 56 : width - boxSize - 76;
        const boxY = isPortrait ? height * 0.42 : height * 0.56;
        ctx.save();
        ctx.translate(boxX, boxY);
        riveBridge.render(ctx, {width: boxSize, height: boxSize, clear: false});
        ctx.restore();
      }
      ctx.restore();

      // Subtle paper grain in drawn mode
      if (mode === 'drawn') {
        paper.applyTo(ctx, 0.22, 'multiply');
      }

      // Safe-area semantic caption bar
      const captionText = activeCue?.text || activeScene?.text || '';
      if (captionText) {
        ctx.save();
        ctx.font = `700 ${isPortrait ? 30 : 28}px system-ui, -apple-system, sans-serif`;
        const capMaxW = isPortrait ? width - 140 : width - 320;
        const capLines = wrapLines(ctx, captionText, capMaxW);
        const lineH = 38;
        const boxH = Math.max(64, capLines.length * lineH + 28);
        const boxW = Math.min(
          capMaxW + 64,
          Math.max(...capLines.map((l) => ctx.measureText(l).width), 240) + 64,
        );
        const boxX = (width - boxW) / 2;
        const boxY = isPortrait ? height - boxH - 135 : height - boxH - 54;

        ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 20);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        capLines.forEach((line, idx) => {
          ctx.fillText(line, width / 2, boxY + 28 + idx * lineH);
        });
        ctx.restore();
      }

      // Progress indicator bar
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect(0, height - 8, width, 8);
      ctx.fillStyle = accent;
      ctx.fillRect(0, height - 8, width * ((frame + 1) / totalFrames), 8);

        const pngBuf = canvas.toBuffer('image/png');
        if (!targetFfmpeg.stdin.destroyed && !isClosed()) {
          if (!targetFfmpeg.stdin.write(pngBuf)) {
            await waitForDrainOrClose(targetFfmpeg, isClosed);
          }
        }
      }

      if (!targetFfmpeg.stdin.destroyed) {
        targetFfmpeg.stdin.end();
      }
      await targetDone;
    } catch (err) {
      targetFfmpeg.kill('SIGTERM');
      throw err;
    } finally {
      if (!targetFfmpeg.stdin.destroyed) {
        targetFfmpeg.stdin.destroy();
      }
    }
  };

  try {
    try {
      await renderFramesToFfmpeg(ffmpeg, ffmpegDone, pipeState.isPipeClosed);
    } catch (hwErr) {
      if (options.encoder?.hardwareAccelerated) {
        console.error(`[drawn_render] Hardware encoder failed (${hwErr.message.split('\n')[0]}), falling back to libx264...`);
        pipeState = await runPipeAttempt(false);
        ffmpeg = pipeState.ffmpeg;
        ffmpegDone = pipeState.ffmpegDone;
        await renderFramesToFfmpeg(ffmpeg, ffmpegDone, pipeState.isPipeClosed);
      } else {
        throw hwErr;
      }
    }
  } finally {
    riveBridge?.dispose?.();
  }

  return {
    ok: true,
    engine: mode,
    ratio,
    width,
    height,
    fps,
    frames: totalFrames,
    durationSeconds,
    output: outPath,
  };
}
