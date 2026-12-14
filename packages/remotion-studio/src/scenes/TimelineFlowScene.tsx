import React from 'react';
import {interpolate, spring} from 'remotion';
import type {TimelineStepSpec} from '../types';
import type {SceneComponentProps} from './sceneTypes';

interface NormalizedStep {
  title: string;
  detail?: string;
  time?: string;
}

const DEFAULT_STEPS: NormalizedStep[] = [
  {title: 'Hook', detail: 'Grab attention in 3s', time: '00:00'},
  {title: 'Voice + Lip-Sync', detail: 'Offline WAV + visemes', time: '00:04'},
  {title: 'Cinema Render', detail: 'Spring motion & VFX', time: '00:12'},
  {title: 'Visual QA', detail: 'LUFS & frame verified', time: '00:24'},
];

const normalizeSteps = (steps?: TimelineStepSpec[]): NormalizedStep[] => {
  if (!Array.isArray(steps) || steps.length === 0) {
    return DEFAULT_STEPS;
  }
  return steps.slice(0, 5).map((s, idx) => {
    if (typeof s === 'string') {
      return {title: s, time: `0${idx + 1}`};
    }
    return {
      title: s.title || s.label || `Step ${idx + 1}`,
      detail: s.detail || s.description,
      time: s.time || s.step || `0${idx + 1}`,
    };
  });
};

export const TimelineFlowScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  fps,
  isPortrait,
  accentColor,
  secondaryColor,
}) => {
  const steps = normalizeSteps(scene.timelineSteps);
  const headerSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 16, stiffness: 140, mass: 0.8},
  });

  const beamProgress = interpolate(sceneFrame, [6, 12 + steps.length * 9], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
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
        padding: isPortrait ? '168px 54px 330px' : '118px 80px 180px',
        gap: isPortrait ? 26 : 44,
      }}
    >
      <div style={{textAlign: 'center', opacity: headerSpring}}>
        <div
          style={{
            fontSize: 16,
            fontWeight: 800,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: accentColor,
            marginBottom: 8,
          }}
        >
          {scene.badge || 'STEP-BY-STEP FLOW'}
        </div>
        <h2
          style={{
            margin: 0,
            fontSize: isPortrait ? 44 : 50,
            fontWeight: 900,
            color: '#F8FAFC',
            letterSpacing: '-0.02em',
          }}
        >
          {scene.title || 'How It Unfolds'}
        </h2>
      </div>

      {/* Flow Container */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: isPortrait ? 860 : 1540,
          display: 'flex',
          flexDirection: isPortrait ? 'column' : 'row',
          alignItems: isPortrait ? 'stretch' : 'flex-start',
          justifyContent: 'space-between',
          gap: isPortrait ? 20 : 22,
        }}
      >
        {/* Connecting Track & Traveling Progress Beam */}
        {isPortrait ? (
          <div
            style={{
              position: 'absolute',
              left: 35,
              top: 34,
              bottom: 34,
              width: 6,
              borderRadius: 999,
              background: 'rgba(148, 163, 184, 0.22)',
              zIndex: 0,
            }}
          >
            <div
              style={{
                width: '100%',
                height: `${beamProgress * 100}%`,
                borderRadius: 999,
                background: `linear-gradient(180deg, ${accentColor}, ${secondaryColor})`,
                boxShadow: `0 0 18px ${accentColor}`,
              }}
            />
          </div>
        ) : (
          <div
            style={{
              position: 'absolute',
              top: 36,
              left: 80,
              right: 80,
              height: 6,
              borderRadius: 999,
              background: 'rgba(148, 163, 184, 0.22)',
              zIndex: 0,
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${beamProgress * 100}%`,
                borderRadius: 999,
                background: `linear-gradient(90deg, ${accentColor}, ${secondaryColor})`,
                boxShadow: `0 0 22px ${accentColor}`,
              }}
            />
          </div>
        )}

        {steps.map((step, idx) => {
          const threshold = steps.length <= 1 ? 0 : idx / (steps.length - 1);
          const isReached = beamProgress >= threshold * 0.92;
          const nodeSpring = spring({
            frame: Math.max(0, sceneFrame - idx * 8),
            fps,
            config: {damping: 13, stiffness: 170, mass: 0.75},
          });

          return (
            <div
              key={`${step.title}-${idx}`}
              style={{
                position: 'relative',
                zIndex: 2,
                flex: 1,
                display: 'flex',
                flexDirection: isPortrait ? 'row' : 'column',
                alignItems: isPortrait ? 'center' : 'center',
                gap: isPortrait ? 20 : 18,
                opacity: nodeSpring,
                transform: `scale(${interpolate(nodeSpring, [0, 1], [0.85, 1])})`,
              }}
            >
              {/* Node Circle */}
              <div
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: '50%',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: isReached
                    ? `linear-gradient(135deg, ${accentColor}, ${secondaryColor})`
                    : '#0F172A',
                  border: `3px solid ${isReached ? '#F8FAFC' : 'rgba(148, 163, 184, 0.35)'}`,
                  boxShadow: isReached ? `0 0 28px ${accentColor}88` : 'none',
                  color: isReached ? '#020617' : '#94A3B8',
                  fontSize: 22,
                  fontWeight: 950,
                }}
              >
                {idx + 1}
              </div>

              {/* Step Card */}
              <div
                style={{
                  flex: 1,
                  width: isPortrait ? 'auto' : '100%',
                  padding: isPortrait ? '16px 20px' : '20px 18px',
                  borderRadius: 22,
                  background: isReached ? 'rgba(15, 23, 42, 0.88)' : 'rgba(15, 23, 42, 0.56)',
                  border: `1.5px solid ${isReached ? accentColor : 'rgba(148, 163, 184, 0.22)'}`,
                  boxShadow: isReached ? `0 16px 40px rgba(2, 6, 23, 0.55)` : 'none',
                  textAlign: isPortrait ? 'left' : 'center',
                }}
              >
                {step.time ? (
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      color: accentColor,
                      textTransform: 'uppercase',
                      marginBottom: 4,
                    }}
                  >
                    {step.time}
                  </div>
                ) : null}
                <div
                  style={{
                    fontSize: isPortrait ? 25 : 24,
                    fontWeight: 850,
                    color: '#F8FAFC',
                    lineHeight: 1.2,
                  }}
                >
                  {step.title}
                </div>
                {step.detail ? (
                  <div
                    style={{
                      marginTop: 6,
                      fontSize: isPortrait ? 19 : 18,
                      color: '#CBD5E1',
                      lineHeight: 1.35,
                      fontWeight: 500,
                    }}
                  >
                    {step.detail}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
