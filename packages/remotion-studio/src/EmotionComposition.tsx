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
import {
  BrollKenBurnsScene,
  CalloutStatScene,
  CodeTerminalScene,
  DataChartScene,
  DialogueStageScene,
  HookKineticScene,
  TimelineFlowScene,
  VsSplitScene,
  type SceneComponentProps,
} from './scenes';
import type {CaptionCue, EmotionStudioProps, SceneBeat} from './types';
import {WordHighlightCaptions} from './WordHighlightCaptions';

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

interface ResolvedSceneWindow {
  scene: SceneBeat;
  startFrame: number;
  endFrame: number;
}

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
    if (/^(https?:|data:|blob:)/i.test(audioSrc)) {
      return audioSrc;
    }
    return staticFile(audioSrc.replace(/^\/+/, ''));
  }
  return staticFile(audioSrc);
};

const resolveSceneWindows = (
  scenes: SceneBeat[],
  fps: number,
  durationInFrames: number,
): ResolvedSceneWindow[] => {
  if (scenes.length === 0) {
    return [];
  }
  let cursorFrame = 0;
  return scenes.map((scene, idx) => {
    let startFrame: number;
    let endFrame: number;
    if (typeof scene.start === 'number' && typeof scene.end === 'number') {
      startFrame = Math.max(0, Math.round(scene.start * fps));
      endFrame = Math.max(startFrame + 1, Math.round(scene.end * fps));
    } else if (typeof scene.duration === 'number' && scene.duration > 0) {
      startFrame = cursorFrame;
      endFrame = startFrame + Math.max(1, Math.round(scene.duration * fps));
      cursorFrame = endFrame;
    } else {
      startFrame = Math.floor((idx / scenes.length) * durationInFrames);
      endFrame = Math.max(
        startFrame + 1,
        Math.floor(((idx + 1) / scenes.length) * durationInFrames),
      );
    }
    return {scene, startFrame, endFrame};
  });
};

