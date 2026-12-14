import React, {useMemo} from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import type {CaptionCue, WordTiming} from './types';

interface WordHighlightCaptionsProps {
  cue?: CaptionCue;
  fallbackText?: string;
  accentColor?: string;
  isPortrait: boolean;
}

const parseHexRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return [56, 189, 248];
  }
  return [r, g, b];
};

const srgbChannelToLinear = (c8: number): number => {
  const s = c8 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

const relativeLuminance = (r: number, g: number, b: number): number =>
  0.2126 * srgbChannelToLinear(r) +
  0.7152 * srgbChannelToLinear(g) +
  0.0722 * srgbChannelToLinear(b);

/**
 * Ensures the active word highlight pill background always achieves high WCAG
 * contrast (>= ~8.5:1) against both the #020617 dark word text and the #020617
 * caption container by lifting mid/dark accent colors toward white when needed.
 */
const resolveHighContrastPillBg = (accentHex: string): string => {
  const [r, g, b] = parseHexRgb(accentHex);
  const minLum = 0.42;
  if (relativeLuminance(r, g, b) >= minLum) {
    return accentHex;
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const mr = Math.round(r + (255 - r) * mid);
    const mg = Math.round(g + (255 - g) * mid);
    const mb = Math.round(b + (255 - b) * mid);
    if (relativeLuminance(mr, mg, mb) >= minLum) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  const fr = Math.round(r + (255 - r) * hi);
  const fg = Math.round(g + (255 - g) * hi);
  const fb = Math.round(b + (255 - b) * hi);
  return `#${[fr, fg, fb].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

export const buildBalancedWordTimings = (
  text: string,
  start: number,
  end: number,
): WordTiming[] => {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [];
  }
  const safeEnd = end > start ? end : start + Math.max(1.2, tokens.length * 0.35);
  const totalDur = safeEnd - start;
  const weights = tokens.map((tok) => {
    const cleanLen = tok.replace(/[^a-zA-Z0-9]/g, '').length;
    const pauseBonus = /[.,!?;:]$/.test(tok) ? 1.8 : 0;
    return Math.max(2.2, cleanLen + 1.4 + pauseBonus);
  });
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || tokens.length;

  let cursor = start;
  return tokens.map((word, idx) => {
    const share = (weights[idx] / totalWeight) * totalDur;
    const wStart = cursor;
    const wEnd = idx === tokens.length - 1 ? safeEnd : cursor + share;
    cursor = wEnd;
    return {word, start: wStart, end: wEnd};
  });
};

export const WordHighlightCaptions: React.FC<WordHighlightCaptionsProps> = ({
  cue,
  fallbackText,
  accentColor = '#38BDF8',
  isPortrait,
}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const currentTime = frame / Math.max(fps, 1);
  const totalSeconds = durationInFrames / Math.max(fps, 1);

  const words = useMemo<WordTiming[]>(() => {
    if (cue) {
      if (Array.isArray(cue.words) && cue.words.length > 0) {
        return cue.words;
      }
      if (cue.text) {
        return buildBalancedWordTimings(cue.text, cue.start, cue.end);
      }
    }
    if (fallbackText) {
      return buildBalancedWordTimings(fallbackText, 0, Math.max(2, totalSeconds));
    }
    return [];
  }, [cue, fallbackText, totalSeconds]);

  const activePillBg = useMemo(
    () => resolveHighContrastPillBg(accentColor),
    [accentColor],
  );

  if (words.length === 0) {
    return null;
  }

  const cueStart = cue ? cue.start : 0;
  const cueEntryFrame = Math.max(0, Math.round((currentTime - cueStart) * fps));
  const pillEntrance = spring({
    frame: cueEntryFrame,
    fps,
    config: {damping: 16, stiffness: 190, mass: 0.65},
  });
  const pillTranslateY = interpolate(pillEntrance, [0, 1], [16, 0]);
  const pillScale = interpolate(pillEntrance, [0, 1], [0.95, 1]);

  return (
    <div
      style={{
        position: 'absolute',
        left: isPortrait ? 60 : 140,
        right: isPortrait ? 60 : 140,
        bottom: isPortrait ? 228 : 74,
        display: 'flex',
        justifyContent: 'center',
        zIndex: 32,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: isPortrait ? '6px 10px' : '6px 11px',
          padding: isPortrait ? '16px 22px' : '14px 26px',
          borderRadius: 22,
          background: 'rgba(2, 6, 23, 0.94)',
          border: `2px solid ${activePillBg}`,
          boxShadow: '0 18px 44px rgba(0, 0, 0, 0.68)',
          maxWidth: isPortrait ? 940 : 1420,
          transform: `translateY(${pillTranslateY}px) scale(${pillScale})`,
          opacity: 1,
        }}
      >
        {words.map((item, idx) => {
          const isLast = idx === words.length - 1;
          const isActive =
            currentTime >= item.start &&
            (isLast ? currentTime <= item.end + 0.05 : currentTime < item.end);
          const isPast = currentTime >= item.end;

          const wordElapsedFrames = Math.max(0, Math.round((currentTime - item.start) * fps));
          const popSpring = isActive
            ? spring({
                frame: wordElapsedFrames,
                fps,
                config: {damping: 12, stiffness: 260, mass: 0.55},
              })
            : 0;
          const wordScale = isActive ? interpolate(popSpring, [0, 1], [1.0, 1.08]) : 1;
          const wordLift = isActive ? interpolate(popSpring, [0, 1], [0, -2]) : 0;

          return (
            <span
              key={`${item.word}-${idx}`}
              style={{
                display: 'inline-block',
                padding: isActive ? '2px 10px' : '2px 3px',
                borderRadius: 10,
                backgroundColor: isActive ? activePillBg : 'transparent',
                color: isActive
                  ? '#020617'
                  : isPast
                    ? '#F8FAFC'
                    : 'rgba(226, 232, 240, 0.85)',
                fontSize: isPortrait ? 36 : 32,
                fontWeight: isActive ? 900 : 750,
                lineHeight: 1.28,
                letterSpacing: '-0.015em',
                transform: `translateY(${wordLift}px) scale(${wordScale})`,
                textShadow: isActive ? 'none' : '0 2px 8px rgba(0, 0, 0, 0.7)',
              }}
            >
              {item.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
