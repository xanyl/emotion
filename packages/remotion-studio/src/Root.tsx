import React from 'react';
import {Composition, type CalculateMetadataFunction} from 'remotion';
import {EmotionComposition} from './EmotionComposition';
import type {EmotionStudioProps} from './types';

const resolveDimensions = (ratio?: string) => {
  if (ratio === '9:16') {
    return {width: 1080, height: 1920};
  }
  return {width: 1920, height: 1080};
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
  if (props.captions && !Array.isArray(props.captions) && Array.isArray(props.captions.cues) && props.captions.cues.length > 0) {
    return Math.max(...props.captions.cues.map((c) => c.end || 0), 3);
  }
  return 6;
};

const calculateEmotionMetadata: CalculateMetadataFunction<EmotionStudioProps> = async ({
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
  title: 'eMotion Video Studio',
  subtitle: 'Open-Source Kinetic Typography, Lottie Badges & Lip-Sync',
  badgeLabel: 'REMOTION + LOTTIE',
  character: 'nova',
  emotion: 'excited',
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