const DefaultStageScene: React.FC<SceneComponentProps & {ratioLabel: string}> = ({
  scene,
  sceneFrame,
  fps,
  isPortrait,
  accentColor,
  secondaryColor,
  emotion,
  character,
  visemes,
  ratioLabel,
}) => {
  const headline = scene.title || 'eMotion Video Studio';
  const subtitle =
    scene.subtitle ||
    '100% Free Open-Source Kinetic Typography & Lip-Sync Engine';
  const words = headline.split(/\s+/).filter(Boolean);

  const cardSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 16, stiffness: 110, mass: 0.9},
  });

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: isPortrait ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isPortrait ? '180px 60px 330px' : '125px 88px 185px',
        gap: isPortrait ? 34 : 64,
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
          boxShadow: '0 24px 64px rgba(2, 6, 23, 0.55)',
          transform: `translateY(${(1 - cardSpring) * 28}px)`,
          opacity: cardSpring,
        }}
      >
        <CharacterAvatar
          character={character}
          emotion={emotion}
          visemes={visemes}
          accentColor={accentColor}
          scale={isPortrait ? 0.96 : 1.05}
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
          {ratioLabel} · {fps} FPS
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
              frame: Math.max(0, sceneFrame - idx * 3),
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
                  fontSize: isPortrait ? 64 : 74,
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
            opacity: interpolate(sceneFrame, [6, 22], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            }),
          }}
        >
          {subtitle}
        </p>
      </div>
    </div>
  );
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
  const sceneWindows = useMemo(
    () => resolveSceneWindows(scenes, fps, durationInFrames),
    [scenes, fps, durationInFrames],
  );

  const activeWindow = useMemo<ResolvedSceneWindow>(() => {
    if (sceneWindows.length === 0) {
      return {
        scene: {
          title: props.title || 'eMotion Video Studio',
          subtitle:
            props.subtitle ||
            '100% Free Open-Source Kinetic Typography & Lip-Sync Engine',
          character: props.character || 'nova',
          speaker: props.speaker,
          emotion: props.emotion || 'excited',
          archetype: 'default',
        },
        startFrame: 0,
        endFrame: durationInFrames,
      };
    }
    const found = sceneWindows.find((w) => frame >= w.startFrame && frame < w.endFrame);
    return found || sceneWindows[sceneWindows.length - 1];
  }, [sceneWindows, frame, durationInFrames, props.title, props.subtitle, props.character, props.speaker, props.emotion]);

  const activeScene = activeWindow.scene;
  const sceneFrame = Math.max(0, frame - activeWindow.startFrame);
  const sceneDurationFrames = Math.max(1, activeWindow.endFrame - activeWindow.startFrame);

  const activeEmotion =
    activeCue?.emotion || activeScene?.emotion || props.emotion || 'excited';
  const activeSpeaker = activeCue?.speaker || activeScene?.speaker || props.speaker;
  const activeCharacter = activeScene?.character || props.character || 'nova';
  const accentColor =
    activeScene?.accentColor ||
    props.accentColor ||
    EMOTION_ACCENTS[String(activeEmotion).toLowerCase()] ||
    '#38BDF8';
  const secondaryColor = props.secondaryColor || '#A855F7';
  const bgBase = props.backgroundColor || '#090E1A';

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

  const fallbackCaptionText =
    activeScene?.text ||
    (captionCues.length === 0
      ? 'Zero paid APIs. Offline TTS, Preston Blair lip-sync, and deterministic 60fps motion.'
      : undefined);

  // Scene-entry transition transform & flash overlay
  const transitionType = String(activeScene?.transition || 'cut').toLowerCase();
  const isFirstScene = activeWindow.startFrame === 0 && scenes.length <= 1;
  let transitionStyle: React.CSSProperties = {};
  let flashOpacity = 0;

  if (!isFirstScene || transitionType !== 'cut') {
    if (transitionType === 'zoom_punch') {
      const zp = spring({
        frame: sceneFrame,
        fps,
        config: {damping: 14, stiffness: 260, mass: 0.65},
      });
      transitionStyle = {
        transform: `scale(${interpolate(zp, [0, 1], [1.14, 1])})`,
        opacity: interpolate(sceneFrame, [0, 4], [0.7, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        }),
      };
    } else if (transitionType === 'slide_left') {
      const sl = spring({
        frame: sceneFrame,
        fps,
        config: {damping: 17, stiffness: 195, mass: 0.75},
      });
      transitionStyle = {
        transform: `translateX(${interpolate(sl, [0, 1], [width * 0.14, 0])}px)`,
        opacity: interpolate(sl, [0, 1], [0.25, 1]),
      };
    } else if (transitionType === 'flash') {
      flashOpacity = interpolate(sceneFrame, [0, 2, 9], [0.72, 0.45, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      const flScale = spring({
        frame: sceneFrame,
        fps,
        config: {damping: 16, stiffness: 220, mass: 0.7},
      });
      transitionStyle = {
        transform: `scale(${interpolate(flScale, [0, 1], [1.05, 1])})`,
      };
    }
  }

  const sceneProps: SceneComponentProps = {
    scene: {
      ...activeScene,
      title: activeScene.title || (scenes.length === 0 ? props.title : undefined),
      subtitle: activeScene.subtitle || (scenes.length === 0 ? props.subtitle : undefined),
    },
    sceneFrame,
    sceneDurationFrames,
    fps,
    width,
    height,
    isPortrait,
    accentColor,
    secondaryColor,
    emotion: String(activeEmotion),
    character: String(activeCharacter),
    speaker: activeSpeaker,
    activeCueSpeaker: activeCue?.speaker,
    visemes: props.visemes,
    lottieData,
  };

  const renderArchetypeScene = () => {
    const arch = String(activeScene?.archetype || 'default').toLowerCase();
    switch (arch) {
      case 'hook_kinetic':
        return <HookKineticScene {...sceneProps} />;
      case 'dialogue_stage':
        return <DialogueStageScene {...sceneProps} />;
      case 'data_chart':
        return <DataChartScene {...sceneProps} />;
      case 'vs_split':
        return <VsSplitScene {...sceneProps} />;
      case 'code_terminal':
        return <CodeTerminalScene {...sceneProps} />;
      case 'timeline_flow':
      case 'motion_diagram':
        return <TimelineFlowScene {...sceneProps} />;
      case 'callout_stat':
        return <CalloutStatScene {...sceneProps} />;
      case 'broll_kenburns':
        return <BrollKenBurnsScene {...sceneProps} />;
      case 'manim_math':
        return (
          <DefaultStageScene
            {...sceneProps}
            scene={{
              ...sceneProps.scene,
              subtitle: sceneProps.scene.formula || sceneProps.scene.subtitle,
            }}
            ratioLabel={props.ratio || (isPortrait ? '9:16' : '16:9')}
          />
        );
      case 'default':
      default:
        return (
          <DefaultStageScene
            {...sceneProps}
            ratioLabel={props.ratio || (isPortrait ? '9:16' : '16:9')}
          />
        );
    }
  };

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
            zIndex: 30,
          }}
        />
      ) : null}

      {/* Top HUD Bar: Rive State Pill + @remotion/lottie Procedural Badge */}
      <div
        style={{
          position: 'absolute',
          top: isPortrait ? 84 : 44,
          left: isPortrait ? 48 : 72,
          right: isPortrait ? 48 : 72,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 25,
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

      {/* Main Cinema Archetype Stage with Scene-Entry Transition */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          ...transitionStyle,
        }}
      >
        {renderArchetypeScene()}
      </div>

      {/* Flash Transition Overlay (kept below HUD & WordHighlightCaptions so subtitle contrast stays >= 4.5:1) */}
      {flashOpacity > 0 ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `radial-gradient(circle at 50% 50%, #FFFFFF, ${accentColor})`,
            opacity: flashOpacity,
            pointerEvents: 'none',
            zIndex: 18,
          }}
        />
      ) : null}

      {/* Word-by-Word Highlight Captions (16:9 & 9:16 Safe Areas) */}
      <WordHighlightCaptions
        cue={activeCue}
        fallbackText={fallbackCaptionText}
        accentColor={accentColor}
        isPortrait={isPortrait}
      />

      {/* Bottom Timeline Progress */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 8,
          background: 'rgba(148, 163, 184, 0.18)',
          zIndex: 30,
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
