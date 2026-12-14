import React from 'react';
import {Composition, type CalculateMetadataFunction} from 'remotion';
import {EmotionComposition} from './EmotionComposition';
import type {EmotionStudioProps, SceneBeat} from './types';

const resolveDimensions = (ratio?: string) => {
  if (ratio === '9:16') {
    return {width: 1080, height: 1920};
  }
  return {width: 1920, height: 1080};
};

const inferScenesDuration = (scenes?: SceneBeat[]): number => {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return 0;
  }
  let maxEnd = 0;
  let sumDur = 0;
  for (const sc of scenes) {
    if (typeof sc.end === 'number' && sc.end > maxEnd) {
      maxEnd = sc.end;
    }
    if (typeof sc.duration === 'number' && sc.duration > 0) {
      sumDur += sc.duration;
    }
  }
  return Math.max(maxEnd, sumDur);
};

const inferDurationSeconds = (props: EmotionStudioProps): number => {
  if (typeof props.durationSeconds === 'number' && props.durationSeconds > 0) {
    return props.durationSeconds;
  }
  if (props.captions && !Array.isArray(props.captions) && typeof props.captions.duration === 'number') {
    return props.captions.duration;
  }
  if (Array.isArray(props.captions) && props.captions.length > 0) {
    return Math.max(...props.captions.map((c) => c.end || 0), 3);
  }
  if (
    props.captions &&
    !Array.isArray(props.captions) &&
    Array.isArray(props.captions.cues) &&
    props.captions.cues.length > 0
  ) {
    return Math.max(...props.captions.cues.map((c) => c.end || 0), 3);
  }
  const scenesDur = inferScenesDuration(props.scenes);
  if (scenesDur > 0) {
    return scenesDur;
  }
  return 6;
};

export const calculateEmotionMetadata: CalculateMetadataFunction<EmotionStudioProps> = async ({
  props,
}) => {
  const fps = typeof props.fps === 'number' && props.fps > 0 ? props.fps : 30;
  const {width, height} = resolveDimensions(props.ratio);
  const seconds = inferDurationSeconds(props);
  return {
    fps,
    width,
    height,
    durationInFrames: Math.max(1, Math.round(seconds * fps)),
  };
};

const defaultProps: EmotionStudioProps = {
  ratio: '16:9',
  fps: 30,
  durationSeconds: 4,
  title: 'eMotion Cinema Studio',
  subtitle: 'Open-Source Cinema Scene Grammar, Word-Highlight Captions & Lip-Sync',
  badgeLabel: 'REMOTION + LOTTIE',
  character: 'nova',
  emotion: 'excited',
  scenes: [
    {
      id: 'hook',
      archetype: 'hook_kinetic',
      badge: 'CINEMA GRAMMAR',
      title: 'Zero Paid APIs Cinema Engine',
      subtitle: '8 creator archetypes, word-highlight captions, and 60fps spring motion.',
      start: 0,
      end: 4,
      emotion: 'excited',
      transition: 'zoom_punch',
    },
  ],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="EmotionMain"
        component={EmotionComposition}
        durationInFrames={120}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
        calculateMetadata={calculateEmotionMetadata}
      />
      <Composition
        id="EmotionLandscape"
        component={EmotionComposition}
        durationInFrames={120}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{...defaultProps, ratio: '16:9'}}
        calculateMetadata={calculateEmotionMetadata}
      />
      <Composition
        id="EmotionPortrait"
        component={EmotionComposition}
        durationInFrames={120}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{...defaultProps, ratio: '9:16'}}
        calculateMetadata={calculateEmotionMetadata}
      />
    </>
  );
};
