import React, {useMemo} from 'react';
import {interpolate, spring} from 'remotion';
import type {
  AxisLabelsSpec,
  DerivationStepSpec,
  MathCurveType,
  MathVariableSpec,
} from '../types';
import {ensureContrastOnDark, pickBadgeTextColor} from './colorUtils';
import type {SceneComponentProps} from './sceneTypes';

interface CurvePreset {
  type: MathCurveType;
  formula: string;
  label: string;
  variables: MathVariableSpec[];
  steps: string[];
  hasAsymptote?: boolean;
}

const CURVE_PRESETS: Record<MathCurveType, CurvePreset> = {
  exponential: {
    type: 'exponential',
    formula: 'f(t) = N₀ · e^(k·t)',
    label: 'EXPONENTIAL GROWTH',
    variables: [
      {symbol: 'N₀', label: 'Initial state', highlight: false},
      {symbol: 'k', label: 'Growth rate', highlight: true},
      {symbol: 't', label: 'Elapsed time', highlight: false},
    ],
    steps: [
      'Rate of change stays proportional to current value',
      'Small changes in k compound sharply over time',
      'Slope steepens without upper bound',
    ],
  },
  logarithm: {
    type: 'logarithm',
    formula: 'f(x) = a · ln(x + 1) + b',
    label: 'LOGARITHMIC SCALING',
    variables: [
      {symbol: 'a', label: 'Scale factor', highlight: true},
      {symbol: 'x', label: 'Input magnitude', highlight: false},
      {symbol: 'b', label: 'Baseline offset', highlight: false},
    ],
    steps: [
      'Rapid early gains for small inputs',
      'Diminishing marginal slope as x grows large',
      'Compresses orders of magnitude cleanly',
    ],
  },
  sine: {
    type: 'sine',
    formula: 'y(t) = A · sin(ωt + φ)',
    label: 'HARMONIC WAVE',
    variables: [
      {symbol: 'A', label: 'Peak amplitude', highlight: true},
      {symbol: 'ω', label: 'Angular frequency', highlight: false},
      {symbol: 'φ', label: 'Phase shift', highlight: false},
    ],
    steps: [
      'Oscillates smoothly between +A and −A bounds',
      'Period T = 2π / ω sets cycle length',
      'Zero crossings mark peak velocity',
    ],
  },
  parabola: {
    type: 'parabola',
    formula: 'f(x) = a(x − h)² + k',
    label: 'QUADRATIC CURVE',
    variables: [
      {symbol: 'a', label: 'Curvature', highlight: true},
      {symbol: 'h, k', label: 'Vertex coordinates', highlight: false},
      {symbol: 'x', label: 'Horizontal input', highlight: false},
    ],
    steps: [
      'Symmetric around the vertical axis x = h',
      'Derivative vanishes cleanly at the vertex',
      'Quadratic scaling doubles slope linearly',
    ],
  },
  logistic: {
    type: 'logistic',
    formula: 'P(t) = L / (1 + e^(−k(t − t₀)))',
    label: 'LOGISTIC S-CURVE',
    variables: [
      {symbol: 'L', label: 'Carrying capacity', highlight: true},
      {symbol: 'k', label: 'Steepness', highlight: false},
      {symbol: 't₀', label: 'Inflection midpoint', highlight: false},
    ],
    steps: [
      'Begins near exponential growth for t < t₀',
      'Peak growth rate hits at inflection point t₀',
      'Saturates smoothly toward upper asymptote L',
    ],
    hasAsymptote: true,
  },
};

const VALID_CURVES = new Set<MathCurveType>([
  'exponential',
  'logarithm',
  'sine',
  'parabola',
  'logistic',
]);

