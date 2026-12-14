import React from 'react';
import {interpolate, spring} from 'remotion';
import type {VsSideSpec} from '../types';
import type {SceneComponentProps} from './sceneTypes';

const pickRightAccent = (accentColor: string, secondaryColor: string): string => {
  const redOrOrange = /^#(e11d48|f43f5e|ef4444|fb923c|f59e0b)/i;
  if (redOrOrange.test(accentColor)) {
    return redOrOrange.test(secondaryColor) ? '#38BDF8' : secondaryColor;
  }
  return accentColor;
};

const normalizeVsData = (
  raw: SceneComponentProps['scene']['vsData'],
  accentColor: string,
  secondaryColor: string,
): {left: VsSideSpec; right: VsSideSpec; vsLabel: string} => {
  const defaultRightAccent = pickRightAccent(accentColor, secondaryColor);
  if (raw && 'left' in raw && 'right' in raw) {
    return {
      left: {
        ...raw.left,
        accent: raw.left.accent || '#F43F5E',
        points: raw.left.points || raw.left.items || [],
      },
      right: {
        ...raw.right,
        accent: raw.right.accent || defaultRightAccent,
        points: raw.right.points || raw.right.items || [],
      },
      vsLabel: raw.vsLabel || 'VS',
    };
  }
  const flat = (raw || {}) as {
    leftTitle?: string;
    rightTitle?: string;
    leftLabel?: string;
    rightLabel?: string;
    leftPoints?: string[];
    rightPoints?: string[];
    leftBadge?: string;
    rightBadge?: string;
    vsLabel?: string;
    winner?: string;
  };
  return {
    left: {
      title: flat.leftLabel ?? flat.leftTitle ?? 'Legacy Approach',
      badge: flat.leftBadge || (flat.winner === 'left' ? 'WINNER' : 'OPTION A'),
      accent: '#F43F5E',
      points: flat.leftPoints || ['Manual keyframes', 'Slow iteration', 'Static layouts'],
    },
    right: {
      title: flat.rightLabel ?? flat.rightTitle ?? 'eMotion Grammar',
      badge: flat.rightBadge || (flat.winner === 'right' ? 'WINNER' : 'OPTION B'),
      accent: defaultRightAccent,
      points: flat.rightPoints || ['Audio-first timing', 'Spring physics', '8 cinema archetypes'],
    },
    vsLabel: flat.vsLabel || 'VS',
  };
};

export const VsSplitScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  fps,
  isPortrait,
  accentColor,
  secondaryColor,
}) => {
  const {left, right, vsLabel} = normalizeVsData(scene.vsData, accentColor, secondaryColor);

  const leftSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 15, stiffness: 140, mass: 0.85},
  });
  const rightSpring = spring({
    frame: Math.max(0, sceneFrame - 4),
    fps,
    config: {damping: 15, stiffness: 140, mass: 0.85},
  });
  const vsSpring = spring({
    frame: Math.max(0, sceneFrame - 7),
    fps,
    config: {damping: 10, stiffness: 220, mass: 0.7},
  });

  const renderSide = (side: VsSideSpec, sSpring: number, dir: -1 | 1) => {
    const color = side.accent || accentColor;
    const points = (side.points || []).slice(0, 4);
    const offset = interpolate(sSpring, [0, 1], [dir * 60, 0]);
    return (
      <div
        style={{
          flex: 1,
          width: isPortrait ? '100%' : undefined,
          padding: isPortrait ? '24px 26px' : '32px 34px',
          borderRadius: 28,
          background: 'rgba(15, 23, 42, 0.8)',
          border: `2px solid ${color}77`,
          boxShadow: `0 20px 56px rgba(2, 6, 23, 0.6), 0 0 32px ${color}22`,
          transform: isPortrait ? `translateY(${offset}px)` : `translateX(${offset}px)`,
          opacity: sSpring,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12}}>
          <span
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: `${color}26`,
              border: `1px solid ${color}88`,
              color,
              fontSize: 15,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
            }}
          >
            {side.badge || 'OPTION'}
          </span>
          {side.metric ? (
            <span style={{fontSize: 22, fontWeight: 900, color: '#F8FAFC'}}>{side.metric}</span>
          ) : null}
        </div>

        <h3
          style={{
            margin: 0,
            fontSize: isPortrait ? 34 : 38,
            fontWeight: 900,
            color: '#F8FAFC',
            letterSpacing: '-0.02em',
          }}
        >
          {side.title}
        </h3>

        <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
          {points.map((pt, idx) => {
            const itemSpring = spring({
              frame: Math.max(0, sceneFrame - 10 - idx * 4),
              fps,
              config: {damping: 16, stiffness: 150, mass: 0.75},
            });
            return (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 14px',
                  borderRadius: 14,
                  background: 'rgba(30, 41, 59, 0.66)',
                  border: '1px solid rgba(148, 163, 184, 0.16)',
                  opacity: itemSpring,
                  transform: `translateY(${interpolate(itemSpring, [0, 1], [14, 0])}px)`,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    flexShrink: 0,
                    backgroundColor: color,
                    boxShadow: `0 0 10px ${color}`,
                  }}
                />
                <span style={{fontSize: isPortrait ? 22 : 22, fontWeight: 600, color: '#E2E8F0'}}>
                  {pt}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isPortrait ? '168px 50px 330px' : '120px 80px 180px',
        gap: isPortrait ? 18 : 26,
      }}
    >
      <h2
        style={{
          margin: 0,
          fontSize: isPortrait ? 42 : 46,
          fontWeight: 900,
          color: '#F8FAFC',
          textAlign: 'center',
          letterSpacing: '-0.02em',
        }}
      >
        {scene.title || `${left.title} vs ${right.title}`}
      </h2>

      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: isPortrait ? 920 : 1520,
          display: 'flex',
          flexDirection: isPortrait ? 'column' : 'row',
          alignItems: 'stretch',
          justifyContent: 'center',
          gap: isPortrait ? 18 : 34,
        }}
      >
        {renderSide(left, leftSpring, -1)}

        {/* Animated VS Badge */}
        <div
          style={{
            alignSelf: 'center',
            flexShrink: 0,
            width: isPortrait ? 80 : 94,
            height: isPortrait ? 80 : 94,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: `linear-gradient(135deg, ${left.accent || '#F43F5E'}, ${right.accent || accentColor})`,
            border: '4px solid #090E1A',
            boxShadow: `0 0 36px ${accentColor}66`,
            color: '#FFFFFF',
            fontSize: isPortrait ? 28 : 32,
            fontWeight: 950,
            letterSpacing: '0.04em',
            transform: `scale(${interpolate(vsSpring, [0, 1], [0.2, 1])}) rotate(${interpolate(vsSpring, [0, 1], [-28, 0])}deg)`,
            zIndex: 4,
          }}
        >
          {vsLabel}
        </div>

        {renderSide(right, rightSpring, 1)}
      </div>
    </div>
  );
};
