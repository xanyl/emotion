import React, {useMemo} from 'react';
import {interpolate, spring} from 'remotion';
import type {DiagramEdgeSpec, DiagramNodeSpec, TimelineStepSpec} from '../types';
import {ensureContrastOnDark, pickBadgeTextColor} from './colorUtils';
import type {SceneComponentProps} from './sceneTypes';

interface NormalizedDiagram {
  nodes: DiagramNodeSpec[];
  edges: DiagramEdgeSpec[];
}

const DEFAULT_NODES: DiagramNodeSpec[] = [
  {id: 'input', label: 'Prompt Input', sublabel: 'Topic & intent', role: 'TRIGGER'},
  {id: 'parse', label: 'Scene Planner', sublabel: 'Beats & timing', role: 'ROUTER'},
  {id: 'synth', label: 'Voice + Motion', sublabel: 'Visemes & springs', role: 'ENGINE'},
  {id: 'output', label: 'Mastered MP4', sublabel: 'QA & -16 LUFS', role: 'OUTPUT'},
];

const DEFAULT_EDGES: DiagramEdgeSpec[] = [
  {from: 'input', to: 'parse', label: 'expand'},
  {from: 'parse', to: 'synth', label: 'cues'},
  {from: 'synth', to: 'output', label: 'render'},
];

const stepsToNodes = (steps: TimelineStepSpec[]): DiagramNodeSpec[] =>
  steps.slice(0, 6).map((s, idx) => {
    if (typeof s === 'string') {
      return {
        id: `step-${idx}`,
        label: s,
        role: `STEP 0${idx + 1}`,
      };
    }
    return {
      id: `step-${idx}`,
      label: s.title || s.label || `Step ${idx + 1}`,
      sublabel: s.detail || s.description,
      role: s.step || s.time || `STEP 0${idx + 1}`,
    };
  });

const normalizeDiagram = (scene: SceneComponentProps['scene']): NormalizedDiagram => {
  if (Array.isArray(scene.nodes) && scene.nodes.length > 0) {
    const nodes = scene.nodes.slice(0, 6).map((n, idx) => ({
      id: String(n.id || `node-${idx}`),
      label: String(n.label || n.id || `Node ${idx + 1}`),
      sublabel: n.sublabel ? String(n.sublabel) : undefined,
      role: n.role ? String(n.role) : undefined,
    }));
    const validIds = new Set(nodes.map((n) => n.id));
    const explicitEdges = Array.isArray(scene.edges)
      ? scene.edges
          .filter((e) => validIds.has(String(e.from)) && validIds.has(String(e.to)) && e.from !== e.to)
          .map((e) => ({
            from: String(e.from),
            to: String(e.to),
            label: e.label ? String(e.label) : undefined,
          }))
      : [];
    if (explicitEdges.length > 0) {
      return {nodes, edges: explicitEdges};
    }
    const chainedEdges: DiagramEdgeSpec[] = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      chainedEdges.push({from: nodes[i].id, to: nodes[i + 1].id});
    }
    return {nodes, edges: chainedEdges};
  }

  const rawSteps =
    (Array.isArray(scene.steps) && scene.steps.length > 0 && scene.steps) ||
    (Array.isArray(scene.timelineSteps) && scene.timelineSteps.length > 0 && scene.timelineSteps) ||
    null;

  if (rawSteps) {
    const nodes = stepsToNodes(rawSteps);
    const edges = nodes.slice(0, -1).map((n, idx) => ({
      from: n.id,
      to: nodes[idx + 1].id,
    }));
    return {nodes, edges};
  }

  if (Array.isArray(scene.bullets) && scene.bullets.length > 0) {
    const nodes = scene.bullets.slice(0, 5).map((b, idx) => ({
      id: `bullet-${idx}`,
      label: String(b),
      role: `STAGE 0${idx + 1}`,
    }));
    const edges = nodes.slice(0, -1).map((n, idx) => ({
      from: n.id,
      to: nodes[idx + 1].id,
    }));
    return {nodes, edges};
  }

  if (scene.text && scene.text.trim().length > 0) {
    const chunks = scene.text
      .split(/[.;:→\n]+|,\s+(?=[A-Z0-9])/)
      .map((s) => s.trim())
      .filter((s) => s.length > 2)
      .slice(0, 4);
    if (chunks.length >= 2) {
      const nodes = chunks.map((chunk, idx) => ({
        id: `txt-${idx}`,
        label: chunk.length > 38 ? `${chunk.slice(0, 35)}...` : chunk,
        role: `NODE 0${idx + 1}`,
      }));
      const edges = nodes.slice(0, -1).map((n, idx) => ({
        from: n.id,
        to: nodes[idx + 1].id,
      }));
      return {nodes, edges};
    }
  }

  return {nodes: DEFAULT_NODES, edges: DEFAULT_EDGES};
};

