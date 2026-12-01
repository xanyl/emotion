import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import type {CharacterId, EmotionName, VisemeFrame, VisemeTrack} from './types';

interface CharacterAvatarProps {
  character?: CharacterId | string;
  emotion?: EmotionName | string;
  visemes?: VisemeFrame[] | VisemeTrack;
  accentColor?: string;
  scale?: number;
}

interface EmotionPose {
  leftBrowAngle: number;
  rightBrowAngle: number;
  browLift: number;
  eyeScaleY: number;
  pupilOffsetY: number;
  pupilOffsetX: number;
  headTilt: number;
  bounceAmp: number;
  auraColor: string;
}

const EMOTION_POSES: Record<string, EmotionPose> = {
  neutral: {
    leftBrowAngle: 0,
    rightBrowAngle: 0,
    browLift: 0,
    eyeScaleY: 1,
    pupilOffsetY: 0,
    pupilOffsetX: 0,
    headTilt: 0,
    bounceAmp: 3,
    auraColor: '#38BDF8',
  },
  happy: {
    leftBrowAngle: -6,
    rightBrowAngle: 6,
    browLift: -4,
    eyeScaleY: 0.92,
    pupilOffsetY: -1,
    pupilOffsetX: 0,
    headTilt: 2,
    bounceAmp: 5,
    auraColor: '#22C55E',
  },
  excited: {
    leftBrowAngle: -10,
    rightBrowAngle: 10,
    browLift: -8,
    eyeScaleY: 1.15,
    pupilOffsetY: -2,
    pupilOffsetX: 0,
    headTilt: 3,
    bounceAmp: 8,
    auraColor: '#38BDF8',
  },
  warm: {
    leftBrowAngle: -5,
    rightBrowAngle: 5,
    browLift: -3,
    eyeScaleY: 0.94,
    pupilOffsetY: 0,
    pupilOffsetX: 0,
    headTilt: 3,
    bounceAmp: 4,
    auraColor: '#FB923C',
  },
  curious: {
    leftBrowAngle: -9,
    rightBrowAngle: 3,
    browLift: -6,
    eyeScaleY: 1.08,
    pupilOffsetY: -2,
    pupilOffsetX: 3,
    headTilt: 6,
    bounceAmp: 4.5,
    auraColor: '#2DD4BF',
  },
  dramatic: {
    leftBrowAngle: 12,
    rightBrowAngle: -12,
    browLift: 2,
    eyeScaleY: 1.1,
    pupilOffsetY: 0,
    pupilOffsetX: 0,
    headTilt: -3,
    bounceAmp: 5,
    auraColor: '#E11D48',
  },
  whisper: {
    leftBrowAngle: -4,
    rightBrowAngle: 4,
    browLift: -2,
    eyeScaleY: 0.86,
    pupilOffsetY: 1,
    pupilOffsetX: 2,
    headTilt: 4,
    bounceAmp: 2,
    auraColor: '#94A3B8',
  },
  sad: {
    leftBrowAngle: 12,
    rightBrowAngle: -12,
    browLift: 3,
    eyeScaleY: 0.78,
    pupilOffsetY: 3,
    pupilOffsetX: 0,
    headTilt: -4,
    bounceAmp: 2,
    auraColor: '#60A5FA',
  },
  angry: {
    leftBrowAngle: 16,
    rightBrowAngle: -16,
    browLift: 5,
    eyeScaleY: 0.82,
    pupilOffsetY: 0,
    pupilOffsetX: 0,
    headTilt: -2,
    bounceAmp: 4,
    auraColor: '#F43F5E',
  },
  surprised: {
    leftBrowAngle: -12,
    rightBrowAngle: 12,
    browLift: -11,
    eyeScaleY: 1.28,
    pupilOffsetY: 0,
    pupilOffsetX: 0,
    headTilt: 1,
    bounceAmp: 6,
    auraColor: '#FACC15',
  },
  thinking: {
    leftBrowAngle: -5,
    rightBrowAngle: 8,
    browLift: -3,
    eyeScaleY: 0.88,
    pupilOffsetY: -3,
    pupilOffsetX: 4,
    headTilt: 5,
    bounceAmp: 2.5,
    auraColor: '#A855F7',
  },
  skeptical: {
    leftBrowAngle: 10,
    rightBrowAngle: -8,
    browLift: -2,
    eyeScaleY: 0.75,
    pupilOffsetY: 0,
    pupilOffsetX: 3,
    headTilt: -3,
    bounceAmp: 2,
    auraColor: '#FB923C',
  },
  worried: {
    leftBrowAngle: 13,
    rightBrowAngle: -13,
    browLift: -2,
    eyeScaleY: 1.05,
    pupilOffsetY: 2,
    pupilOffsetX: -2,
    headTilt: -3,
    bounceAmp: 3,
    auraColor: '#F59E0B',
  },
};

