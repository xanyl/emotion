import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Parse an SRT/VTT timestamp string (e.g. "00:01:02,350" or "01:02.350") into seconds.
 * @param {string} raw
 * @returns {number}
 */
export function parseTimecode(raw) {
  const cleaned = String(raw).trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const hours = Number(parts[0]);
    const mins = Number(parts[1]);
    const secs = Number(parts[2]);
    if ([hours, mins, secs].every(Number.isFinite)) {
      return hours * 3600 + mins * 60 + secs;
    }
  } else if (parts.length === 2) {
    const mins = Number(parts[0]);
    const secs = Number(parts[1]);
    if ([mins, secs].every(Number.isFinite)) {
      return mins * 60 + secs;
    }
  }
  throw new Error(`Invalid caption timecode: "${raw}"`);
}

/**
 * Parse SRT or WebVTT text into normalized caption cues.
 * @param {string} text
 * @param {'srt'|'vtt'} format
 * @returns {Array<{index: number, start: number, end: number, text: string, emotion: string|null}>}
 */
function parseTimedTextCues(text, format) {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues = [];

  for (const rawBlock of blocks) {
    const lines = rawBlock.split('\n').map((l) => l.trimEnd());
    while (lines.length && lines[0].trim() === '') lines.shift();
    if (lines.length === 0) continue;

    if (format === 'vtt') {
      const first = lines[0].trim();
      if (first.startsWith('WEBVTT') || first.startsWith('NOTE') || first.startsWith('STYLE') || first.startsWith('REGION')) {
        continue;
      }
    }

    const timingLineIdx = lines.findIndex((line) => line.includes('-->'));
    if (timingLineIdx === -1) continue;

    const timingLine = lines[timingLineIdx];
    const [rawStart, rawEndPart] = timingLine.split('-->');
    if (!rawStart || !rawEndPart) continue;

    const rawEnd = rawEndPart.trim().split(/\s+/)[0];
    const start = parseTimecode(rawStart);
    const end = parseTimecode(rawEnd);
    const body = lines
      .slice(timingLineIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();

    cues.push({
      index: cues.length + 1,
      start,
      end,
      text: body,
      emotion: null,
    });
  }

  return cues;
}

/**
 * Validate normalized caption cues for timing integrity and safe-area readability.
 * @param {Array<{index: number, start: number, end: number, text: string}>} cues
 * @param {number} maxLineChars
 * @param {number} maxLines
 * @returns {Array<{index: number, type: string, message: string}>}
 */
export function validateCaptionCues(cues, maxLineChars = 48, maxLines = 2) {
  const issues = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (!Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.end <= cue.start) {
      issues.push({
        index: cue.index,
        type: 'invalid_timing',
        message: `Cue #${cue.index} has non-positive duration (${cue.start} -> ${cue.end}).`,
      });
    }
    if (i > 0 && cue.start < cues[i - 1].end - 0.02) {
      issues.push({
        index: cue.index,
        type: 'overlapping_cue',
        message: `Cue #${cue.index} (${cue.start.toFixed(2)}s) overlaps previous cue ending at ${cues[i - 1].end.toFixed(2)}s.`,
      });
    }
    const textLines = String(cue.text || '').split('\n').filter((l) => l.length > 0);
    if (textLines.length > maxLines) {
      issues.push({
        index: cue.index,
        type: 'too_many_lines',
        message: `Cue #${cue.index} has ${textLines.length} lines (safe limit: ${maxLines}).`,
      });
    }
    const longest = textLines.reduce((acc, l) => Math.max(acc, l.length), 0);
    if (longest > maxLineChars) {
      issues.push({
        index: cue.index,
        type: 'line_too_long',
        message: `Cue #${cue.index} line length ${longest} exceeds safe ${maxLineChars} chars.`,
      });
    }
  }
  return issues;
}

/**
 * Load and parse a captions file (.json, .srt, or .vtt).
 * @param {string} captionsPath
 * @returns {Promise<{
 *   path: string,
 *   format: 'json'|'srt'|'vtt',
 *   declaredDuration: number|null,
 *   declaredFps: number|null,
 *   cues: Array<{index: number, start: number, end: number, text: string, emotion: string|null}>,
 *   maxCueEnd: number,
 *   cueIssues: Array<{index: number, type: string, message: string}>
 * }>}
 */
export async function parseCaptions(captionsPath) {
  const absPath = path.resolve(captionsPath);
  const raw = await fs.readFile(absPath, 'utf8');
  const ext = path.extname(absPath).toLowerCase();

  let format = 'json';
  let declaredDuration = null;
  let declaredFps = null;
  let cues = [];

  if (ext === '.srt') {
    format = 'srt';
    cues = parseTimedTextCues(raw, 'srt');
  } else if (ext === '.vtt') {
    format = 'vtt';
    cues = parseTimedTextCues(raw, 'vtt');
  } else {
    format = 'json';
    const parsed = JSON.parse(raw);
    const rawCues = Array.isArray(parsed)
      ? parsed
      : (parsed.cues || parsed.captions || parsed.segments || []);
    if (!Array.isArray(rawCues)) {
      throw new Error(`Invalid captions JSON structure in ${absPath}`);
    }
    if (!Array.isArray(parsed)) {
      if (Number.isFinite(Number(parsed.duration))) declaredDuration = Number(parsed.duration);
      if (Number.isFinite(Number(parsed.fps))) declaredFps = Number(parsed.fps);
    }
    cues = rawCues.map((c, idx) => ({
      index: idx + 1,
      start: Number(c.start ?? c.startTime ?? 0),
      end: Number(c.end ?? c.endTime ?? 0),
      text: String(c.text ?? ''),
      emotion: c.emotion ? String(c.emotion) : null,
    }));
  }

  const maxCueEnd = cues.reduce((max, c) => (Number.isFinite(c.end) ? Math.max(max, c.end) : max), 0);
  const cueIssues = validateCaptionCues(cues);

  return {
    path: absPath,
    format,
    declaredDuration,
    declaredFps,
    cues,
    maxCueEnd,
    cueIssues,
  };
}

/**
 * Find active caption text at a given video timestamp in seconds.
 * @param {Awaited<ReturnType<typeof parseCaptions>>|null} captions
 * @param {number} timestamp
 * @returns {{text: string, emotion: string|null}|null}
 */
export function getActiveCaptionAt(captions, timestamp) {
  if (!captions || !Array.isArray(captions.cues)) return null;
  const hit = captions.cues.find((c) => timestamp >= c.start - 0.001 && timestamp <= c.end + 0.001);
  if (!hit) return null;
  return { text: hit.text, emotion: hit.emotion };
}
