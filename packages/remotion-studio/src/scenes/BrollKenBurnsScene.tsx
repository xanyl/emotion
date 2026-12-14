import React, {useState} from 'react';
import {Img, interpolate, spring, staticFile} from 'remotion';
import type {SceneComponentProps} from './sceneTypes';

const resolveMediaSrc = (src?: string): string | undefined => {
  if (!src) return undefined;
  if (/^(https?:|data:|blob:)/i.test(src)) {
    return src;
  }
  return staticFile(src.replace(/^\/+/, ''));
};

export const BrollKenBurnsScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  sceneDurationFrames,
  fps,
  width,
  height,
  isPortrait,
  accentColor,
  secondaryColor,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = resolveMediaSrc(scene.brollImage);
  const progress = Math.min(1, sceneFrame / Math.max(sceneDurationFrames - 1, 1));

  // Smooth Ken Burns zoom + pan
  const kbScale = interpolate(progress, [0, 1], [1.02, 1.16]);
  const kbX = interpolate(progress, [0, 1], [-18, 18]);
  const kbY = interpolate(progress, [0, 1], [10, -14]);

  const cardSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 16, stiffness: 135, mass: 0.85},
  });

  const t = sceneFrame / Math.max(fps, 1);

  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
      {/* Procedural Rich SVG Backdrop (always underneath as instant fallback) */}
      <div
        style={{
          position: 'absolute',
          inset: -60,
          transform: `translate(${kbX}px, ${kbY}px) scale(${kbScale})`,
        }}
      >
        <svg width={width + 120} height={height + 120} viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="kb-nebula-1" cx="35%" cy="38%" r="55%">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.52" />
              <stop offset="55%" stopColor={secondaryColor} stopOpacity="0.22" />
              <stop offset="100%" stopColor="#020617" stopOpacity="1" />
            </radialGradient>
            <linearGradient id="kb-horizon" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.45" />
              <stop offset="100%" stopColor={secondaryColor} stopOpacity="0.08" />
            </linearGradient>
          </defs>
          <rect width="1920" height="1080" fill="#050814" />
          <rect width="1920" height="1080" fill="url(#kb-nebula-1)" />
          {/* Architectural perspective rings & horizon arcs */}
          <circle cx={960} cy={520} r={260} fill="none" stroke={accentColor} strokeOpacity={0.28} strokeWidth={2.5} />
          <circle cx={960} cy={520} r={420} fill="none" stroke={secondaryColor} strokeOpacity={0.22} strokeWidth={2} strokeDasharray="14 10" />
          <circle cx={960} cy={520} r={590} fill="none" stroke="#94A3B8" strokeOpacity={0.14} strokeWidth={1.5} />
          <path
            d={`M 0 ${780 + Math.sin(t) * 14} Q 640 620 1280 740 T 1920 680 L 1920 1080 L 0 1080 Z`}
            fill="url(#kb-horizon)"
            opacity={0.45}
          />
        </svg>

        {resolvedSrc && !imgFailed ? (
          <Img
            src={resolvedSrc}
            onError={() => setImgFailed(true)}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
        ) : null}
      </div>

      {/* Cinematic Spotlight Vignette */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 50% 44%, rgba(2, 6, 23, 0.12) 15%, rgba(2, 6, 23, 0.72) 78%, rgba(2, 6, 23, 0.92) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Editorial Spotlight Overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: isPortrait ? 'center' : 'flex-start',
          justifyContent: 'flex-end',
          padding: isPortrait ? '170px 58px 360px' : '120px 96px 190px',
        }}
      >
        <div
          style={{
            maxWidth: isPortrait ? 900 : 1040,
            padding: isPortrait ? '28px 28px' : '32px 38px',
            borderRadius: 26,
            background: 'rgba(2, 6, 23, 0.76)',
            borderLeft: `6px solid ${accentColor}`,
            borderTop: '1px solid rgba(148, 163, 184, 0.22)',
            borderRight: '1px solid rgba(148, 163, 184, 0.22)',
            borderBottom: '1px solid rgba(148, 163, 184, 0.22)',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
            transform: `translateY(${interpolate(cardSpring, [0, 1], [34, 0])}px)`,
            opacity: cardSpring,
            textAlign: isPortrait ? 'center' : 'left',
          }}
        >
          <div
            style={{
              fontSize: 15,
              fontWeight: 850,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: accentColor,
              marginBottom: 8,
            }}
          >
            {scene.badge || 'SCENE SPOTLIGHT'}
          </div>
          <h2
            style={{
              margin: 0,
              fontSize: isPortrait ? 44 : 52,
              fontWeight: 900,
              lineHeight: 1.1,
              color: '#F8FAFC',
              letterSpacing: '-0.02em',
            }}
          >
            {scene.title || 'Visual Evidence'}
          </h2>
          {scene.subtitle || scene.text ? (
            <p
              style={{
                margin: '12px 0 0',
                fontSize: isPortrait ? 25 : 24,
                lineHeight: 1.4,
                color: '#CBD5E1',
                fontWeight: 500,
              }}
            >
              {scene.subtitle || scene.text}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
};