const PALETTES: Record<string, {skin: string; hair: string; outfit: string; stroke: string}> = {
  nova: {
    skin: '#FDE2C8',
    hair: '#1E293B',
    outfit: '#0EA5E9',
    stroke: '#0F172A',
  },
  chalk: {
    skin: '#F8FAFC',
    hair: '#334155',
    outfit: '#8B5CF6',
    stroke: '#E2E8F0',
  },
  bit: {
    skin: '#CBD5E1',
    hair: '#0F172A',
    outfit: '#10B981',
    stroke: '#38BDF8',
  },
};

const DEMO_VISEMES = ['X', 'A', 'D', 'B', 'C', 'F', 'E', 'H', 'D', 'G', 'B', 'X'];

const resolveVisemeAtFrame = (
  visemes: VisemeFrame[] | VisemeTrack | undefined,
  frame: number,
  fps: number,
): {viseme: string; mouthOpen: number} => {
  const list: VisemeFrame[] = Array.isArray(visemes)
    ? visemes
    : visemes?.frames || visemes?.visemes || [];

  if (list.length === 0) {
    // Deterministic fallback demo cadence so lip-sync is alive even without external JSON
    const step = Math.floor(frame / Math.max(2, Math.round(fps / 9)));
    const viseme = DEMO_VISEMES[step % DEMO_VISEMES.length];
    const mouthOpen = viseme === 'X' || viseme === 'A' ? 0.1 : 0.65;
    return {viseme, mouthOpen};
  }

  const trackFps = (!Array.isArray(visemes) && visemes?.fps) || fps;
  const targetTime = frame / Math.max(fps, 1);
  const targetTrackFrame = Math.round(targetTime * trackFps);

  // Direct frame match or nearest time entry
  const direct = list[targetTrackFrame];
  if (direct) {
    return {
      viseme: String(direct.viseme || 'X').toUpperCase(),
      mouthOpen: typeof direct.mouthOpen === 'number' ? direct.mouthOpen : direct.viseme === 'X' ? 0.05 : 0.6,
    };
  }

  let best = list[0];
  let bestDist = Infinity;
  for (const item of list) {
    const t = typeof item.time === 'number' ? item.time : (item.frame ?? 0) / Math.max(trackFps, 1);
    const dist = Math.abs(t - targetTime);
    if (dist < bestDist) {
      bestDist = dist;
      best = item;
    }
  }
  return {
    viseme: String(best?.viseme || 'X').toUpperCase(),
    mouthOpen: typeof best?.mouthOpen === 'number' ? best.mouthOpen : 0.45,
  };
};

