import {
  Circle,
  Grid,
  Layout,
  Line,
  Rect,
  Spline,
  Txt,
  makeScene2D,
} from '@motion-canvas/2d';
import {
  all,
  createRef,
  createSignal,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  useScene,
  Vector2,
  waitFor,
} from '@motion-canvas/core';

const EMOTION_ACCENTS: Record<string, string> = {
  neutral: '#38BDF8',
  happy: '#22C55E',
  excited: '#38BDF8',
  sad: '#60A5FA',
  angry: '#F43F5E',
  surprised: '#FACC15',
  thinking: '#A855F7',
  skeptical: '#FB923C',
  worried: '#F59E0B',
};

export default makeScene2D(function* (view) {
  const scene = useScene();
  const titleText = String(scene.variables.get('title', 'Motion Canvas Studio')());
  const subtitleText = String(
    scene.variables.get('subtitle', 'Deterministic 2D Vector & Diagram Animation')(),
  );
  const emotion = String(scene.variables.get('emotion', 'excited')()).toLowerCase();
  const accent = String(
    scene.variables.get('accentColor', EMOTION_ACCENTS[emotion] ?? '#38BDF8')(),
  );
  const captionText = String(
    scene.variables.get(
      'captionText',
      'Procedural keyframes, spring arcs, and zero-click headless MP4 export.',
    )(),
  );
  const durationSec = Number(scene.variables.get('durationSeconds', 3.0)());

  const size = view.size();
  const isPortrait = size.y > size.x;

  view.fill('#090E1A');

  const gridRef = createRef<Grid>();
  const cardRef = createRef<Rect>();
  const badgeRef = createRef<Rect>();
  const headlineRef = createRef<Txt>();
  const subRef = createRef<Txt>();
  const waveRef = createRef<Spline>();
  const orbRef = createRef<Circle>();
  const pulseRef = createRef<Circle>();
  const captionBoxRef = createRef<Rect>();

  const phase = createSignal(0);
  const progress = createSignal(0);

  const cardWidth = isPortrait ? 920 : 1480;
  const cardHeight = isPortrait ? 860 : 540;

  const wavePoints = () => {
    const pts: Vector2[] = [];
    const span = isPortrait ? 720 : 1120;
    const steps = 28;
    const p = phase();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = -span / 2 + t * span;
      const y =
        Math.sin(t * Math.PI * 3.5 + p * Math.PI * 2) * (isPortrait ? 86 : 78) *
        Math.sin(t * Math.PI);
      pts.push(new Vector2(x, y));
    }
    return pts;
  };

  view.add(
    <>
      {/* Subtle Animated Technical Grid */}
      <Grid
        ref={gridRef}
        width={size.x + 240}
        height={size.y + 240}
        spacing={72}
        stroke="#334155"
        lineWidth={1.5}
        opacity={0.35}
      />

      {/* Ambient Glow Orbs */}
      <Circle
        ref={pulseRef}
        x={isPortrait ? 0 : -420}
        y={isPortrait ? -340 : -140}
        size={440}
        fill={accent}
        opacity={0.12}
      />
      <Circle
        x={isPortrait ? 220 : 460}
        y={isPortrait ? 320 : 200}
        size={380}
        fill="#A855F7"
        opacity={0.11}
      />

      {/* Top Emotion Pill */}
      <Rect
        ref={badgeRef}
        y={isPortrait ? -760 : -410}
        padding={[12, 26]}
        radius={999}
        fill="#0F172A"
        stroke={accent}
        lineWidth={3}
        scale={0.85}
        opacity={0}
        layout
        alignItems="center"
        gap={14}
      >
        <Circle size={14} fill={accent} />
        <Txt
          text={`MOTION CANVAS · ${emotion.toUpperCase()}`}
          fill="#F8FAFC"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize={22}
          fontWeight={700}
        />
      </Rect>

      {/* Main Kinetic Diagram Card */}
      <Rect
        ref={cardRef}
        y={isPortrait ? -80 : -20}
        width={cardWidth}
        height={cardHeight}
        radius={36}
        fill="#0F172ACC"
        stroke={`${accent}88`}
        lineWidth={2.5}
        scale={0.92}
        opacity={0}
      >
        <Layout
          direction="column"
          alignItems="center"
          justifyContent="center"
          y={isPortrait ? -230 : -135}
          gap={16}
          layout
        >
          <Txt
            ref={headlineRef}
            text={titleText}
            fill="#F8FAFC"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize={isPortrait ? 64 : 68}
            fontWeight={800}
            textAlign="center"
            width={cardWidth - 100}
            textWrap
          />
          <Txt
            ref={subRef}
            text={subtitleText}
            fill="#CBD5E1"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize={isPortrait ? 30 : 28}
            fontWeight={500}
            textAlign="center"
            width={cardWidth - 120}
            textWrap
          />
        </Layout>

        {/* Horizontal Axis */}
        <Line
          points={[
            new Vector2(isPortrait ? -360 : -560, isPortrait ? 130 : 100),
            new Vector2(isPortrait ? 360 : 560, isPortrait ? 130 : 100),
          ]}
          stroke="#475569"
          lineWidth={2}
          lineDash={[10, 8]}
        />

        {/* Procedural Live Harmonic Wave */}
        <Spline
          ref={waveRef}
          y={isPortrait ? 130 : 100}
          points={wavePoints}
          stroke={accent}
          lineWidth={7}
          smoothness={0.45}
          end={0}
        />

        {/* Traveling Signal Node */}
        <Circle
          ref={orbRef}
          size={30}
          fill="#FACC15"
          stroke="#090E1A"
          lineWidth={4}
          x={() => {
            const span = isPortrait ? 720 : 1120;
            return -span / 2 + progress() * span;
          }}
          y={() => {
            const t = progress();
            const p = phase();
            const base = isPortrait ? 130 : 100;
            return (
              base +
              Math.sin(t * Math.PI * 3.5 + p * Math.PI * 2) *
                (isPortrait ? 86 : 78) *
                Math.sin(t * Math.PI)
            );
          }}
        />
      </Rect>

      {/* Bottom Safe-Area Caption Bar */}
      <Rect
        ref={captionBoxRef}
        y={isPortrait ? 690 : 395}
        width={isPortrait ? 920 : 1340}
        padding={[20, 32]}
        radius={22}
        fill="#020617EE"
        stroke={accent}
        lineWidth={3}
        opacity={0}
        layout
        justifyContent="center"
        alignItems="center"
      >
        <Txt
          text={captionText}
          fill="#F8FAFC"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize={isPortrait ? 30 : 28}
          fontWeight={700}
          textAlign="center"
          width={isPortrait ? 850 : 1260}
          textWrap
        />
      </Rect>
    </>,
  );

  // Entrance choreography
  yield* all(
    badgeRef().opacity(1, 0.35, easeOutCubic),
    badgeRef().scale(1, 0.45, easeOutBack),
    cardRef().opacity(1, 0.4, easeOutCubic),
    cardRef().scale(1, 0.5, easeOutBack),
    captionBoxRef().opacity(1, 0.45, easeOutCubic),
    waveRef().end(1, 0.65, easeInOutCubic),
  );

  // Continuous wave + grid drift to fill requested duration
  const activeTime = Math.max(0.6, durationSec - 0.65);
  yield* all(
    phase(2.2, activeTime, (v) => v),
    progress(1, activeTime, easeInOutCubic),
    gridRef().position([72, 36], activeTime, (v) => v),
    pulseRef().scale(1.18, activeTime / 2, easeInOutCubic).to(0.95, activeTime / 2, easeInOutCubic),
  );

  yield* waitFor(0.15);
});
