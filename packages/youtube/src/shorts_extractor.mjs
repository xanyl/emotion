/**
 * @module @emotion/youtube/shorts_extractor
 * Produces a native 9:16 (1080x1920) Shorts highlight cut (`short-9x16.mp4`)
 * from `shortRange` or the hook + climax beats by rendering natively in 9:16
 * (never center-cropping 16:9) and slicing/re-mastering the matching audio and captions.
 */

import {spawn} from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, {stdio: ['ignore', 'pipe', 'pipe']});
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve({code, stderr});
      else reject(new Error(`ffmpeg exited ${code}:\n${stderr}`));
    });
  });
}

function formatSrtTime(sec) {
  const msTotal = Math.max(0, Math.round(sec * 1000));
  const hrs = Math.floor(msTotal / 3600000);
  const mins = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function captionsToSrt(cues = []) {
  return cues
    .map((c, idx) => `${idx + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text || ''}\n`)
    .join('\n');
}

function resolveSceneBounds(manifest, captions) {
  const scenes = Array.isArray(manifest?.scenes) ? manifest.scenes : [];
  const cues = Array.isArray(captions?.cues) ? captions.cues : [];
  const totalDur = Number(captions?.duration || manifest?.durationSeconds || 0);

  // Align scenes to measured TTS cue boundaries when captions are present (matching bin/emotion.mjs)
  let cueCursor = 0;
  const rawAligned = scenes.map((sc, idx) => {
    if (cues.length > 0) {
      const lineCount = Array.isArray(sc.lines) && sc.lines.length > 0 ? sc.lines.length : 1;
      const slice = cues.slice(cueCursor, cueCursor + lineCount);
      cueCursor += slice.length;
      const firstCue = slice[0] || cues[idx];
      const lastCue = slice[slice.length - 1] || firstCue;
      if (firstCue && lastCue) {
        return {
          scene: sc,
          index: idx,
          start: idx === 0 ? 0 : Number(firstCue.start ?? 0),
          cueEnd: Number(lastCue.end ?? firstCue.end ?? 3.5),
          hasMeasuredCue: true,
        };
      }
    }
    return {
      scene: sc,
      index: idx,
      start: typeof sc.start === 'number' ? sc.start : null,
      cueEnd: typeof sc.end === 'number' ? sc.end : null,
      hasMeasuredCue: false,
    };
  });

  let cursor = 0;
  return rawAligned.map((entry, idx) => {
    const sc = entry.scene;
    const start = entry.start !== null ? entry.start : cursor;
    const nextEntry = rawAligned[idx + 1];
    let end;
    if (entry.hasMeasuredCue) {
      if (idx === rawAligned.length - 1) {
        end = totalDur > entry.cueEnd ? totalDur : entry.cueEnd;
      } else if (nextEntry?.hasMeasuredCue && typeof nextEntry.start === 'number') {
        end = Math.max(entry.cueEnd, nextEntry.start);
      } else {
        end = entry.cueEnd;
      }
    } else if (typeof sc.end === 'number') {
      end = sc.end;
    } else if (typeof sc.duration === 'number') {
      end = start + sc.duration;
    } else {
      end = start + 3.5;
    }
    if (idx === rawAligned.length - 1 && totalDur > end) {
      end = totalDur;
    }
    const safeEnd = Math.max(start + 0.5, end);
    cursor = safeEnd;
    return {
      scene: sc,
      index: idx,
      origStart: start,
      origEnd: safeEnd,
      duration: safeEnd - start,
    };
  });
}

function snapEndToWholeCue(cues, windowStart, maxEnd) {
  if (!Array.isArray(cues) || cues.length === 0) return maxEnd;
  const overlapping = cues.filter((c) => Number(c.end ?? 0) > windowStart + 0.05 && Number(c.start ?? 0) < maxEnd - 0.05);
  if (overlapping.length === 0) return maxEnd;

  let lastWholeEnd = null;
  let nextCueStart = null;
  for (let i = 0; i < overlapping.length; i++) {
    const c = overlapping[i];
    const cEnd = Number(c.end ?? 0);
    if (cEnd <= maxEnd + 0.02) {
      lastWholeEnd = cEnd;
      const next = overlapping[i + 1];
      nextCueStart = next ? Number(next.start ?? maxEnd) : maxEnd;
    } else {
      break;
    }
  }
  if (lastWholeEnd === null) return null;
  const breathPad = nextCueStart !== null ? Math.min(0.08, Math.max(0, nextCueStart - lastWholeEnd)) : 0;
  return Math.min(maxEnd, lastWholeEnd + breathPad);
}

function scoreClimaxScene(entry, totalScenes) {
  const sc = entry.scene || {};
  let score = 0;
  if (sc.archetype === 'callout_stat' || sc.statValue) score += 5;
  if (sc.archetype === 'hook_kinetic') score += 4;
  if (sc.archetype === 'vs_split' || sc.archetype === 'data_chart') score += 3;
  if (sc.archetype === 'manim_math' || sc.archetype === 'motion_diagram') score += 2.5;
  if (['dramatic', 'surprised', 'excited', 'angry'].includes(String(sc.emotion || '').toLowerCase())) {
    score += 2;
  }
  if (entry.index === totalScenes - 1) score += 1.5;
  if (entry.index === 0) score -= 100; // hook is already first
  return score;
}

/**
 * Select hook + climax beats (or explicit shortRange) and map them onto a continuous [0..T] Short timeline.
 * @param {object} manifest
 * @param {object|null} captions
 * @param {number} [maxSeconds=58]
 */
export function selectShortBeats(manifest, captions = null, maxSeconds = 58) {
  const bounded = resolveSceneBounds(manifest, captions);
  if (bounded.length === 0) {
    const dur = Math.min(maxSeconds, Math.max(2, Number(captions?.duration || manifest?.durationSeconds || 5)));
    return {
      totalDuration: dur,
      segments: [
        {
          index: 0,
          origStart: 0,
          origEnd: dur,
          newStart: 0,
          newEnd: dur,
          duration: dur,
          scene: {
            id: 'short-main',
            title: manifest?.title || 'eMotion Short',
            text: manifest?.text || '',
            speaker: manifest?.speaker || 'nova',
            emotion: manifest?.emotion || 'excited',
            archetype: 'hook_kinetic',
            start: 0,
            end: dur,
            duration: dur,
          },
        },
      ],
    };
  }

  let picked = [];
  const cues = Array.isArray(captions?.cues) ? captions.cues : [];
  const sr = manifest?.shortRange;
  if (sr && Array.isArray(sr.sceneIds) && sr.sceneIds.length > 0) {
    const idSet = new Set(sr.sceneIds.map(String));
    picked = bounded.filter((b) => idSet.has(String(b.scene.id)));
  } else if (sr && typeof sr.start === 'number' && typeof sr.end === 'number' && sr.end > sr.start) {
    const rangeStart = Math.max(0, sr.start);
    const rawRangeEnd = Math.min(sr.end, rangeStart + maxSeconds);
    const snappedRangeEnd = snapEndToWholeCue(cues, rangeStart, rawRangeEnd);
    const rangeEnd = snappedRangeEnd !== null ? snappedRangeEnd : rawRangeEnd;
    const overlapping = bounded.filter((b) => b.origEnd > rangeStart + 0.05 && b.origStart < rangeEnd - 0.05);
    if (overlapping.length > 0) {
      picked = overlapping.map((b) => {
        const s = Math.max(rangeStart, b.origStart);
        const e = Math.min(rangeEnd, b.origEnd);
        return {...b, origStart: s, origEnd: e, duration: Math.max(0.5, e - s)};
      });
    }
  }

  if (picked.length === 0) {
    const hook = bounded[0];
    picked = [hook];
    if (bounded.length > 1) {
      let bestClimax = bounded[bounded.length - 1];
      let bestScore = -Infinity;
      for (let i = 1; i < bounded.length; i++) {
        const sc = scoreClimaxScene(bounded[i], bounded.length);
        if (sc > bestScore) {
          bestScore = sc;
          bestClimax = bounded[i];
        }
      }
      // If climax is scene index 2+, also include scene right before it if total fits <= maxSeconds cleanly
      picked.push(bestClimax);
    }
  }

  // Remap selected beats onto continuous Short timeline [0..totalDuration], capped at maxSeconds
  // and snapped cleanly to whole cue boundaries so no spoken sentence/word is cut mid-cue.
  const segments = [];
  let cursor = 0;
  for (const item of picked) {
    const remaining = maxSeconds - cursor;
    if (remaining < 0.8) break;
    const rawDur = Math.max(0.5, item.origEnd - item.origStart);
    let origEnd = item.origEnd;
    if (rawDur > remaining) {
      const snappedEnd = snapEndToWholeCue(cues, item.origStart, item.origStart + remaining);
      if (snappedEnd === null || snappedEnd <= item.origStart + 0.3) {
        if (segments.length > 0) break;
        origEnd = item.origStart + remaining;
      } else {
        origEnd = snappedEnd;
      }
    }
    const dur = Math.max(0.5, origEnd - item.origStart);
    const newStart = Number(cursor.toFixed(4));
    const newEnd = Number((cursor + dur).toFixed(4));
    segments.push({
      index: item.index,
      origStart: item.origStart,
      origEnd,
      newStart,
      newEnd,
      duration: Number(dur.toFixed(4)),
      scene: {
        ...item.scene,
        start: newStart,
        end: newEnd,
        duration: Number(dur.toFixed(4)),
      },
    });
    cursor = newEnd;
  }

  return {
    totalDuration: Number(cursor.toFixed(4)),
    segments,
  };
}

/**
 * Slice and rebase captions (including per-word timestamps) and visemes onto the Short timeline.
 */
export function sliceCaptionsAndVisemes({segments, captions, visemes, fps = 30}) {
  const origCues = Array.isArray(captions?.cues) ? captions.cues : [];
  const totalDuration = segments.reduce((acc, s) => Math.max(acc, s.newEnd), 0);

  const shortCues = [];
  for (const seg of segments) {
    for (const cue of origCues) {
      const cStart = Number(cue.start ?? 0);
      const cEnd = Number(cue.end ?? cStart + 1);
      if (cEnd <= seg.origStart + 0.02 || cStart >= seg.origEnd - 0.02) {
        continue;
      }
      const clampedStart = Math.max(seg.origStart, cStart);
      const clampedEnd = Math.min(seg.origEnd, cEnd);
      const offset = seg.newStart - seg.origStart;
      const newStart = Number((clampedStart + offset).toFixed(4));
      const newEnd = Number(Math.max(newStart + 0.05, clampedEnd + offset).toFixed(4));

      let rebasedWords;
      if (Array.isArray(cue.words) && cue.words.length > 0) {
        rebasedWords = [];
        let lastEnd = newStart;
        for (const w of cue.words) {
          const ws = Number(w.start ?? clampedStart);
          const we = Number(w.end ?? ws + 0.1);
          if (we <= clampedStart || ws >= clampedEnd) continue;
          const nws = Number(Math.max(lastEnd, Math.max(clampedStart, ws) + offset).toFixed(4));
          const nwe = Number(Math.max(nws + 0.02, Math.min(clampedEnd, we) + offset).toFixed(4));
          rebasedWords.push({
            word: w.word,
            start: nws,
            end: Math.min(newEnd, nwe),
          });
          lastEnd = Math.min(newEnd, nwe);
        }
      }

      shortCues.push({
        ...cue,
        start: newStart,
        end: newEnd,
        ...(rebasedWords && rebasedWords.length > 0 ? {words: rebasedWords} : {}),
      });
    }
  }

  const shortCaptions = {
    duration: Number(totalDuration.toFixed(4)),
    fps,
    cues: shortCues,
  };

  // Slice and rebase viseme frames
  const origFrames = Array.isArray(visemes)
    ? visemes
    : Array.isArray(visemes?.frames)
      ? visemes.frames
      : Array.isArray(visemes?.visemes)
        ? visemes.visemes
        : [];
  const origFps = Number((!Array.isArray(visemes) && visemes?.fps) || fps || 30);

  let shortVisemes = null;
  if (origFrames.length > 0) {
    const totalFrames = Math.max(1, Math.round(totalDuration * fps));
    const frames = [];
    for (let f = 0; f < totalFrames; f++) {
      const t = f / fps;
      const seg = segments.find((s) => t >= s.newStart && t <= s.newEnd) || segments[segments.length - 1];
      const origT = seg.origStart + Math.max(0, t - seg.newStart);
      const origIdx = Math.min(origFrames.length - 1, Math.max(0, Math.round(origT * origFps)));
      const src = origFrames[origIdx] || {viseme: 'X', mouthOpen: 0};
      frames.push({
        frame: f,
        time: Number(t.toFixed(4)),
        viseme: src.viseme || 'X',
        mouthOpen: typeof src.mouthOpen === 'number' ? src.mouthOpen : 0,
      });
    }
    shortVisemes = {
      fps,
      duration: Number(totalDuration.toFixed(4)),
      frames,
    };
  }

  return {
    captions: shortCaptions,
    visemes: shortVisemes,
    srt: captionsToSrt(shortCues),
  };
}

function probeAudioDuration(audioPath) {
  return new Promise((resolve) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      path.resolve(audioPath),
    ], {stdio: ['ignore', 'pipe', 'pipe']});
    let out = '';
    proc.stdout.on('data', (d) => {
      out += d.toString();
    });
    proc.on('error', () => resolve(null));
    proc.on('close', (code) => {
      if (code !== 0) return resolve(null);
      const val = Number.parseFloat(out.trim());
      resolve(Number.isFinite(val) && val > 0 ? val : null);
    });
  });
}

