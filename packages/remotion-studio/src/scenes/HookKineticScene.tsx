import React from 'react';
import {interpolate, spring} from 'remotion';
import type {SceneComponentProps} from './sceneTypes';

export const HookKineticScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  fps,
  width,
  height,
  isPortrait,
  accentColor,
  secondaryColor,
}) => {
  const headline = scene.title || 'Wait Until You See This';
  const subtitle = scene.subtitle || scene.text || 'Everything you thought you knew is about to change.';
  const badgeText = scene.badge || 'COLD OPEN';
  const words = headline.split(/\s+/).filter(Boolean);

  const badgeSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 12, stiffness: 200, mass: 0.7},
  });

  const subSpring = spring({
    frame: Math.max(0, sceneFrame - Math.min(18, words.length * 3)),
    fps,
    config: {damping: 16, stiffness: 120, mass: 0.85},
  });

  const t = sceneFrame / Math.max(fps, 1);
  const rayRotation = t * 14;
  const cx = width / 2;
  const cy = height * 0.44;

  // Deterministic radial burst rays & floating sparks
  const rays = Array.from({length: 14}, (_, i) => i * (360 / 14));
  const sparks = Array.from({length: 16}, (_, i) => {
    const angle = (i / 16) * Math.PI * 2 + t * (0.4 + (i % 3) * 0.12);
    const radius = (isPortrait ? 260 : 380) + Math.sin(t * 2.2 + i) * 70;
    const size = 4 + (i % 4) * 2.5;
    const opacity = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3 + i * 1.4));
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius * (isPortrait ? 1.15 : 0.65),
      size,
      opacity,
      color: i % 2 === 0 ? accentColor : secondaryColor,
    };
  });

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isPortrait ? '170px 56px 340px' : '120px 100px 180px',
        overflow: 'hidden',
      }}
    >
      {/* Animated Radial Energy Rays */}
      <svg
        width={width}
        height={height}
        style={{position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.22}}
      >
        <defs>
          <radialGradient id="hook-ray-grad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.85" />
            <stop offset="55%" stopColor={secondaryColor} stopOpacity="0.2" />
            <stop offset="100%" stopColor={secondaryColor} stopOpacity="0" />
          </radialGradient>
        </defs>
        <g transform={`translate(${cx}, ${cy}) rotate(${rayRotation})`}>
          {rays.map((deg, idx) => (
            <polygon
              key={deg}
              points="0,0 -28,-960 28,-960"
              fill="url(#hook-ray-grad)"
              opacity={idx % 2 === 0 ? 0.8 : 0.4}
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
        {sparks.map((s, idx) => (
          <circle
            key={idx}
            cx={s.x}
            cy={s.y}
            r={s.size}
            fill={s.color}
            opacity={s.opacity}
          />
        ))}
      </svg>

      {/* Top Hook Badge */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: isPortrait ? '10px 22px' : '8px 20px',
          borderRadius: 999,
          background: `linear-gradient(90deg, ${accentColor}28, ${secondaryColor}28)`,
          border: `2px solid ${accentColor}`,
          boxShadow: `0 0 28px ${accentColor}55`,
          color: '#F8FAFC',
          fontSize: isPortrait ? 20 : 17,
          fontWeight: 900,
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          marginBottom: isPortrait ? 32 : 26,
          transform: `scale(${interpolate(badgeSpring, [0, 1], [0.5, 1])})`,
          opacity: badgeSpring,
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            backgroundColor: accentColor,
            boxShadow: `0 0 12px ${accentColor}`,
          }}
        />
        {badgeText}
      </div>

      {/* Kinetic Punch-In Headline */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: isPortrait ? '12px 18px' : '12px 22px',
          maxWidth: isPortrait ? 940 : 1460,
          textAlign: 'center',
          zIndex: 2,
        }}
      >
        {words.map((word, idx) => {
          const wSpring = spring({
            frame: Math.max(0, sceneFrame - idx * 3),
            fps,
            config: {damping: 11, stiffness: 210, mass: 0.7},
          });
          const scale = interpolate(wSpring, [0, 1], [1.65, 1]);
          const translateY = interpolate(wSpring, [0, 1], [44, 0]);
          const isHighlight = idx === words.length - 1 || (words.length > 3 && idx === 1);
          const fontSize = isPortrait
            ? words.length > 6
              ? 68
              : 84
            : words.length > 6
              ? 82
              : 104;

          return (
            <span
              key={`${word}-${idx}`}
              style={{
                display: 'inline-block',
                fontSize,
                lineHeight: 1.03,
                fontWeight: 950,
                letterSpacing: '-0.03em',
                color: isHighlight ? accentColor : '#F8FAFC',
                transform: `translateY(${translateY}px) scale(${scale})`,
                opacity: wSpring,
                textShadow: isHighlight
                  ? `0 10px 34px ${accentColor}66, 0 4px 18px rgba(0,0,0,0.8)`
                  : '0 10px 30px rgba(0,0,0,0.75)',
              }}
            >
              {word}
            </span>
          );
        })}
      </div>

      {/* Accent Divider + Subtitle */}
      <div
        style={{
          width: interpolate(subSpring, [0, 1], [30, isPortrait ? 300 : 420]),
          height: 6,
          borderRadius: 999,
          background: `linear-gradient(90deg, ${accentColor}, ${secondaryColor})`,
          marginTop: 28,
          marginBottom: 22,
          boxShadow: `0 0 20px ${accentColor}66`,
        }}
      />

      <p
        style={{
          margin: 0,
          maxWidth: isPortrait ? 860 : 1080,
          textAlign: 'center',
          fontSize: isPortrait ? 30 : 28,
          lineHeight: 1.4,
          fontWeight: 600,
          color: '#CBD5E1',
          opacity: subSpring,
          transform: `translateY(${interpolate(subSpring, [0, 1], [18, 0])}px)`,
        }}
      >
        {subtitle}
      </p>
    </div>
  );
};