const renderPrestonBlairMouth = (viseme: string, mouthOpen: number, strokeColor: string) => {
  const open = Math.max(0.08, Math.min(1, mouthOpen));
  switch (viseme) {
    case 'A':
      return (
        <g>
          <path d="M 118 164 Q 140 168 162 164" fill="none" stroke={strokeColor} strokeWidth={4.5} strokeLinecap="round" />
        </g>
      );
    case 'B':
      return (
        <g>
          <rect x={116} y={156} width={48} height={14} rx={7} fill="#FFFFFF" stroke={strokeColor} strokeWidth={3.5} />
          <line x1={118} y1={163} x2={162} y2={163} stroke="#CBD5E1" strokeWidth={1.8} />
        </g>
      );
    case 'C':
      return (
        <g>
          <path
            d={`M 116 158 Q 140 ${154 - 4 * open} 164 158 Q 160 ${172 + 10 * open} 140 ${174 + 10 * open} Q 120 ${172 + 10 * open} 116 158 Z`}
            fill="#7F1D1D"
            stroke={strokeColor}
            strokeWidth={3.5}
          />
          <rect x={123} y={157} width={34} height={5} rx={2} fill="#FFFFFF" />
        </g>
      );
    case 'D': {
      const drop = 18 + open * 16;
      return (
        <g>
          <path
            d={`M 114 156 Q 140 151 166 156 Q 165 ${160 + drop} 140 ${162 + drop} Q 115 ${160 + drop} 114 156 Z`}
            fill="#681414"
            stroke={strokeColor}
            strokeWidth={3.8}
          />
          <path d="M 122 156 Q 140 153 158 156 L 156 163 Q 140 164 124 163 Z" fill="#FFFFFF" />
          <ellipse cx={140} cy={157 + drop * 0.72} rx={14} ry={6} fill="#FB7185" />
        </g>
      );
    }
    case 'E':
      return (
        <g>
          <ellipse
            cx={140}
            cy={165}
            rx={17}
            ry={10 + open * 6}
            fill="#7F1D1D"
            stroke={strokeColor}
            strokeWidth={3.5}
          />
          <ellipse cx={140} cy={170 + open * 3} rx={9} ry={4} fill="#FB7185" />
        </g>
      );
    case 'F':
      return (
        <g>
          <path d="M 118 160 Q 140 165 162 160" fill="none" stroke={strokeColor} strokeWidth={4} strokeLinecap="round" />
          <rect x={125} y={157} width={30} height={6} rx={2} fill="#FFFFFF" stroke={strokeColor} strokeWidth={1.8} />
        </g>
      );
    case 'G':
      return (
        <g>
          <path
            d={`M 117 159 Q 140 154 163 159 Q 160 ${172 + open * 8} 140 ${173 + open * 8} Q 120 ${172 + open * 8} 117 159 Z`}
            fill="#7F1D1D"
            stroke={strokeColor}
            strokeWidth={3.5}
          />
          <path d="M 126 164 Q 140 156 154 164" fill="none" stroke="#FB7185" strokeWidth={5} strokeLinecap="round" />
        </g>
      );
    case 'H':
      return (
        <g>
          <circle
            cx={140}
            cy={165}
            r={8 + open * 4}
            fill="#681414"
            stroke={strokeColor}
            strokeWidth={3.8}
          />
        </g>
      );
    case 'X':
    default:
      return (
        <g>
          <path d="M 122 163 Q 140 169 158 163" fill="none" stroke={strokeColor} strokeWidth={4} strokeLinecap="round" />
        </g>
      );
  }
};

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  character = 'nova',
  emotion = 'excited',
  visemes,
  accentColor,
  scale = 1,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const charKey = String(character).toLowerCase();
  const palette = PALETTES[charKey] || PALETTES.nova;
  const pose = EMOTION_POSES[String(emotion).toLowerCase()] || EMOTION_POSES.neutral;
  const glow = accentColor || pose.auraColor;

  const entrance = spring({
    frame,
    fps,
    config: {damping: 14, stiffness: 120, mass: 0.9},
  });

  const t = frame / Math.max(fps, 1);
  const bobY = Math.sin(t * Math.PI * 2.1) * pose.bounceAmp;
  const tilt = pose.headTilt + Math.sin(t * Math.PI * 1.1) * 1.4;

  // Natural blink cycle every ~3.2s
  const blinkPhase = (t % 3.2) / 3.2;
  const isBlink = blinkPhase > 0.93;
  const blinkFactor = isBlink
    ? interpolate(blinkPhase, [0.93, 0.965, 1.0], [1, 0.08, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 1;

  const {viseme, mouthOpen} = resolveVisemeAtFrame(visemes, frame, fps);
  const eyeScaleY = pose.eyeScaleY * blinkFactor;

  return (
    <div
      style={{
        transform: `scale(${scale * (0.85 + 0.15 * entrance)}) translateY(${bobY}px)`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg
        width={280}
        height={300}
        viewBox="0 0 280 300"
        style={{
          overflow: 'visible',
          filter: `drop-shadow(0 18px 34px rgba(2, 6, 23, 0.55))`,
        }}
      >
        {/* Expressive Aura Halo */}
        <circle
          cx={140}
          cy={142}
          r={118 + Math.sin(t * 4) * 3}
          fill={glow}
          fillOpacity={0.14}
          stroke={glow}
          strokeOpacity={0.55}
          strokeWidth={2.5}
          strokeDasharray={charKey === 'chalk' ? '8 6' : undefined}
        />

        {/* Shoulders / Torso */}
        <path
          d="M 62 288 C 66 226, 98 212, 140 212 C 182 212, 214 226, 218 288 Z"
          fill={palette.outfit}
          stroke={palette.stroke}
          strokeWidth={4}
        />
        <path
          d="M 122 212 L 140 238 L 158 212"
          fill="none"
          stroke="#F8FAFC"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Neck */}
        <rect
          x={124}
          y={184}
          width={32}
          height={34}
          rx={12}
          fill={palette.skin}
          stroke={palette.stroke}
          strokeWidth={3.5}
        />

        {/* Head Group */}
        <g transform={`translate(140 132) rotate(${tilt}) translate(-140 -132)`}>
          {/* Antenna for 'bit' character */}
          {charKey === 'bit' && (
            <g>
              <line x1={140} y1={52} x2={140} y2={26} stroke={glow} strokeWidth={4} />
              <circle cx={140} cy={22} r={8} fill={glow} />
            </g>
          )}

          {/* Ears */}
          <circle cx={72} cy={136} r={14} fill={palette.skin} stroke={palette.stroke} strokeWidth={3.5} />
          <circle cx={208} cy={136} r={14} fill={palette.skin} stroke={palette.stroke} strokeWidth={3.5} />

          {/* Head Shape */}
          <rect
            x={76}
            y={56}
            width={128}
            height={138}
            rx={charKey === 'bit' ? 28 : 58}
            fill={palette.skin}
            stroke={palette.stroke}
            strokeWidth={4}
          />

          {/* Hair / Top Crown */}
          {charKey !== 'bit' && (
            <path
              d="M 74 114 C 72 60, 108 38, 144 40 C 186 42, 210 68, 206 114 C 194 84, 166 76, 140 78 C 110 80, 86 90, 74 114 Z"
              fill={palette.hair}
              stroke={palette.stroke}
              strokeWidth={3.5}
            />
          )}

          {/* Cheek Blush / Tech Accent */}
          <ellipse cx={98} cy={148} rx={10} ry={5} fill={glow} fillOpacity={0.28} />
          <ellipse cx={182} cy={148} rx={10} ry={5} fill={glow} fillOpacity={0.28} />

          {/* Left Eye */}
          <g transform={`translate(112, 122) scale(1, ${eyeScaleY})`}>
            <ellipse cx={0} cy={0} rx={14} ry={15} fill="#FFFFFF" stroke={palette.stroke} strokeWidth={3} />
            <circle cx={pose.pupilOffsetX} cy={pose.pupilOffsetY} r={7.5} fill="#0F172A" />
            <circle cx={pose.pupilOffsetX + 2.5} cy={pose.pupilOffsetY - 2.5} r={2.6} fill="#FFFFFF" />
          </g>

          {/* Right Eye */}
          <g transform={`translate(168, 122) scale(1, ${eyeScaleY})`}>
            <ellipse cx={0} cy={0} rx={14} ry={15} fill="#FFFFFF" stroke={palette.stroke} strokeWidth={3} />
            <circle cx={pose.pupilOffsetX} cy={pose.pupilOffsetY} r={7.5} fill="#0F172A" />
            <circle cx={pose.pupilOffsetX + 2.5} cy={pose.pupilOffsetY - 2.5} r={2.6} fill="#FFFFFF" />
          </g>

          {/* Eyebrows */}
          <g transform={`translate(112, ${98 + pose.browLift}) rotate(${pose.leftBrowAngle})`}>
            <path d="M -16 0 Q 0 -4 16 0" fill="none" stroke={palette.stroke} strokeWidth={5} strokeLinecap="round" />
          </g>
          <g transform={`translate(168, ${98 + pose.browLift}) rotate(${pose.rightBrowAngle})`}>
            <path d="M -16 0 Q 0 -4 16 0" fill="none" stroke={palette.stroke} strokeWidth={5} strokeLinecap="round" />
          </g>

          {/* Nose */}
          <path d="M 140 128 L 136 142 L 143 143" fill="none" stroke={palette.stroke} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />

          {/* Preston Blair Lip-Sync Mouth */}
          {renderPrestonBlairMouth(viseme, mouthOpen, palette.stroke)}
        </g>
      </svg>

      {/* Active Viseme Telemetry Pill */}
      <div
        style={{
          marginTop: 6,
          padding: '4px 12px',
          borderRadius: 999,
          background: 'rgba(15, 23, 42, 0.72)',
          border: `1px solid ${glow}66`,
          color: '#E2E8F0',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        {charKey.toUpperCase()} · VISEME {viseme}
      </div>
    </div>
  );
};