const inferCurveType = (
  rawCurve?: string,
  formula?: string,
  text?: string,
): MathCurveType => {
  const clean = String(rawCurve || '')
    .trim()
    .toLowerCase() as MathCurveType;
  if (VALID_CURVES.has(clean)) {
    return clean;
  }
  const combined = `${formula || ''} ${text || ''}`.toLowerCase();
  if (/logistic|sigmoid|1\s*\/\s*\(1\s*\+/.test(combined)) {
    return 'logistic';
  }
  if (/\b(ln|log|entropy|decibel|richter)\b/.test(combined)) {
    return 'logarithm';
  }
  if (/\b(sin|cos|wave|harmonic|oscillat|freq|phase)\b/.test(combined)) {
    return 'sine';
  }
  if (/x\^2|x²|parabola|quadratic|velocity.*²|1\/2\s*g/.test(combined)) {
    return 'parabola';
  }
  return 'exponential';
};

const evalCurveNormalized = (curve: MathCurveType, u: number): number => {
  switch (curve) {
    case 'logarithm':
      return Math.log(1 + 14 * u) / Math.log(15);
    case 'sine':
      return 0.5 + 0.36 * Math.sin(u * Math.PI * 2.4 - 0.35);
    case 'parabola': {
      const shifted = 2 * u - 1;
      return 0.1 + 0.84 * shifted * shifted;
    }
    case 'logistic':
      return 1 / (1 + Math.exp(-8.5 * (u - 0.5)));
    case 'exponential':
    default:
      return (Math.exp(2.75 * u) - 1) / (Math.exp(2.75) - 1);
  }
};

const resolveAxisLabels = (raw?: AxisLabelsSpec): {x: string; y: string} => {
  if (Array.isArray(raw)) {
    return {
      x: String(raw[0] || 'x'),
      y: String(raw[1] || 'f(x)'),
    };
  }
  if (raw && typeof raw === 'object') {
    return {
      x: String(raw.x || 'x'),
      y: String(raw.y || 'f(x)'),
    };
  }
  return {x: 'x', y: 'f(x)'};
};

interface NormalizedStep {
  label: string;
  detail?: string;
}

const normalizeSteps = (
  derivationSteps?: DerivationStepSpec[],
  bullets?: string[],
  fallbackSteps: string[] = [],
  maxItems = 4,
): NormalizedStep[] => {
  if (Array.isArray(derivationSteps) && derivationSteps.length > 0) {
    return derivationSteps.slice(0, maxItems).map((item) => {
      if (typeof item === 'string') {
        return {label: item};
      }
      return {
        label: item.formula || item.title || item.label || 'Step',
        detail: item.detail,
      };
    });
  }
  if (Array.isArray(bullets) && bullets.length > 0) {
    return bullets.slice(0, maxItems).map((b) => ({label: String(b)}));
  }
  return fallbackSteps.slice(0, maxItems).map((s) => ({label: s}));
};

export const ManimMathScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  sceneDurationFrames,
  fps,
  isPortrait,
  accentColor,
  secondaryColor,
}) => {
  const safeAccent = useMemo(() => ensureContrastOnDark(accentColor, 0.38), [accentColor]);
  const safeSecondary = useMemo(
    () => ensureContrastOnDark(secondaryColor, 0.34),
    [secondaryColor],
  );
  const badgeTextOnAccent = useMemo(() => pickBadgeTextColor(safeAccent), [safeAccent]);

  const curveType = inferCurveType(scene.curveType, scene.formula || scene.subtitle, scene.text);
  const preset = CURVE_PRESETS[curveType];
  const formulaText = scene.formula || scene.subtitle || preset.formula;
  const axisLabels = resolveAxisLabels(scene.axisLabels);

  const variables: MathVariableSpec[] = useMemo(() => {
    if (Array.isArray(scene.variables) && scene.variables.length > 0) {
      return scene.variables.slice(0, 5).map((v) => ({
        symbol: String(v.symbol || '?'),
        label: String(v.label || ''),
        highlight: Boolean(v.highlight),
      }));
    }
    return preset.variables;
  }, [scene.variables, preset.variables]);

  const steps = useMemo(
    () =>
      normalizeSteps(
        scene.derivationSteps,
        scene.bullets,
        preset.steps,
        isPortrait ? 3 : 4,
      ),
    [scene.derivationSteps, scene.bullets, preset.steps, isPortrait],
  );

  // Animations
  const headerSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 16, stiffness: 140, mass: 0.8},
  });

  const axisProgress = spring({
    frame: Math.max(0, sceneFrame - 2),
    fps,
    config: {damping: 18, stiffness: 120, mass: 0.85},
  });

  const drawEndFrame = Math.max(36, Math.min(72, Math.round(sceneDurationFrames * 0.68)));
  const curveProgress = interpolate(sceneFrame, [8, drawEndFrame], [0.02, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const formulaSpring = spring({
    frame: Math.max(0, sceneFrame - 4),
    fps,
    config: {damping: 15, stiffness: 145, mass: 0.8},
  });

  // SVG Coordinate Geometry
  const svgW = isPortrait ? 920 : 880;
  const svgH = isPortrait ? 380 : 540;
  const padL = 56;
  const padR = 44;
  const padT = 46;
  const padB = 58;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const {pathD, areaD, totalLength, dotPoint, samples} = useMemo(() => {
    const count = 96;
    const pts: Array<{x: number; y: number; cumLen: number}> = [];
    let runningLen = 0;

    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const v = evalCurveNormalized(curveType, u);
      const x = padL + u * plotW;
      const y = padT + plotH - v * plotH;
      if (i > 0) {
        const prev = pts[i - 1];
        runningLen += Math.hypot(x - prev.x, y - prev.y);
      }
      pts.push({x, y, cumLen: runningLen});
    }

    const d = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(' ');
    const baseY = padT + plotH;
    const aD = `${d} L ${pts[pts.length - 1].x.toFixed(2)} ${baseY.toFixed(2)} L ${pts[0].x.toFixed(2)} ${baseY.toFixed(2)} Z`;

    const targetLen = runningLen * curveProgress;
    let tip = pts[pts.length - 1];
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].cumLen >= targetLen) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const segLen = Math.max(0.0001, p1.cumLen - p0.cumLen);
        const alpha = Math.max(0, Math.min(1, (targetLen - p0.cumLen) / segLen));
        tip = {
          x: p0.x + (p1.x - p0.x) * alpha,
          y: p0.y + (p1.y - p0.y) * alpha,
          cumLen: targetLen,
        };
        break;
      }
    }

    return {
      pathD: d,
      areaD: aD,
      totalLength: Math.max(1, runningLen),
      dotPoint: tip,
      samples: pts,
    };
  }, [curveType, plotW, plotH, padL, padT, curveProgress]);

  const pulsePhase = Math.sin(sceneFrame * 0.22);
  const glowRadius = 17 + pulsePhase * 4.5;
  const formulaFontSize = useMemo(() => {
    const len = formulaText.length;
    if (isPortrait) {
      return len > 36 ? 28 : len > 24 ? 34 : 40;
    }
    return len > 36 ? 28 : len > 24 ? 34 : 42;
  }, [formulaText, isPortrait]);

  const axisXEnd = padL + plotW * axisProgress;
  const axisYTop = padT + plotH - plotH * axisProgress;
  const originY = padT + plotH;
  const gridCols = 8;
  const gridRows = 5;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: isPortrait ? '170px 48px 355px' : '118px 80px 195px',
        gap: isPortrait ? 18 : 24,
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          alignItems: isPortrait ? 'center' : 'flex-end',
          justifyContent: 'space-between',
          flexDirection: isPortrait ? 'column' : 'row',
          gap: isPortrait ? 6 : 20,
          textAlign: isPortrait ? 'center' : 'left',
          opacity: headerSpring,
          transform: `translateY(${interpolate(headerSpring, [0, 1], [16, 0])}px)`,
        }}
      >
        <div>
          <div
            style={{
              display: 'inline-block',
              fontSize: 14,
              fontWeight: 800,
              letterSpacing: '0.13em',
              textTransform: 'uppercase',
              color: safeAccent,
              marginBottom: 4,
            }}
          >
            {scene.badge || preset.label}
          </div>
          <h2
            style={{
              margin: 0,
              fontSize: isPortrait ? 40 : 46,
              fontWeight: 900,
              lineHeight: 1.08,
              color: '#F8FAFC',
              letterSpacing: '-0.025em',
            }}
          >
            {scene.title || 'The Governing Law'}
          </h2>
        </div>

        <div
          style={{
            padding: '6px 14px',
            borderRadius: 999,
            background: 'rgba(15, 23, 42, 0.85)',
            border: `1.5px solid ${safeAccent}66`,
            color: '#E2E8F0',
            fontSize: 14,
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}
        >
          {curveType} model
        </div>
      </div>

      {/* Main Responsive Stage */}
      <div
        style={{
          display: 'flex',
          flexDirection: isPortrait ? 'column' : 'row',
          alignItems: 'stretch',
          gap: isPortrait ? 16 : 28,
          width: '100%',
          maxWidth: isPortrait ? 984 : 1760,
          margin: '0 auto',
        }}
      >
        {/* Formula Card appears first on portrait for immediate visual anchor, or top of right col on landscape */}
        {isPortrait ? (
          <div
            style={{
              padding: '18px 24px',
              borderRadius: 22,
              background: 'rgba(10, 17, 32, 0.92)',
              border: `2px solid ${safeAccent}88`,
              boxShadow: `0 18px 46px rgba(2, 6, 23, 0.65), 0 0 28px ${safeAccent}22`,
              textAlign: 'center',
              transform: `scale(${interpolate(formulaSpring, [0, 1], [0.94, 1])})`,
              opacity: formulaSpring,
            }}
          >
            <div
              style={{
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: safeAccent,
                marginBottom: 6,
              }}
            >
              FORMULA
            </div>
            <div
              style={{
                fontFamily: 'Georgia, Cambria, "Times New Roman", serif',
                fontSize: formulaFontSize,
                fontWeight: 700,
                color: '#F8FAFC',
                letterSpacing: '0.01em',
                lineHeight: 1.2,
                overflowWrap: 'break-word',
              }}
            >
              {formulaText}
            </div>
          </div>
        ) : null}

        {/* Left: Dark Coordinate Grid + Animated Curve + Focus Dot */}
        <div
          style={{
            flex: isPortrait ? '0 0 auto' : '1.16',
            borderRadius: 28,
            background: 'rgba(7, 13, 25, 0.92)',
            border: `1.5px solid rgba(148, 163, 184, 0.28)`,
            boxShadow: `0 24px 64px rgba(2, 6, 23, 0.72), inset 0 0 40px rgba(15, 23, 42, 0.65)`,
            padding: isPortrait ? '14px 14px 10px' : '20px 22px 14px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            style={{width: '100%', height: 'auto', display: 'block', overflow: 'visible'}}
          >
            <defs>
              <linearGradient id="manim-curve-grad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={safeSecondary} />
                <stop offset="100%" stopColor={safeAccent} />
              </linearGradient>
              <linearGradient id="manim-area-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={safeAccent} stopOpacity="0.28" />
                <stop offset="100%" stopColor={safeAccent} stopOpacity="0.01" />
              </linearGradient>
              <radialGradient id="manim-dot-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <stop offset="35%" stopColor={safeAccent} stopOpacity="0.65" />
                <stop offset="100%" stopColor={safeAccent} stopOpacity="0" />
              </radialGradient>
              <clipPath id="manim-area-clip">
                <rect
                  x={padL}
                  y={padT - 10}
                  width={Math.max(0, dotPoint.x - padL)}
                  height={plotH + 20}
                />
              </clipPath>
            </defs>

            {/* Coordinate Grid Lines */}
            {Array.from({length: gridCols + 1}, (_, i) => {
              const gx = padL + (i / gridCols) * plotW;
              return (
                <line
                  key={`vx-${i}`}
                  x1={gx}
                  y1={padT}
                  x2={gx}
                  y2={originY}
                  stroke={i % 2 === 0 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.1)'}
                  strokeWidth={i % 2 === 0 ? 1.4 : 1}
                />
              );
            })}
            {Array.from({length: gridRows + 1}, (_, j) => {
              const gy = padT + (j / gridRows) * plotH;
              return (
                <line
                  key={`hy-${j}`}
                  x1={padL}
                  y1={gy}
                  x2={padL + plotW}
                  y2={gy}
                  stroke={j % 2 === 0 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.1)'}
                  strokeWidth={j % 2 === 0 ? 1.4 : 1}
                />
              );
            })}

            {/* Optional Reference Asymptote / Midline */}
            {preset.hasAsymptote ? (
              <g opacity={axisProgress * 0.75}>
                <line
                  x1={padL}
                  y1={padT}
                  x2={padL + plotW}
                  y2={padT}
                  stroke={safeSecondary}
                  strokeWidth={2}
                  strokeDasharray="8 8"
                />
                <text
                  x={padL + plotW - 8}
                  y={padT - 10}
                  textAnchor="end"
                  fill="#E2E8F0"
                  fontSize={16}
                  fontWeight={700}
                >
                  y = L
                </text>
              </g>
            ) : curveType === 'sine' ? (
              <line
                x1={padL}
                y1={padT + plotH * 0.5}
                x2={padL + plotW}
                y2={padT + plotH * 0.5}
                stroke="rgba(203, 213, 225, 0.35)"
                strokeWidth={1.6}
                strokeDasharray="7 7"
                opacity={axisProgress}
              />
            ) : null}

            {/* Animated X & Y Axes */}
            <line
              x1={padL}
              y1={originY}
              x2={axisXEnd}
              y2={originY}
              stroke="#E2E8F0"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <line
              x1={padL}
              y1={originY}
              x2={padL}
              y2={axisYTop}
              stroke="#E2E8F0"
              strokeWidth={3}
              strokeLinecap="round"
            />

            {/* Axis Arrowheads */}
            {axisProgress > 0.85 ? (
              <g opacity={(axisProgress - 0.85) / 0.15}>
                <polygon
                  points={`${axisXEnd + 10},${originY} ${axisXEnd - 4},${originY - 7} ${axisXEnd - 4},${originY + 7}`}
                  fill="#E2E8F0"
                />
                <polygon
                  points={`${padL},${axisYTop - 10} ${padL - 7},${axisYTop + 4} ${padL + 7},${axisYTop + 4}`}
                  fill="#E2E8F0"
                />
              </g>
            ) : null}

            {/* Axis Labels */}
            <text
              x={padL + plotW}
              y={originY + 38}
              textAnchor="end"
              fill="#E2E8F0"
              fontSize={20}
              fontWeight={700}
              fontFamily="Georgia, Cambria, serif"
              fontStyle="italic"
              opacity={axisProgress}
            >
              {axisLabels.x}
            </text>
            <text
              x={padL + 16}
              y={padT + 14}
              textAnchor="start"
              fill="#E2E8F0"
              fontSize={20}
              fontWeight={700}
              fontFamily="Georgia, Cambria, serif"
              fontStyle="italic"
              opacity={axisProgress}
            >
              {axisLabels.y}
            </text>

            {/* Subtle Area Under Revealed Curve */}
            <g clipPath="url(#manim-area-clip)">
              <path d={areaD} fill="url(#manim-area-grad)" />
            </g>

            {/* Glow Underlay + Progressive strokeDashoffset Curve */}
            <path
              d={pathD}
              fill="none"
              stroke={safeAccent}
              strokeWidth={12}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={totalLength}
              strokeDashoffset={totalLength * (1 - curveProgress)}
              opacity={0.22}
            />
            <path
              d={pathD}
              fill="none"
              stroke="url(#manim-curve-grad)"
              strokeWidth={5.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={totalLength}
              strokeDashoffset={totalLength * (1 - curveProgress)}
            />

            {/* Crosshair Projections from Focus Dot to Axes */}
            {samples.length > 0 ? (
              <g opacity={0.6}>
                <line
                  x1={dotPoint.x}
                  y1={dotPoint.y}
                  x2={dotPoint.x}
                  y2={originY}
                  stroke={safeAccent}
                  strokeWidth={1.8}
                  strokeDasharray="5 5"
                />
                <line
                  x1={padL}
                  y1={dotPoint.y}
                  x2={dotPoint.x}
                  y2={dotPoint.y}
                  stroke={safeAccent}
                  strokeWidth={1.8}
                  strokeDasharray="5 5"
                />
              </g>
            ) : null}

            {/* Animated Focus Dot + Glow */}
            <g>
              <circle
                cx={dotPoint.x}
                cy={dotPoint.y}
                r={glowRadius + 8}
                fill="url(#manim-dot-glow)"
              />
              <circle
                cx={dotPoint.x}
                cy={dotPoint.y}
                r={glowRadius * 0.72}
                fill="none"
                stroke={safeAccent}
                strokeWidth={2.5}
                opacity={0.85}
              />
              <circle
                cx={dotPoint.x}
                cy={dotPoint.y}
                r={7}
                fill="#FFFFFF"
                stroke={safeAccent}
                strokeWidth={3}
              />
            </g>
          </svg>
        </div>

        {/* Right / Bottom: Formula Card + Variable Chips + Staggered Derivation Steps */}
        <div
          style={{
            flex: isPortrait ? '0 0 auto' : '0.94',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: isPortrait ? 14 : 18,
          }}
        >
          {/* Formula Card (Landscape) */}
          {!isPortrait ? (
            <div
              style={{
                padding: '24px 28px',
                borderRadius: 24,
                background: 'rgba(10, 17, 32, 0.92)',
                border: `2px solid ${safeAccent}88`,
                boxShadow: `0 20px 50px rgba(2, 6, 23, 0.65), 0 0 30px ${safeAccent}20`,
                transform: `translateY(${interpolate(formulaSpring, [0, 1], [18, 0])}px)`,
                opacity: formulaSpring,
              }}
            >
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  textTransform: 'uppercase',
                  color: safeAccent,
                  marginBottom: 8,
                }}
              >
                GOVERNING EQUATION
              </div>
              <div
                style={{
                  fontFamily: 'Georgia, Cambria, "Times New Roman", serif',
                  fontSize: formulaFontSize,
                  fontWeight: 700,
                  color: '#F8FAFC',
                  letterSpacing: '0.01em',
                  lineHeight: 1.24,
                  overflowWrap: 'break-word',
                }}
              >
                {formulaText}
              </div>
            </div>
          ) : null}

          {/* Variable Definition Chips */}
          {variables.length > 0 ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: isPortrait ? 10 : 12,
                justifyContent: isPortrait ? 'center' : 'flex-start',
              }}
            >
              {variables.map((v, idx) => {
                const chipSpring = spring({
                  frame: Math.max(0, sceneFrame - 6 - idx * 4),
                  fps,
                  config: {damping: 14, stiffness: 170, mass: 0.7},
                });
                const isHi = Boolean(v.highlight);
                return (
                  <div
                    key={`${v.symbol}-${idx}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: isPortrait ? '8px 14px' : '9px 16px',
                      borderRadius: 14,
                      background: isHi
                        ? 'rgba(15, 23, 42, 0.96)'
                        : 'rgba(15, 23, 42, 0.82)',
                      border: `1.5px solid ${isHi ? safeAccent : 'rgba(148, 163, 184, 0.34)'}`,
                      boxShadow: isHi ? `0 0 20px ${safeAccent}33` : 'none',
                      opacity: chipSpring,
                      transform: `scale(${interpolate(chipSpring, [0, 1], [0.88, 1])})`,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: 30,
                        padding: '3px 9px',
                        borderRadius: 8,
                        background: isHi ? safeAccent : 'rgba(30, 41, 59, 0.95)',
                        color: isHi ? badgeTextOnAccent : safeAccent,
                        fontFamily: 'Georgia, Cambria, serif',
                        fontStyle: 'italic',
                        fontSize: isPortrait ? 19 : 20,
                        fontWeight: 800,
                      }}
                    >
                      {v.symbol}
                    </span>
                    <span
                      style={{
                        color: '#F1F5F9',
                        fontSize: isPortrait ? 18 : 19,
                        fontWeight: 650,
                      }}
                    >
                      {v.label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Staggered Derivation Steps / Bullets */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: isPortrait ? 10 : 12,
              flex: 1,
              justifyContent: 'center',
            }}
          >
            {steps.map((step, idx) => {
              const stepSpring = spring({
                frame: Math.max(0, sceneFrame - 10 - idx * 6),
                fps,
                config: {damping: 15, stiffness: 150, mass: 0.78},
              });
              const isFocused = idx === steps.length - 1 && curveProgress > 0.85;
              return (
                <div
                  key={`${step.label}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: isPortrait ? '12px 16px' : '15px 20px',
                    borderRadius: 18,
                    background: isFocused
                      ? 'rgba(15, 23, 42, 0.95)'
                      : 'rgba(15, 23, 42, 0.8)',
                    border: `1.5px solid ${isFocused ? safeAccent : 'rgba(148, 163, 184, 0.25)'}`,
                    transform: `translateX(${interpolate(stepSpring, [0, 1], [24, 0])}px)`,
                    opacity: stepSpring,
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isFocused ? safeAccent : 'rgba(30, 41, 59, 0.95)',
                      border: `1px solid ${safeAccent}66`,
                      color: isFocused ? badgeTextOnAccent : safeAccent,
                      fontSize: 15,
                      fontWeight: 800,
                    }}
                  >
                    0{idx + 1}
                  </div>
                  <div style={{flex: 1, minWidth: 0}}>
                    <div
                      style={{
                        color: '#F8FAFC',
                        fontSize: isPortrait ? 20 : 21,
                        fontWeight: 700,
                        lineHeight: 1.28,
                        overflowWrap: 'break-word',
                      }}
                    >
                      {step.label}
                    </div>
                    {step.detail ? (
                      <div
                        style={{
                          marginTop: 2,
                          color: '#CBD5E1',
                          fontSize: isPortrait ? 16 : 17,
                          fontWeight: 500,
                          lineHeight: 1.3,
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
      </div>
    </div>
  );
};