/**
 * Slice matching audio segments from source WAV and re-master to -16 LUFS / -1.5 dBTP.
 */
export async function sliceAndMasterAudio({audioPath, segments, outWav, sampleRate = 44100}) {
  if (!audioPath || !fs.existsSync(audioPath)) {
    throw new Error(`Source audio not found for Short slicing: ${audioPath}`);
  }
  await fsp.mkdir(path.dirname(outWav), {recursive: true});

  const audioDur = await probeAudioDuration(audioPath);
  const totalTargetDur = segments.reduce((acc, s) => Math.max(acc, s.newEnd), 0);

  const validSegments = segments
    .map((seg) => {
      if (!audioDur) return seg;
      const start = Math.min(Math.max(0, seg.origStart), Math.max(0, audioDur - 0.1));
      const end = Math.min(audioDur, Math.max(start + 0.08, seg.origEnd));
      return {...seg, origStart: start, origEnd: end};
    })
    .filter((seg) => seg.origEnd > seg.origStart + 0.04);

  if (validSegments.length === 0) {
    await runFfmpeg([
      '-y',
      '-f',
      'lavfi',
      '-i',
      `anullsrc=r=${sampleRate}:cl=mono`,
      '-t',
      Math.max(0.5, totalTargetDur).toFixed(4),
      '-c:a',
      'pcm_s16le',
      path.resolve(outWav),
    ]);
    return outWav;
  }

  const filters = [];
  const concatInputs = [];
  validSegments.forEach((seg, idx) => {
    const dur = Math.max(0.08, seg.origEnd - seg.origStart);
    const fadeOutSt = Math.max(0, dur - 0.05).toFixed(3);
    filters.push(
      `[0:a]atrim=start=${seg.origStart.toFixed(4)}:end=${seg.origEnd.toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.03,afade=t=out:st=${fadeOutSt}:d=0.05[a${idx}]`,
    );
    concatInputs.push(`[a${idx}]`);
  });

  const padArg = totalTargetDur > 0 ? `,apad=whole_dur=${totalTargetDur.toFixed(4)}` : '';
  if (validSegments.length > 1) {
    filters.push(`${concatInputs.join('')}concat=n=${validSegments.length}:v=0:a=1[aconcat]`);
    filters.push(`[aconcat]loudnorm=I=-16:TP=-1.5:LRA=11${padArg}[aout]`);
  } else {
    filters.push(`[a0]loudnorm=I=-16:TP=-1.5:LRA=11${padArg}[aout]`);
  }

  await runFfmpeg([
    '-y',
    '-i',
    path.resolve(audioPath),
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[aout]',
    '-ar',
    String(sampleRate),
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    path.resolve(outWav),
  ]);

  return outWav;
}

