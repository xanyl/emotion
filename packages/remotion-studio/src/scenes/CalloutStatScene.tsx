import React from 'react';
import {Lottie} from '@remotion/lottie';
import {Easing, interpolate, spring} from 'remotion';
import type {SceneComponentProps} from './sceneTypes';

const formatAnimatedStat = (rawVal: string | number | undefined, progress: number): string => {
  const str = String(rawVal ?? '10x').trim();
  const match = str.match(/^([^0-9.-]*)(-?\d[\d,]*(?:\.\d+)?)(.*)$/);
  if (!match) {
    return str;
  }
  const [, prefix, numRaw, suffix] = match;
  const cleanNum = parseFloat(numRaw.replace(/,/g, ''));
  if (!Number.isFinite(cleanNum)) {
    return str;
  }
  const decMatch = numRaw.match(/\.(\d+)/);
  const decimals = decMatch ? decMatch[1].length : 0;
  const useCommas = numRaw.includes(',');
  const current = cleanNum * progress;
  const fixed = current.toFixed(decimals);
  const formatted = useCommas
    ? Number(fixed).toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : fixed;
  return `${prefix}${formatted}${suffix}`;
};

export const CalloutStatScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  fps,
  isPortrait,
  accentColor,
  secondaryColor,
  lottieData,
}) => {
  const entrance = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 13, stiffness: 150, mass: 0.85},
  });

  const countProgress = interpolate(sceneFrame, [2, 34], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });

  const statDisplay = formatAnimatedStat(scene.statValue ?? '99.4%', countProgress);
  const statLabel = scene.statLabel || scene.title || 'Verified Performance Gain';
  const statSub = scene.subtitle || scene.text || 'Measured across native 16:9 and 9:16 renders';

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isPortrait ? '170px 56px 330px' : '120px 100px 180px',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: isPortrait ? 900 : 1240,
          padding: isPortrait ? '44px 32px' : '52px 64px',
          borderRadius: 36,
          background: 'rgba(15, 23, 42, 0.80)',
          border: `2px solid ${accentColor}77`,
          boxShadow: `0 28px 80px rgba(2, 6, 23, 0.7), 0 0 56px ${accentColor}2A`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 18,
          transform: `scale(${interpolate(entrance, [0, 1], [0.88, 1])})`,
          opacity: entrance,
        }}
      >
        {/* @remotion/lottie Pulse Badge */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 12,
            padding: '8px 20px 8px 12px',
            borderRadius: 999,
            background: `${accentColor}1E`,
            border: `1.5px solid ${accentColor}88`,
          }}
        >
          <div style={{width: isPortrait ? 52 : 56, height: isPortrait ? 52 : 56}}>
            <Lottie
              animationData={lottieData}
              loop
              renderer="svg"
              style={{width: '100%', height: '100%'}}
            />
          </div>
          <span
            style={{
              fontSize: isPortrait ? 19 : 18,
              fontWeight: 850,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: accentColor,
            }}
          >
            {scene.badge || 'KEY METRIC'}
          </span>
        </div>

        {/* Giant Animated Count-Up Metric */}
        <div
          style={{
            fontSize: isPortrait ? 132 : 164,
            lineHeight: 0.96,
            fontWeight: 950,
            letterSpacing: '-0.04em',
            background: `linear-gradient(135deg, #FFFFFF 15%, ${accentColor} 65%, ${secondaryColor} 100%)`,
            WebkitBackgroundClip: 'text',
            color: 'transparent',
            filter: `drop-shadow(0 14px 36px ${accentColor}44)`,
          }}
        >
          {statDisplay}
        </div>

        <h2
          style={{
            margin: 0,
            fontSize: isPortrait ? 40 : 46,
            fontWeight: 900,
            color: '#F8FAFC',
            letterSpacing: '-0.02em',
          }}
        >
          {statLabel}
        </h2>

        <p
          style={{
            margin: 0,
            maxWidth: 860,
            fontSize: isPortrait ? 25 : 24,
            lineHeight: 1.4,
            color: '#CBD5E1',
            fontWeight: 500,
          }}
        >
          {statSub}
        </p>
      </div>
    </div>
  );
};
