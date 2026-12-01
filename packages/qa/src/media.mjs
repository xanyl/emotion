import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/**
 * Execute an external CLI binary (ffmpeg/ffprobe) with large output buffer.
 * @param {string} bin
 * @param {string[]} args
 * @returns {Promise<{stdout: string, stderr: string}>}
 */
export async function execCommand(bin, args) {
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8',
    });
    return { stdout: stdout ?? '', stderr: stderr ?? '' };
  } catch (error) {
    const detail = error?.stderr || error?.message || String(error);
    throw new Error(`${bin} failed (${args.join(' ')}): ${detail}`);
  }
}

/**
 * Parse a rational FPS string (e.g. "30000/1001" or "30/1") to a number.
 * @param {string|undefined|null} rateStr
 * @returns {number|null}
 */
export function parseFps(rateStr) {
  if (!rateStr || typeof rateStr !== 'string') return null;
  const parts = rateStr.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      return num / den;
    }
    return null;
  }
  const single = Number(rateStr);
  return Number.isFinite(single) && single > 0 ? single : null;
}

/**
 * Compute readable aspect ratio label from width and height.
 * @param {number} width
 * @param {number} height
 * @returns {string}
 */
export function formatAspectRatio(width, height) {
  if (!width || !height) return 'unknown';
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(width, height);
  const rw = width / d;
  const rh = height / d;
  if (rw <= 32 && rh <= 32) return `${rw}:${rh}`;
  const ratio = width / height;
  if (Math.abs(ratio - 16 / 9) < 0.02) return '16:9';
  if (Math.abs(ratio - 9 / 16) < 0.02) return '9:16';
  if (Math.abs(ratio - 1) < 0.02) return '1:1';
  if (Math.abs(ratio - 4 / 3) < 0.02) return '4:3';
  return `${ratio.toFixed(2)}:1`;
}

/**
 * Probe video & audio streams and container metadata with ffprobe.
 * @param {string} videoPath
 * @returns {Promise<{
 *   formatName: string,
 *   duration: number,
 *   sizeBytes: number,
 *   bitrate: number|null,
 *   video: {
 *     present: boolean,
 *     codec: string|null,
 *     width: number,
 *     height: number,
 *     aspectRatio: string,
 *     fps: number|null,
 *     frameCount: number|null,
 *     frameCountSource: 'header'|'counted'|'estimated'|'none',
 *     pixFmt: string|null,
 *     duration: number|null
 *   },
 *   audio: {
 *     present: boolean,
 *     codec: string|null,
 *     sampleRate: number|null,
 *     channels: number|null,
 *     channelLayout: string|null,
 *     duration: number|null,
 *     bitrate: number|null
 *   }
 * }>}
 */
export async function probeMedia(videoPath) {
  const absPath = path.resolve(videoPath);
  const stat = await fs.stat(absPath);

  const { stdout } = await execCommand('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    absPath,
  ]);

  const parsed = JSON.parse(stdout);
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const format = parsed.format || {};

  const vStream = streams.find((s) => s.codec_type === 'video') || null;
  const aStream = streams.find((s) => s.codec_type === 'audio') || null;

  const formatDuration = Number.isFinite(Number(format.duration)) ? Number(format.duration) : 0;
  const videoDuration = vStream && Number.isFinite(Number(vStream.duration))
    ? Number(vStream.duration)
    : formatDuration || null;
  const audioDuration = aStream && Number.isFinite(Number(aStream.duration))
    ? Number(aStream.duration)
    : (aStream ? formatDuration || null : null);

  const width = vStream ? Number(vStream.width || 0) : 0;
  const height = vStream ? Number(vStream.height || 0) : 0;
  const fps = vStream ? (parseFps(vStream.avg_frame_rate) ?? parseFps(vStream.r_frame_rate)) : null;

  let frameCount = null;
  let frameCountSource = 'none';
  if (vStream) {
    const headerCount = Number(vStream.nb_frames);
    if (Number.isFinite(headerCount) && headerCount > 0) {
      frameCount = headerCount;
      frameCountSource = 'header';
    } else {
      try {
        const counted = await execCommand('ffprobe', [
          '-v', 'error',
          '-select_streams', 'v:0',
          '-count_packets',
          '-show_entries', 'stream=nb_read_packets',
          '-of', 'default=noprint_wrappers=1:nokey=1',
          absPath,
        ]);
        const packetCount = Number(counted.stdout.trim());
        if (Number.isFinite(packetCount) && packetCount > 0) {
          frameCount = packetCount;
          frameCountSource = 'counted';
        }
      } catch {
        // Fallback to duration * fps estimation below
      }
      if (frameCount === null && fps && videoDuration) {
        frameCount = Math.round(fps * videoDuration);
        frameCountSource = 'estimated';
      }
    }
  }

  return {
    formatName: String(format.format_name || 'unknown'),
    duration: formatDuration || videoDuration || 0,
    sizeBytes: Number(format.size || stat.size || 0),
    bitrate: Number.isFinite(Number(format.bit_rate)) ? Number(format.bit_rate) : null,
    video: {
      present: Boolean(vStream),
      codec: vStream?.codec_name ?? null,
      width,
      height,
      aspectRatio: formatAspectRatio(width, height),
      fps: fps !== null ? Number(fps.toFixed(4)) : null,
      frameCount,
      frameCountSource,
      pixFmt: vStream?.pix_fmt ?? null,
      duration: videoDuration,
    },
    audio: {
      present: Boolean(aStream),
      codec: aStream?.codec_name ?? null,
      sampleRate: aStream && Number.isFinite(Number(aStream.sample_rate)) ? Number(aStream.sample_rate) : null,
      channels: aStream && Number.isFinite(Number(aStream.channels)) ? Number(aStream.channels) : null,
      channelLayout: aStream?.channel_layout ?? null,
      duration: audioDuration,
      bitrate: aStream && Number.isFinite(Number(aStream.bit_rate)) ? Number(aStream.bit_rate) : null,
    },
  };
}