/**
 * Extract and natively render a 9:16 (1080x1920) YouTube Short (`short-9x16.mp4`).
 * NEVER center-crops 16:9! Renders directly with `ratio: '9:16'`.
 *
 * @param {object} options
 */
export async function extractShort(options = {}) {
  const manifest = options.manifest || {};
  const captions = options.captions || null;
  const visemes = options.visemes || null;
  const fps = Number(options.fps || manifest.fps || 30);
  const maxSeconds = Number(options.maxSeconds || 58);
  const engine = String(options.engine || manifest.engine || 'remotion');
  const outPath = path.resolve(String(options.out || options.outPath || 'short-9x16.mp4'));
  await fsp.mkdir(path.dirname(outPath), {recursive: true});

  const {totalDuration, segments} = selectShortBeats(manifest, captions, maxSeconds);
  const {
    captions: shortCaptions,
    visemes: shortVisemes,
    srt: shortSrtText,
  } = sliceCaptionsAndVisemes({segments, captions, visemes, fps});

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'emotion-short-'));
  try {
    const shortSrtPath = path.join(tmpDir, 'short-captions.srt');
    await fsp.writeFile(shortSrtPath, shortSrtText || '', 'utf8');

    let shortAudioPath = '';
    if (options.audio && fs.existsSync(options.audio)) {
      shortAudioPath = path.join(tmpDir, 'short-mix.wav');
      await sliceAndMasterAudio({
        audioPath: options.audio,
        segments,
        outWav: shortAudioPath,
      });
    }

    const shortManifest = {
      ...manifest,
      ratio: '9:16',
      fps,
      engine,
      durationSeconds: totalDuration,
      scenes: segments.map((s) => s.scene),
    };

    let renderResult;
    if (typeof options.renderFn === 'function') {
      renderResult = await options.renderFn({
        engine,
        out: outPath,
        ratio: '9:16',
        fps,
        durationSeconds: totalDuration,
        quality: options.quality || manifest.quality || 'h',
        audio: shortAudioPath,
        srt: shortSrtText ? shortSrtPath : '',
        speaker: manifest.speaker,
        emotion: segments[0]?.scene?.emotion || manifest.emotion,
        character: manifest.character || 'nova',
        visemes: shortVisemes,
        captions: shortCaptions,
        concurrency: options.concurrency,
        encoder: options.encoder,
        props: {
          ...shortManifest,
          visemes: shortVisemes,
          captions: shortCaptions,
          durationSeconds: totalDuration,
        },
      });
    } else {
      const {renderDrawnVideo} = await import('../../../bin/drawn_render.mjs');
      renderResult = await renderDrawnVideo({
        engine: engine === 'rive' ? 'rive' : 'drawn',
        out: outPath,
        ratio: '9:16',
        fps,
        durationSeconds: totalDuration,
        audio: shortAudioPath,
        srt: shortSrtText ? shortSrtPath : '',
        speaker: manifest.speaker,
        emotion: segments[0]?.scene?.emotion || manifest.emotion,
        character: manifest.character || 'nova',
        visemes: shortVisemes,
        captions: shortCaptions,
        encoder: options.encoder,
        props: {
          ...shortManifest,
          visemes: shortVisemes,
          captions: shortCaptions,
          durationSeconds: totalDuration,
        },
      });
    }

    return {
      ok: true,
      output: outPath,
      ratio: '9:16',
      width: 1080,
      height: 1920,
      fps,
      durationSeconds: totalDuration,
      segments: segments.map((s) => ({
        id: s.scene?.id,
        origStart: s.origStart,
        origEnd: s.origEnd,
        newStart: s.newStart,
        newEnd: s.newEnd,
      })),
      render: renderResult,
    };
  } finally {
    await fsp.rm(tmpDir, {recursive: true, force: true}).catch(() => {});
  }
}
