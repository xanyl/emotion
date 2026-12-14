import React from 'react';
import {interpolate, spring} from 'remotion';
import type {ChartDataObject, ChartDatum} from '../types';
import type {SceneComponentProps} from './sceneTypes';

const DEFAULT_CHART_DATA: ChartDatum[] = [
  {label: '2021', value: 24},
  {label: '2022', value: 46},
  {label: '2023', value: 68},
  {label: '2024', value: 94},
];

const normalizeChartData = (
  raw: SceneComponentProps['scene']['chartData'],
): {title?: string; subtitle?: string; type: 'bar' | 'line'; unit: string; items: ChartDatum[]} => {
  if (Array.isArray(raw) && raw.length > 0) {
    return {type: 'bar', unit: '', items: raw};
  }
  if (raw && !Array.isArray(raw)) {
    const obj = raw as ChartDataObject;
    const list = obj.items || obj.data || obj.points;
    return {
      title: obj.title,
      subtitle: obj.subtitle,
      type: obj.type === 'line' || obj.type === 'area' ? 'line' : 'bar',
      unit: obj.unit || '',
      items: Array.isArray(list) && list.length > 0 ? list : DEFAULT_CHART_DATA,
    };
  }
  return {type: 'bar', unit: '', items: DEFAULT_CHART_DATA};
};

export const DataChartScene: React.FC<SceneComponentProps> = ({
  scene,
  sceneFrame,
  fps,
  isPortrait,
  accentColor,
  secondaryColor,
}) => {
  const parsed = normalizeChartData(scene.chartData);
  const items = parsed.items.slice(0, 7);
  const maxVal = Math.max(...items.map((d) => Math.abs(d.value)), 1);
  const hasDecimals = items.some((d) => !Number.isInteger(d.value)) || maxVal < 10;
  const formatNum = (val: number): string =>
    hasDecimals ? (Math.round(val * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.round(val));

  const cardSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 16, stiffness: 130, mass: 0.85},
  });

  const svgW = isPortrait ? 860 : 1220;
  const svgH = isPortrait ? 520 : 440;
  const padL = 74;
  const padR = 44;
  const padT = 56;
  const padB = 72;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const lineProgress = interpolate(sceneFrame, [6, 36], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const points = items.map((d, idx) => {
    const x =
      items.length === 1
        ? padL + plotW / 2
        : padL + (idx / (items.length - 1)) * plotW;
    const y = padT + plotH - (Math.max(0, d.value) / maxVal) * plotH;
    return {x, y, item: d};
  });

  const polylinePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${polylinePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isPortrait ? '170px 48px 340px' : '118px 84px 180px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: isPortrait ? 960 : 1380,
          padding: isPortrait ? '30px 28px' : '32px 44px',
          borderRadius: 32,
          background: 'rgba(15, 23, 42, 0.78)',
          border: `1.5px solid ${accentColor}55`,
          boxShadow: '0 26px 70px rgba(2, 6, 23, 0.65)',
          transform: `translateY(${interpolate(cardSpring, [0, 1], [32, 0])}px)`,
          opacity: cardSpring,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div>
            <div
              style={{
                fontSize: 15,
                fontWeight: 800,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: accentColor,
                marginBottom: 4,
              }}
            >
              {scene.badge || 'DATA BREAKDOWN'}
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: isPortrait ? 40 : 44,
                fontWeight: 900,
                color: '#F8FAFC',
                letterSpacing: '-0.02em',
              }}
            >
              {parsed.title || scene.title || 'Growth Trajectory'}
            </h2>
          </div>
          {parsed.subtitle || scene.subtitle ? (
            <div style={{fontSize: 20, color: '#94A3B8', fontWeight: 600}}>
              {parsed.subtitle || scene.subtitle}
            </div>
          ) : null}
        </div>

        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          style={{width: '100%', height: 'auto', overflow: 'visible'}}
        >
          <defs>
            <linearGradient id="chart-bar-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} />
              <stop offset="100%" stopColor={secondaryColor} />
            </linearGradient>
            <linearGradient id="chart-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.45" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
            </linearGradient>
            <clipPath id="chart-line-clip">
              <rect
                x={padL - 20}
                y={0}
                width={(plotW + 40) * lineProgress}
                height={svgH}
              />
            </clipPath>
          </defs>

          {/* Horizontal Grid Lines + Y Labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padT + plotH * (1 - frac);
            const tickVal = formatNum(maxVal * frac);
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke="rgba(148, 163, 184, 0.18)"
                  strokeWidth={1.5}
                  strokeDasharray={frac === 0 ? undefined : '6 6'}
                />
                <text
                  x={padL - 14}
                  y={y + 6}
                  textAnchor="end"
                  fill="#94A3B8"
                  fontSize={18}
                  fontWeight={600}
                >
                  {tickVal}
                  {parsed.unit}
                </text>
              </g>
            );
          })}

          {parsed.type === 'line' ? (
            <>
              <g clipPath="url(#chart-line-clip)">
                <path d={areaPath} fill="url(#chart-area-grad)" />
                <path
                  d={polylinePath}
                  fill="none"
                  stroke={accentColor}
                  strokeWidth={6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
              {points.map((pt, idx) => {
                const nodeSpring = spring({
                  frame: Math.max(0, sceneFrame - 8 - idx * 5),
                  fps,
                  config: {damping: 13, stiffness: 180, mass: 0.7},
                });
                const valStr = `${formatNum(pt.item.value * nodeSpring)}${pt.item.suffix || parsed.unit}`;
                return (
                  <g key={pt.item.label + idx}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={10 * nodeSpring}
                      fill="#090E1A"
                      stroke={pt.item.color || accentColor}
                      strokeWidth={4.5}
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 20}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize={22}
                      fontWeight={800}
                      opacity={nodeSpring}
                    >
                      {valStr}
                    </text>
                    <text
                      x={pt.x}
                      y={padT + plotH + 38}
                      textAnchor="middle"
                      fill="#CBD5E1"
                      fontSize={21}
                      fontWeight={700}
                    >
                      {pt.item.label}
                    </text>
                  </g>
                );
              })}
            </>
          ) : (
            items.map((item, idx) => {
              const barSpring = spring({
                frame: Math.max(0, sceneFrame - 5 - idx * 4),
                fps,
                config: {damping: 14, stiffness: 150, mass: 0.8},
              });
              const slotW = plotW / items.length;
              const barW = Math.min(110, slotW * 0.56);
              const barX = padL + idx * slotW + (slotW - barW) / 2;
              const targetH = (Math.max(0, item.value) / maxVal) * plotH;
              const barH = Math.max(4, targetH * barSpring);
              const barY = padT + plotH - barH;
              const displayVal = formatNum(item.value * barSpring);
              const barFill = item.color || 'url(#chart-bar-grad)';

              return (
                <g key={item.label + idx}>
                  <rect
                    x={barX}
                    y={barY}
                    width={barW}
                    height={barH}
                    rx={12}
                    fill={barFill}
                  />
                  <text
                    x={barX + barW / 2}
                    y={barY - 14}
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize={22}
                    fontWeight={800}
                    opacity={barSpring}
                  >
                    {displayVal}
                    {item.suffix || parsed.unit}
                  </text>
                  <text
                    x={barX + barW / 2}
                    y={padT + plotH + 38}
                    textAnchor="middle"
                    fill="#CBD5E1"
                    fontSize={21}
                    fontWeight={700}
                  >
                    {item.label}
                  </text>
                </g>
              );
            })
          )}
        </svg>
      </div>
    </div>
  );
};
