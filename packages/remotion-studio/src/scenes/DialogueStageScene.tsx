import React from 'react';
import {interpolate, spring} from 'remotion';
import {CharacterAvatar} from '../CharacterAvatar';
import type {VisemeFrame} from '../types';
import type {SceneComponentProps} from './sceneTypes';

const MUTED_VISEMES: VisemeFrame[] = [{frame: 0, viseme: 'X', mouthOpen: 0.06}];

const pickSecondaryCharacter = (primary: string, explicit?: string): string => {
  if (explicit) {
    return explicit;
  }
  const p = primary.toLowerCase();
  if (p === 'nova') return 'chalk';
  if (p === 'chalk') return 'bit';
  return 'nova';
};

export const DialogueStageScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  fps,
  isPortrait,
  accentColor,
  secondaryColor,
  emotion,
  character,
  speaker,
  activeCueSpeaker,
  visemes,
}) => {
  const primaryChar = scene.character || character || 'nova';
  const secondaryChar = pickSecondaryCharacter(primaryChar, scene.secondaryCharacter);

  const primaryLabel = scene.speaker || speaker || primaryChar.toUpperCase();
  const secondaryLabel = scene.secondarySpeaker || secondaryChar.toUpperCase();

  const currentSpeaker = (activeCueSpeaker || scene.speaker || '').toLowerCase();
  const isSecondaryActive =
    Boolean(scene.secondarySpeaker) &&
    currentSpeaker === String(scene.secondarySpeaker).toLowerCase();
  const isPrimaryActive = !isSecondaryActive;

  const leftEntrance = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 15, stiffness: 130, mass: 0.85},
  });
  const rightEntrance = spring({
    frame: Math.max(0, sceneFrame - 4),
    fps,
    config: {damping: 15, stiffness: 130, mass: 0.85},
  });

  const t = sceneFrame / Math.max(fps, 1);

  const renderSpeakerCard = (opts: {
    charName: string;
    label: string;
    isActive: boolean;
    color: string;
    entrance: number;
    side: 'left' | 'right';
  }) => {
    const scaleFactor = opts.isActive ? (isPortrait ? 0.94 : 1.03) : isPortrait ? 0.82 : 0.88;
    const xOffset =
      opts.side === 'left'
        ? interpolate(opts.entrance, [0, 1], [-40, 0])
        : interpolate(opts.entrance, [0, 1], [40, 0]);

    return (
      <div
        style={{
          flex: isPortrait ? '0 0 auto' : 1,
          width: isPortrait ? '100%' : undefined,
          maxWidth: isPortrait ? 760 : 560,
          display: 'flex',
          flexDirection: isPortrait ? 'row' : 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: isPortrait ? 24 : 14,
          padding: isPortrait ? '18px 26px' : '26px 28px',
          borderRadius: 30,
          background: opts.isActive ? 'rgba(15, 23, 42, 0.84)' : 'rgba(15, 23, 42, 0.46)',
          border: opts.isActive
            ? `2.5px solid ${opts.color}`
            : '1.5px solid rgba(148, 163, 184, 0.22)',
          boxShadow: opts.isActive
            ? `0 22px 60px rgba(2, 6, 23, 0.72), 0 0 38px ${opts.color}38`
            : '0 10px 28px rgba(2, 6, 23, 0.35)',
          opacity: opts.entrance * (opts.isActive ? 1 : 0.62),
          filter: opts.isActive ? 'none' : 'saturate(0.65) brightness(0.84)',
          transform: `translateX(${xOffset}px) scale(${opts.isActive ? 1.02 : 0.94})`,
        }}
      >
        <CharacterAvatar
          character={opts.charName}
          emotion={opts.isActive ? emotion : 'neutral'}
          visemes={opts.isActive ? visemes : MUTED_VISEMES}
          accentColor={opts.color}
          scale={scaleFactor}
        />

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: isPortrait ? 'flex-start' : 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '7px 16px',
              borderRadius: 999,
              background: opts.isActive ? `${opts.color}28` : 'rgba(30, 41, 59, 0.7)',
              border: `1.5px solid ${opts.isActive ? opts.color : 'rgba(148, 163, 184, 0.3)'}`,
              color: '#F8FAFC',
              fontSize: isPortrait ? 20 : 18,
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: '50%',
                backgroundColor: opts.isActive ? opts.color : '#64748B',
                boxShadow: opts.isActive ? `0 0 10px ${opts.color}` : 'none',
              }}
            />
            {opts.label}
          </div>

          {/* Active audio equalizer bars */}
          <div style={{display: 'flex', alignItems: 'center', gap: 5, height: 22}}>
            {[0, 1, 2, 3, 4].map((bar) => {
              const h = opts.isActive
                ? 6 + Math.abs(Math.sin(t * 9.5 + bar * 1.15)) * 16
                : 4;
              return (
                <div
                  key={bar}
                  style={{
                    width: 5,
                    height: h,
                    borderRadius: 999,
                    backgroundColor: opts.isActive ? opts.color : '#475569',
                  }}
                />
              );
            })}
          </div>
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
        padding: isPortrait ? '168px 54px 330px' : '120px 80px 180px',
        gap: isPortrait ? 22 : 28,
      }}
    >
      {/* Scene Topic Header */}
      <div
        style={{
          textAlign: 'center',
          maxWidth: isPortrait ? 900 : 1200,
          opacity: leftEntrance,
        }}
      >
        <h2
          style={{
            margin: 0,
            fontSize: isPortrait ? 44 : 46,
            fontWeight: 900,
            letterSpacing: '-0.02em',
            color: '#F8FAFC',
            textShadow: '0 6px 20px rgba(0,0,0,0.55)',
          }}
        >
          {scene.title || 'Two Perspectives'}
        </h2>
        {scene.subtitle ? (
          <p
            style={{
              margin: '6px 0 0',
              fontSize: isPortrait ? 24 : 22,
              color: '#CBD5E1',
              fontWeight: 500,
            }}
          >
            {scene.subtitle}
          </p>
        ) : null}
      </div>

      {/* Dual Stage */}
      <div
        style={{
          width: '100%',
          maxWidth: isPortrait ? 880 : 1440,
          display: 'flex',
          flexDirection: isPortrait ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: isPortrait ? 22 : 42,
        }}
      >
        {renderSpeakerCard({
          charName: primaryChar,
          label: primaryLabel,
          isActive: isPrimaryActive,
          color: accentColor,
          entrance: leftEntrance,
          side: 'left',
        })}
        {renderSpeakerCard({
          charName: secondaryChar,
          label: secondaryLabel,
          isActive: isSecondaryActive,
          color: secondaryColor,
          entrance: rightEntrance,
          side: 'right',
        })}
      </div>
    </div>
  );
};