/**
 * Parse FFmpeg ebur128 Summary block from stderr.
 * @param {string} stderr
 * @returns {{integratedLufs: number|null, truePeakDbfs: number|null, loudnessRangeLu: number|null}}
 */
export function parseEbur128Summary(stderr) {
  const summaryIdx = stderr.lastIndexOf('Summary:');
  const section = summaryIdx >= 0 ? stderr.slice(summaryIdx) : stderr;

  const integratedMatch = section.match(/Integrated loudness:\s*[\r\n]+\s*I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
  const lraMatch = section.match(/Loudness range:\s*[\r\n]+\s*LRA:\s*(-?\d+(?:\.\d+)?)\s*LU/i);
  const peakMatch = section.match(/True peak:\s*[\r\n]+\s*Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/i);

  return {
    integratedLufs: integratedMatch ? Number(integratedMatch[1]) : null,
    loudnessRangeLu: lraMatch ? Number(lraMatch[1]) : null,
    truePeakDbfs: peakMatch ? Number(peakMatch[1]) : null,
  };
}

/**
 * Run FFmpeg ebur128 loudness and true-peak measurement on a media file.
 * @param {string} videoPath
 * @returns {Promise<{hasAudio: boolean, integratedLufs: number|null, truePeakDbfs: number|null, loudnessRangeLu: number|null}>}
 */
export async function measureLoudness(videoPath) {
  const absPath = path.resolve(videoPath);
  const { stderr } = await execCommand('ffmpeg', [
    '-hide_banner',
    '-nostats',
    '-i', absPath,
    '-vn',
    '-af', 'ebur128=peak=true',
    '-f', 'null',
    '-',
  ]);
  const parsed = parseEbur128Summary(stderr);
  return {
    hasAudio: parsed.integratedLufs !== null,
    ...parsed,
  };
}

/**
 * Sample evenly spaced PNG frames from a video via ffmpeg and return exact timestamps.
 * Ensures coverage up to near the end of the clip for accurate static-stretch detection.
 * @param {string} videoPath
 * @param {number} duration
 * @param {number} videoFps
 * @param {string} framesDir
 * @param {{sampleIntervalSec?: number, maxSampleFrames?: number}} [options]
 * @returns {Promise<{sampleIntervalSec: number, frames: Array<{index: number, timestamp: number, path: string}>}>}
 */
export async function extractSampledFrames(videoPath, duration, videoFps, framesDir, options = {}) {
  const absPath = path.resolve(videoPath);
  await fs.mkdir(framesDir, { recursive: true });

  const maxFrames = options.maxSampleFrames ?? 180;
  let intervalSec = options.sampleIntervalSec ?? (duration < 1.5 ? Math.max(0.15, duration / 6) : 0.5);
  if (duration / intervalSec > maxFrames) {
    intervalSec = duration / maxFrames;
  }

  const sampleFps = 1 / Math.max(0.05, intervalSec);
  const pattern = path.join(framesDir, 'frame-%04d.png');

  const { stderr } = await execCommand('ffmpeg', [
    '-hide_banner',
    '-y',
    '-i', absPath,
    '-vf', `fps=${sampleFps.toFixed(6)},showinfo`,
    '-fps_mode', 'vfr',
    pattern,
  ]);

  const timestamps = [];
  for (const line of stderr.split('\n')) {
    if (!line.includes('pts_time:')) continue;
    const match = line.match(/pts_time:\s*(-?\d+(?:\.\d+)?)/);
    if (match) {
      timestamps.push(Number(match[1]));
    }
  }

  const files = (await fs.readdir(framesDir))
    .filter((f) => /^frame-\d+\.png$/.test(f))
    .sort();

  const frames = files.map((file, idx) => ({
    index: idx,
    timestamp: timestamps[idx] ?? Number((idx * intervalSec).toFixed(4)),
    path: path.join(framesDir, file),
  }));

  // Capture a near-end frame if the periodic grid stopped well before the clip ends.
  const lastTs = frames.length > 0 ? frames[frames.length - 1].timestamp : 0;
  const tailTarget = Math.max(0, duration - Math.max(0.04, 1 / Math.max(1, videoFps || 30)));
  if (frames.length > 0 && duration > 0.5 && tailTarget - lastTs > 0.12) {
    const tailPath = path.join(framesDir, 'frame-tail.png');
    try {
      await execCommand('ffmpeg', [
        '-hide_banner',
        '-loglevel', 'error',
        '-y',
        '-i', absPath,
        '-ss', tailTarget.toFixed(4),
        '-frames:v', '1',
        tailPath,
      ]);
      await fs.access(tailPath);
      frames.push({
        index: frames.length,
        timestamp: Number(tailTarget.toFixed(4)),
        path: tailPath,
      });
    } catch {
      // Optional tail frame if seeking near EOF yields no packet
    }
  }

  return {
    sampleIntervalSec: Number(intervalSec.toFixed(4)),
    frames,
  };
}
