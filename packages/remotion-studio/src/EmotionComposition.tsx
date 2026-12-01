import React, {useMemo} from 'react';
import {Lottie} from '@remotion/lottie';
import {
  AbsoluteFill,
  Audio,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {CharacterAvatar} from './CharacterAvatar';
import {createEmotionLottieBadge} from './lottieBadge';
import {RiveBadge} from './RiveBadge';
import type {CaptionCue, EmotionStudioProps, SceneBeat} from './types';

const EMOTION_ACCENTS: Record<string, string> = {
  neutral: '#38BDF8',
  happy: '#22C55E',
  excited: '#38BDF8',
  warm: '#FB923C',
  curious: '#2DD4BF',
  sad: '#60A5FA',
  angry: '#F43F5E',
  dramatic: '#E11D48',
  surprised: '#FACC15',
  thinking: '#A855F7',
  skeptical: '#FB923C',
  whisper: '#94A3B8',
  worried: '#F59E0B',
};

const normalizeCaptions = (captions: EmotionStudioProps['captions']): CaptionCue[] => {
  if (!captions) {
    return [];
  }
  if (Array.isArray(captions)) {
    return captions;
  }
  return Array.isArray(captions.cues) ? captions.cues : [];
};

const resolveAudioUrl = (audioSrc?: string): string | undefined => {
  if (!audioSrc) {
    return undefined;
  }
  if (/^(https?:|data:|blob:|\/)/i.test(audioSrc)) {
    // Absolute paths outside publicDir should be converted by the caller to a static filename or HTTP URL;
    // leading '/' not matching http/data is treated as staticFile relative path.
    if (/^(https?:|data:|blob:)/i.test(audioSrc)) {
      return audioSrc;
    }
    return staticFile(audioSrc.replace(/^\/+/, ''));
  }
  return staticFile(audioSrc);
};

export const EmotionComposition: React.FC<EmotionStudioProps> = (props) => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames} = useVideoConfig();

  const isPortrait = height > width;
  const currentTime = frame / Math.max(fps, 1);

  const captionCues = useMemo(() => normalizeCaptions(props.captions), [props.captions]);
  const activeCue = useMemo(
    () => captionCues.find((c) => currentTime >= c.start && currentTime <= c.end),
    [captionCues, currentTime],
  );

  const scenes: SceneBeat[] = props.scenes || [];
  const activeScene = useMemo(() => {
    if (scenes.length === 0) {
      return undefined;
    }
    const found = scenes.find(
      (s) =>
        typeof s.start === 'number' &&
        typeof s.end === 'number' &&
        currentTime >= s.start &&
        currentTime <= s.end,
    );
    if (found) {
      return found;
    }
    const idx = Math.min(
      scenes.length - 1,
      Math.floor((frame / Math.max(durationInFrames, 1)) * scenes.length),
    );
    return scenes[idx];
  }, [scenes, currentTime, frame, durationInFrames]);

  const activeEmotion =
    activeCue?.emotion || activeScene?.emotion || props.emotion || 'excited';
  const activeSpeaker = activeCue?.speaker || activeScene?.speaker || props.speaker;
  const activeCharacter = activeScene?.character || props.character || 'nova';
  const accentColor =
    props.accentColor || EMOTION_ACCENTS[String(activeEmotion).toLowerCase()] || '#38BDF8';
  const secondaryColor = props.secondaryColor || '#A855F7';
  const bgBase = props.backgroundColor || '#090E1A';

  const headline = activeScene?.title || props.title || 'eMotion Video Studio';
  const subtitle =
    activeScene?.subtitle ||
    props.subtitle ||
    '100% Free Open-Source Kinetic Typography & Lip-Sync Engine';
  const words = headline.split(/\s+/).filter(Boolean);

  const lottieData = useMemo(
    () =>
      (props.lottieData as ReturnType<typeof createEmotionLottieBadge>) ||
      createEmotionLottieBadge(accentColor, secondaryColor),
    [props.lottieData, accentColor, secondaryColor],
  );

  const resolvedAudio = resolveAudioUrl(props.audioSrc);
  const progress = Math.min(1, frame / Math.max(durationInFrames - 1, 1));
  const bgShift = Math.sin((frame / Math.max(fps, 1)) * 0.9) * 40;
  const gridOffset = (frame * 1.4) % 72;

  const captionText =
    activeCue?.text ||
    activeScene?.text ||
    (captionCues.length === 0
      ? 'Zero paid APIs. Offline TTS, Preston Blair lip-sync, and deterministic 60fps motion.'
      : '');

  const cardSpring = spring({
    frame,
    fps,
    config: {damping: 16, stiffness: 110, mass: 0.9},
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bgBase,
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {resolvedAudio ? <Audio src={resolvedAudio} /> : null}

      {/* Dynamic Gradient Glows */}
      <div
        style={{
          position: 'absolute',
          inset: -120,
          background: `radial-gradient(circle at ${50 + bgShift * 0.25}% 28%, ${accentColor}30, transparent 52%), radial-gradient(circle at ${48 - bgShift * 0.2}% 78%, ${secondaryColor}28, transparent 54%)`,
        }}
      />

      {/* Moving Perspective Motion Grid */}
      <svg
        width={width}
        height={height}
        style={{position: 'absolute', inset: 0, opacity: 0.16}}
      >
        <defs>
          <pattern
            id="emotion-grid"
            width="72"
            height="72"
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${gridOffset}, ${gridOffset * 0.5})`}
          >
            <path d="M 72 0 L 0 0 0 72" fill="none" stroke="#94A3B8" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#emotion-grid)" />
      </svg>

      {/* Safe Area Debug Guide (optional) */}
      {props.showSafeArea ? (
        <div
          style={{
            position: 'absolute',
            left: isPortrait ? 64 : 96,
            right: isPortrait ? 64 : 96,
            top: isPortrait ? 140 : 64,
            bottom: isPortrait ? 240 : 72,
            border: '2px dashed rgba(248, 250, 252, 0.35)',
            borderRadius: 24,
            pointerEvents: 'none',
          }}
        />
      ) : null}

      {/* Top HUD Bar: Rive State Pill + @remotion/lottie Procedural Badge */}
      <div
        style={{
          position: 'absolute',
          top: isPortrait ? 88 : 48,
          left: isPortrait ? 48 : 72,
          right: isPortrait ? 48 : 72,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 4,
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap'}}>
          <RiveBadge
            riveSrc={props.riveSrc}
            emotion={String(activeEmotion)}
            accentColor={accentColor}
          />
          {activeSpeaker ? (
            <div
              style={{
                padding: '8px 14px',
                borderRadius: 999,
                background: 'rgba(30, 41, 59, 0.85)',
                border: '1px solid rgba(148, 163, 184, 0.4)',
                color: '#E2E8F0',
                fontSize: 15,
                fontWeight: 600,
              }}
            >
              VOICE · {activeSpeaker}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '6px 14px 6px 8px',
            borderRadius: 999,
            background: 'rgba(15, 23, 42, 0.78)',
            border: '1px solid rgba(148, 163, 184, 0.3)',
          }}
        >
          <div style={{width: 44, height: 44}}>
            <Lottie
              animationData={lottieData}
              loop
              renderer="svg"
              style={{width: '100%', height: '100%'}}
            />
          </div>
          <span
            style={{
              color: '#F8FAFC',
              fontSize: 15,
              fontWeight: 700,
              letterSpacing: '0.04em',
            }}
          >
            {props.badgeLabel || 'OPEN SOURCE'}
          </span>
        </div>
      </div>

      {/* Main Layout Stage (Adapts cleanly between 16:9 and 9:16) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: isPortrait ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: 'center',
          padding: isPortrait ? '185px 60px 260px' : '125px 88px 165px',
          gap: isPortrait ? 38 : 64,
        }}
      >
        {/* Character Rig Stage */}
        <div
          style={{
            flex: isPortrait ? '0 0 auto' : '0 0 400px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: isPortrait ? '20px 28px' : '28px 34px',
            borderRadius: 32,
            background: 'rgba(15, 23, 42, 0.62)',
            border: `1.5px solid ${accentColor}55`,
            boxShadow: `0 24px 64px rgba(2, 6, 23, 0.55)`,
            transform: `translateY(${(1 - cardSpring) * 28}px)`,
            opacity: cardSpring,
          }}
        >
          <CharacterAvatar
            character={activeCharacter}
            emotion={activeEmotion}
            visemes={props.visemes}
            accentColor={accentColor}
            scale={isPortrait ? 0.98 : 1.05}
          />
        </div>

        {/* Kinetic Spring Typography Panel */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: isPortrait ? 'center' : 'flex-start',
            textAlign: isPortrait ? 'center' : 'left',
            gap: 20,
            maxWidth: isPortrait ? 920 : 940,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '6px 14px',
              borderRadius: 10,
              background: `${accentColor}22`,
              border: `1px solid ${accentColor}66`,
              color: accentColor,
              fontSize: isPortrait ? 18 : 16,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
            }}
          >
            {props.ratio || (isPortrait ? '9:16' : '16:9')} · {fps} FPS
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: isPortrait ? 'center' : 'flex-start',
              gap: '10px 18px',
            }}
          >
            {words.map((word, idx) => {
              const wordSpring = spring({
                frame: Math.max(0, frame - idx * 3),
                fps,
                config: {damping: 13, stiffness: 150, mass: 0.75},
              });
              const translateY = interpolate(wordSpring, [0, 1], [34, 0]);
              const scale = interpolate(wordSpring, [0, 1], [0.88, 1]);
              const isAccent = idx === words.length - 1 || idx === 0;
              return (
                <span
                  key={`${word}-${idx}`}
                  style={{
                    display: 'inline-block',
                    fontSize: isPortrait ? 68 : 76,
                    lineHeight: 1.06,
                    fontWeight: 900,
                    letterSpacing: '-0.025em',
                    color: isAccent ? accentColor : '#F8FAFC',
                    transform: `translateY(${translateY}px) scale(${scale})`,
                    opacity: wordSpring,
                    textShadow: '0 8px 24px rgba(0,0,0,0.45)',
                  }}
                >
                  {word}
                </span>
              );
            })}
          </div>

          {/* Animated Accent Rule */}
          <div
            style={{
              width: interpolate(cardSpring, [0, 1], [24, isPortrait ? 260 : 320]),
              height: 6,
              borderRadius: 999,
              background: `linear-gradient(90deg, ${accentColor}, ${secondaryColor})`,
            }}
          />

          <p
            style={{
              margin: 0,
              fontSize: isPortrait ? 28 : 26,
              lineHeight: 1.4,
              color: '#CBD5E1',
              fontWeight: 500,
              opacity: interpolate(frame, [6, 22], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              }),
            }}
          >
            {subtitle}
          </p>
        </div>
      </div>

      {/* Semantic Caption Safe-Area Bar */}
      {captionText ? (
        <div
          style={{
            position: 'absolute',
            left: isPortrait ? 68 : 160,
            right: isPortrait ? 68 : 160,
            bottom: isPortrait ? 240 : 112,
            display: 'flex',
            justifyContent: 'center',
            zIndex: 5,
          }}
        >
          <div
            style={{
              padding: isPortrait ? '18px 26px' : '16px 30px',
              borderRadius: 20,
              background: 'rgba(2, 6, 23, 0.88)',
              border: `2px solid ${accentColor}`,
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.5)',
              color: '#F8FAFC',
              fontSize: isPortrait ? 34 : 30,
              fontWeight: 700,
              lineHeight: 1.32,
              textAlign: 'center',
              maxWidth: '100%',
            }}
          >
            {captionText}
          </div>
        </div>
      ) : null}

      {/* Bottom Timeline Progress */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 8,
          background: 'rgba(148, 163, 184, 0.18)',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${Math.round(progress * 1000) / 10}%`,
            background: `linear-gradient(90deg, ${accentColor}, ${secondaryColor})`,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