interface PositionedNode {
  node: DiagramNodeSpec;
  layer: number;
  cx: number;
  cy: number;
}

interface BezierPoint {
  x: number;
  y: number;
}

interface RoutedEdge {
  edge: DiagramEdgeSpec;
  p0: BezierPoint;
  p1: BezierPoint;
  p2: BezierPoint;
  p3: BezierPoint;
  pathD: string;
  approxLen: number;
  mid: BezierPoint;
  arrowPoints: string;
}

const evalCubicBezier = (
  p0: BezierPoint,
  p1: BezierPoint,
  p2: BezierPoint,
  p3: BezierPoint,
  t: number,
): BezierPoint => {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
};

const computeGraphLayout = (
  nodes: DiagramNodeSpec[],
  edges: DiagramEdgeSpec[],
  canvasW: number,
  canvasH: number,
  isPortrait: boolean,
) => {
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    adj.set(n.id, []);
  }
  for (const e of edges) {
    adj.get(e.from)?.push(e.to);
  }

  // Break cycles via DFS so topological layering always terminates cleanly
  const state = new Map<string, 0 | 1 | 2>();
  const dagEdges: DiagramEdgeSpec[] = [];
  const edgeSet = new Set<string>();
  const dfs = (u: string) => {
    state.set(u, 1);
    for (const v of adj.get(u) || []) {
      const st = state.get(v) || 0;
      if (st === 0) {
        dagEdges.push({from: u, to: v});
        edgeSet.add(`${u}->${v}`);
        dfs(v);
      } else if (st === 2) {
        dagEdges.push({from: u, to: v});
        edgeSet.add(`${u}->${v}`);
      }
    }
    state.set(u, 2);
  };
  for (const n of nodes) {
    if ((state.get(n.id) || 0) === 0) {
      dfs(n.id);
    }
  }

  const layerMap = new Map<string, number>();
  for (const n of nodes) {
    layerMap.set(n.id, 0);
  }
  for (let pass = 0; pass < nodes.length; pass++) {
    let changed = false;
    for (const e of dagEdges) {
      const nextLayer = (layerMap.get(e.from) || 0) + 1;
      if (nextLayer > (layerMap.get(e.to) || 0)) {
        layerMap.set(e.to, nextLayer);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const layers = new Map<number, DiagramNodeSpec[]>();
  let maxLayer = 0;
  for (const n of nodes) {
    const l = layerMap.get(n.id) || 0;
    maxLayer = Math.max(maxLayer, l);
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l)!.push(n);
  }

  let maxPerLayer = 1;
  for (const list of layers.values()) {
    maxPerLayer = Math.max(maxPerLayer, list.length);
  }

  const layerCount = maxLayer + 1;
  let nodeW: number;
  let nodeH: number;

  if (isPortrait) {
    const padX = 28;
    const padY = 26;
    const rowGap = layerCount > 1 ? Math.max(76, Math.min(116, ((canvasH - 2 * padY) / layerCount) * 0.34)) : 0;
    nodeH = Math.min(176, Math.max(116, Math.floor((canvasH - 2 * padY - (layerCount - 1) * rowGap) / layerCount)));
    const colGap = maxPerLayer > 1 ? 34 : 0;
    nodeW = Math.min(540, Math.max(250, Math.floor((canvasW - 2 * padX - (maxPerLayer - 1) * colGap) / maxPerLayer)));
  } else {
    const padX = 28;
    const padY = 36;
    const colGap = layerCount > 1 ? Math.max(104, Math.min(156, ((canvasW - 2 * padX) / layerCount) * 0.34)) : 0;
    nodeW = Math.min(340, Math.max(200, Math.floor((canvasW - 2 * padX - (layerCount - 1) * colGap) / layerCount)));
    const rowGap = maxPerLayer > 1 ? 32 : 0;
    nodeH = Math.min(184, Math.max(116, Math.floor((canvasH - 2 * padY - (maxPerLayer - 1) * rowGap) / maxPerLayer)));
  }

  const positioned: PositionedNode[] = [];
  const posById = new Map<string, PositionedNode>();

  for (let l = 0; l <= maxLayer; l++) {
    const group = layers.get(l) || [];
    for (let idx = 0; idx < group.length; idx++) {
      const node = group[idx];
      let cx: number;
      let cy: number;
      if (isPortrait) {
        const usableH = canvasH - 52 - nodeH;
        cy = layerCount === 1 ? canvasH / 2 : 26 + nodeH / 2 + (l / (layerCount - 1)) * usableH;
        const usableW = canvasW - 56 - nodeW;
        cx = group.length === 1 ? canvasW / 2 : 28 + nodeW / 2 + (idx / (group.length - 1)) * usableW;
      } else {
        const usableW = canvasW - 56 - nodeW;
        cx = layerCount === 1 ? canvasW / 2 : 28 + nodeW / 2 + (l / (layerCount - 1)) * usableW;
        const usableH = canvasH - 72 - nodeH;
        cy = group.length === 1 ? canvasH / 2 : 36 + nodeH / 2 + (idx / (group.length - 1)) * usableH;
      }
      const item: PositionedNode = {node, layer: l, cx, cy};
      positioned.push(item);
      posById.set(node.id, item);
    }
  }

  const routedEdges: RoutedEdge[] = [];
  for (const edge of edges) {
    const src = posById.get(edge.from);
    const dst = posById.get(edge.to);
    if (!src || !dst) continue;

    let p0: BezierPoint;
    let p1: BezierPoint;
    let p2: BezierPoint;
    let p3: BezierPoint;

    const isForward = dst.layer > src.layer;
    const isSkip = dst.layer - src.layer > 1;

    if (isPortrait) {
      if (isForward) {
        p0 = {x: src.cx, y: src.cy + nodeH / 2};
        p3 = {x: dst.cx, y: dst.cy - nodeH / 2 - 7};
        const dy = Math.max(36, p3.y - p0.y);
        if (isSkip) {
          const avgX = (p0.x + p3.x) / 2;
          const bow = avgX <= canvasW / 2 ? 135 : -135;
          p1 = {x: p0.x + bow, y: p0.y + dy * 0.34};
          p2 = {x: p3.x + bow, y: p3.y - dy * 0.34};
        } else {
          p1 = {x: p0.x, y: p0.y + dy * 0.5};
          p2 = {x: p3.x, y: p3.y - dy * 0.5};
        }
      } else {
        // Same-layer or feedback edge: route along right side
        p0 = {x: src.cx + nodeW / 2, y: src.cy};
        p3 = {x: dst.cx + nodeW / 2 + 7, y: dst.cy};
        const bowX = Math.min(canvasW - 18, Math.max(p0.x, p3.x) + 96);
        p1 = {x: bowX, y: p0.y};
        p2 = {x: bowX, y: p3.y};
      }
    } else {
      if (isForward) {
        p0 = {x: src.cx + nodeW / 2, y: src.cy};
        p3 = {x: dst.cx - nodeW / 2 - 7, y: dst.cy};
        const dx = Math.max(36, p3.x - p0.x);
        if (isSkip) {
          const avgY = (p0.y + p3.y) / 2;
          const bow = avgY <= canvasH / 2 ? -185 : 185;
          p1 = {x: p0.x + dx * 0.28, y: p0.y + bow};
          p2 = {x: p3.x - dx * 0.28, y: p3.y + bow};
        } else {
          p1 = {x: p0.x + dx * 0.5, y: p0.y};
          p2 = {x: p3.x - dx * 0.5, y: p3.y};
        }
      } else {
        // Same-layer or feedback edge: arc gracefully below (or above if near bottom)
        const nearBottom = Math.max(src.cy, dst.cy) + nodeH / 2 + 95 > canvasH;
        const dirY = nearBottom ? -1 : 1;
        p0 = {x: src.cx, y: src.cy + dirY * (nodeH / 2)};
        p3 = {x: dst.cx, y: dst.cy + dirY * (nodeH / 2 + 7)};
        const bowY = dirY > 0 ? Math.min(canvasH - 16, Math.max(p0.y, p3.y) + 95) : Math.max(16, Math.min(p0.y, p3.y) - 95);
        p1 = {x: p0.x, y: bowY};
        p2 = {x: p3.x, y: bowY};
      }
    }

    const pathD = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}, ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`;

    // Approximate arc length via 16 polyline segments for strokeDashoffset animation
    let approxLen = 0;
    let prevPt = p0;
    for (let s = 1; s <= 16; s++) {
      const pt = evalCubicBezier(p0, p1, p2, p3, s / 16);
      approxLen += Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y);
      prevPt = pt;
    }

    // Arrowhead geometry at p3 aligned with final tangent (p3 - p2)
    let tx = p3.x - p2.x;
    let ty = p3.y - p2.y;
    if (Math.hypot(tx, ty) < 0.01) {
      tx = p3.x - p0.x;
      ty = p3.y - p0.y;
    }
    const angle = Math.atan2(ty, tx);
    const arrowLen = 13;
    const arrowHalf = 6.5;
    const tipX = p3.x + Math.cos(angle) * 5;
    const tipY = p3.y + Math.sin(angle) * 5;
    const base1X = tipX - Math.cos(angle) * arrowLen + Math.sin(angle) * arrowHalf;
    const base1Y = tipY - Math.sin(angle) * arrowLen - Math.cos(angle) * arrowHalf;
    const base2X = tipX - Math.cos(angle) * arrowLen - Math.sin(angle) * arrowHalf;
    const base2Y = tipY - Math.sin(angle) * arrowLen + Math.cos(angle) * arrowHalf;
    const arrowPoints = `${tipX.toFixed(1)},${tipY.toFixed(1)} ${base1X.toFixed(1)},${base1Y.toFixed(1)} ${base2X.toFixed(1)},${base2Y.toFixed(1)}`;

    routedEdges.push({
      edge,
      p0,
      p1,
      p2,
      p3,
      pathD,
      approxLen: Math.max(1, approxLen),
      mid: evalCubicBezier(p0, p1, p2, p3, 0.5),
      arrowPoints,
    });
  }

  return {positioned, routedEdges, nodeW, nodeH};
};

export const MotionDiagramScene: React.FC<SceneComponentProps> = ({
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

  const {nodes, edges} = useMemo(() => normalizeDiagram(scene), [scene]);

  const canvasW = isPortrait ? 960 : 1680;
  const canvasH = isPortrait ? 980 : 540;

  const layout = useMemo(
    () => computeGraphLayout(nodes, edges, canvasW, canvasH, isPortrait),
    [nodes, edges, canvasW, canvasH, isPortrait],
  );

  // Synchronized active-node spotlighting across scene duration
  const nodeCount = Math.max(1, layout.positioned.length);
  const beatFrames = Math.max(14, (sceneDurationFrames - 10) / nodeCount);
  const rawProgress = Math.max(0, (sceneFrame - 6) / beatFrames);
  const activeIdx = Math.floor(rawProgress) % nodeCount;
  const subProgress = rawProgress - Math.floor(rawProgress);
  const activeNodeId = layout.positioned[activeIdx]?.node.id;

  const headerSpring = spring({
    frame: sceneFrame,
    fps,
    config: {damping: 16, stiffness: 140, mass: 0.8},
  });

  const layerRankById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of layout.positioned) {
      map.set(item.node.id, item.layer);
    }
    return map;
  }, [layout.positioned]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isPortrait ? '168px 48px 355px' : '116px 76px 195px',
        gap: isPortrait ? 18 : 22,
      }}
    >
      {/* Header */}
      <div
        style={{
          width: '100%',
          maxWidth: canvasW,
          display: 'flex',
          flexDirection: isPortrait ? 'column' : 'row',
          alignItems: isPortrait ? 'center' : 'flex-end',
          justifyContent: 'space-between',
          textAlign: isPortrait ? 'center' : 'left',
          gap: isPortrait ? 6 : 20,
          opacity: headerSpring,
          transform: `translateY(${interpolate(headerSpring, [0, 1], [14, 0])}px)`,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 800,
              letterSpacing: '0.13em',
              textTransform: 'uppercase',
              color: safeAccent,
              marginBottom: 4,
            }}
          >
            {scene.badge || 'ARCHITECTURE DIAGRAM'}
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
            {scene.title || 'System Flow'}
          </h2>
        </div>

        {scene.subtitle ? (
          <div
            style={{
              fontSize: isPortrait ? 19 : 20,
              fontWeight: 600,
              color: '#CBD5E1',
            }}
          >
            {scene.subtitle}
          </div>
        ) : null}
      </div>

      {/* Node-Graph Diagram Stage */}
      <div
        style={{
          position: 'relative',
          width: canvasW,
          height: canvasH,
          borderRadius: 28,
          background: 'rgba(7, 13, 25, 0.88)',
          border: '1.5px solid rgba(148, 163, 184, 0.28)',
          boxShadow: '0 24px 66px rgba(2, 6, 23, 0.7)',
          overflow: 'hidden',
        }}
      >
        {/* SVG Layer: Subtle Graph Grid + Bezier Edges + Directional Pulses */}
        <svg
          width={canvasW}
          height={canvasH}
          viewBox={`0 0 ${canvasW} ${canvasH}`}
          style={{position: 'absolute', inset: 0, zIndex: 1}}
        >
          <defs>
            <pattern
              id="diagram-dots"
              width="36"
              height="36"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="18" cy="18" r="1.2" fill="rgba(148, 163, 184, 0.22)" />
            </pattern>
            <linearGradient id="diagram-edge-hot" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={safeSecondary} />
              <stop offset="100%" stopColor={safeAccent} />
            </linearGradient>
          </defs>

          <rect width={canvasW} height={canvasH} fill="url(#diagram-dots)" />

          {layout.routedEdges.map((re, edgeIdx) => {
            const srcLayer = layerRankById.get(re.edge.from) || 0;
            const edgeDraw = interpolate(
              sceneFrame,
              [5 + srcLayer * 5, 19 + srcLayer * 5],
              [0, 1],
              {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
            );

            const isFromActive = re.edge.from === activeNodeId;
            const isToActive = re.edge.to === activeNodeId;
            const isHot = isFromActive || isToActive;

            const pulseT = isFromActive
              ? (0.1 + subProgress * 0.88) % 1
              : (sceneFrame * 0.026 + edgeIdx * 0.33) % 1;
            const pulsePt = evalCubicBezier(re.p0, re.p1, re.p2, re.p3, pulseT);
            const trail1 = evalCubicBezier(re.p0, re.p1, re.p2, re.p3, Math.max(0, pulseT - 0.045));
            const trail2 = evalCubicBezier(re.p0, re.p1, re.p2, re.p3, Math.max(0, pulseT - 0.09));

            const strokeColor = isHot ? safeAccent : 'rgba(148, 163, 184, 0.55)';

            return (
              <g key={`${re.edge.from}-${re.edge.to}-${edgeIdx}`}>
                {/* Soft Glow Underlay for Hot Edge */}
                {isHot ? (
                  <path
                    d={re.pathD}
                    fill="none"
                    stroke={safeAccent}
                    strokeWidth={11}
                    strokeLinecap="round"
                    opacity={0.22 * edgeDraw}
                  />
                ) : null}

                {/* Base Track */}
                <path
                  d={re.pathD}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.18)"
                  strokeWidth={3}
                />

                {/* Animated Bezier Edge */}
                <path
                  d={re.pathD}
                  fill="none"
                  stroke={isHot ? 'url(#diagram-edge-hot)' : strokeColor}
                  strokeWidth={isHot ? 4 : 2.8}
                  strokeLinecap="round"
                  strokeDasharray={re.approxLen}
                  strokeDashoffset={re.approxLen * (1 - edgeDraw)}
                />

                {/* Directional Arrowhead */}
                {edgeDraw > 0.8 ? (
                  <polygon
                    points={re.arrowPoints}
                    fill={isHot ? safeAccent : '#CBD5E1'}
                    opacity={(edgeDraw - 0.8) / 0.2}
                  />
                ) : null}

                {/* Animated Directional SVG Pulse Comet */}
                {edgeDraw > 0.65 ? (
                  <g opacity={Math.min(1, (edgeDraw - 0.65) / 0.35)}>
                    <circle cx={trail2.x} cy={trail2.y} r={isHot ? 4 : 2.5} fill={safeAccent} opacity={0.35} />
                    <circle cx={trail1.x} cy={trail1.y} r={isHot ? 5.5 : 3.5} fill={safeAccent} opacity={0.62} />
                    <circle
                      cx={pulsePt.x}
                      cy={pulsePt.y}
                      r={isHot ? 14 : 9}
                      fill={safeAccent}
                      opacity={isHot ? 0.28 : 0.18}
                    />
                    <circle
                      cx={pulsePt.x}
                      cy={pulsePt.y}
                      r={isHot ? 6 : 4.2}
                      fill="#FFFFFF"
                      stroke={safeAccent}
                      strokeWidth={2.2}
                    />
                  </g>
                ) : null}
              </g>
            );
          })}
        </svg>

        {/* Positioned Node Cards */}
        {layout.positioned.map((item, idx) => {
          const isActive = item.node.id === activeNodeId;
          const nodeSpring = spring({
            frame: Math.max(0, sceneFrame - item.layer * 5 - (idx % 2) * 2),
            fps,
            config: {damping: 14, stiffness: 165, mass: 0.78},
          });

          const spotlightScale = isActive
            ? 1.04 + 0.015 * Math.sin(subProgress * Math.PI)
            : 1;
          const combinedScale = interpolate(nodeSpring, [0, 1], [0.86, 1]) * spotlightScale;

          return (
            <div
              key={item.node.id}
              style={{
                position: 'absolute',
                left: item.cx - layout.nodeW / 2,
                top: item.cy - layout.nodeH / 2,
                width: layout.nodeW,
                height: layout.nodeH,
                zIndex: isActive ? 4 : 2,
                borderRadius: 22,
                padding: isPortrait ? '14px 18px' : '16px 20px',
                background: isActive
                  ? 'linear-gradient(155deg, rgba(15, 23, 42, 0.98), rgba(20, 32, 58, 0.96))'
                  : 'rgba(15, 23, 42, 0.9)',
                border: `2px solid ${isActive ? safeAccent : 'rgba(148, 163, 184, 0.34)'}`,
                boxShadow: isActive
                  ? `0 0 36px ${safeAccent}44, 0 18px 40px rgba(2, 6, 23, 0.75)`
                  : '0 12px 28px rgba(2, 6, 23, 0.55)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 6,
                opacity: nodeSpring,
                transform: `scale(${combinedScale})`,
                boxSizing: 'border-box',
              }}
            >
              {/* Role Pill + Index */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    padding: '3px 10px',
                    borderRadius: 999,
                    background: isActive ? safeAccent : 'rgba(30, 41, 59, 0.95)',
                    border: `1px solid ${isActive ? safeAccent : 'rgba(148, 163, 184, 0.35)'}`,
                    color: isActive ? badgeTextOnAccent : safeAccent,
                    fontSize: 12,
                    fontWeight: 800,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    maxWidth: '75%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.node.role || `NODE 0${idx + 1}`}
                </span>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: isActive ? safeAccent : 'rgba(148, 163, 184, 0.45)',
                    boxShadow: isActive ? `0 0 12px ${safeAccent}` : 'none',
                    flexShrink: 0,
                  }}
                />
              </div>

              {/* Node Label */}
              <div
                style={{
                  color: '#F8FAFC',
                  fontSize: isPortrait ? 23 : layout.nodeW < 260 ? 20 : 23,
                  fontWeight: 850,
                  lineHeight: 1.18,
                  letterSpacing: '-0.015em',
                  overflowWrap: 'break-word',
                }}
              >
                {item.node.label}
              </div>

              {/* Sublabel */}
              {item.node.sublabel ? (
                <div
                  style={{
                    color: '#CBD5E1',
                    fontSize: isPortrait ? 16 : 16,
                    fontWeight: 500,
                    lineHeight: 1.28,
                    overflowWrap: 'break-word',
                  }}
                >
                  {item.node.sublabel}
                </div>
              ) : null}
            </div>
          );
        })}

        {/* Edge Labels Overlay (High-Contrast Pills at Bezier Midpoints) */}
        {layout.routedEdges.map((re, edgeIdx) => {
          if (!re.edge.label) return null;
          const isHot = re.edge.from === activeNodeId || re.edge.to === activeNodeId;
          const labelOpacity = interpolate(sceneFrame, [14, 24], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          return (
            <div
              key={`lbl-${edgeIdx}`}
              style={{
                position: 'absolute',
                left: re.mid.x,
                top: re.mid.y,
                transform: 'translate(-50%, -50%)',
                zIndex: 5,
                padding: '4px 10px',
                borderRadius: 999,
                background: 'rgba(2, 6, 23, 0.94)',
                border: `1.5px solid ${isHot ? safeAccent : 'rgba(148, 163, 184, 0.45)'}`,
                color: isHot ? safeAccent : '#E2E8F0',
                fontSize: 13,
                fontWeight: 750,
                letterSpacing: '0.03em',
                whiteSpace: 'nowrap',
                opacity: labelOpacity,
                boxShadow: '0 4px 14px rgba(0, 0, 0, 0.6)',
              }}
            >
              {re.edge.label}
            </div>
          );
        })}
      </div>
    </div>
  );
};
