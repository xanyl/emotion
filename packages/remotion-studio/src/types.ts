export type Ratio = '16:9' | '9:16';

export type EmotionName =
  | 'neutral'
  | 'happy'
  | 'excited'
  | 'warm'
  | 'curious'
  | 'sad'
  | 'angry'
  | 'dramatic'
  | 'surprised'
  | 'thinking'
  | 'skeptical'
  | 'worried'
  | 'whisper';

export type VisemeCode = 'X' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export type CharacterId = 'nova' | 'chalk' | 'bit';

export type SceneArchetype =
  | 'hook_kinetic'
  | 'dialogue_stage'
  | 'data_chart'
  | 'vs_split'
  | 'code_terminal'
  | 'timeline_flow'
  | 'callout_stat'
  | 'broll_kenburns'
  | 'manim_math'
  | 'motion_diagram'
  | 'default';

export type SceneTransition = 'cut' | 'zoom_punch' | 'slide_left' | 'flash';

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export interface VisemeFrame {
  frame?: number;
  time?: number;
  viseme: VisemeCode | string;
  mouthOpen?: number;
  energy?: number;
}

export interface VisemeTrack {
  fps?: number;
  duration?: number;
  frames?: VisemeFrame[];
  visemes?: VisemeFrame[];
}

export interface CaptionCue {
  start: number;
  end: number;
  text: string;
  emotion?: EmotionName | string;
  speaker?: string;
  words?: WordTiming[];
}

export interface CaptionTrack {
  duration?: number;
  fps?: number;
  cues?: CaptionCue[];
}

export interface ChartDatum {
  label: string;
  value: number;
  color?: string;
  suffix?: string;
  highlight?: boolean;
}

export interface ChartDataObject {
  title?: string;
  subtitle?: string;
  type?: 'bar' | 'line' | 'area' | string;
  unit?: string;
  items?: ChartDatum[];
  data?: ChartDatum[];
  points?: ChartDatum[];
}

export type ChartDataSpec = ChartDatum[] | ChartDataObject;

export interface VsSideSpec {
  title: string;
  badge?: string;
  accent?: string;
  points?: string[];
  items?: string[];
  highlight?: string;
  metric?: string;
}

export type VsDataSpec =
  | {
      left: VsSideSpec;
      right: VsSideSpec;
      vsLabel?: string;
      verdict?: string;
      winner?: 'left' | 'right' | string;
    }
  | {
      leftTitle?: string;
      rightTitle?: string;
      leftLabel?: string;
      rightLabel?: string;
      leftPoints?: string[];
      rightPoints?: string[];
      leftBadge?: string;
      rightBadge?: string;
      vsLabel?: string;
      verdict?: string;
      winner?: 'left' | 'right' | string;
    };

export type CodeSnippetSpec =
  | string
  | {
      code?: string;
      lines?: string[];
      language?: string;
      filename?: string;
      highlightLines?: number[];
      output?: string;
    };

export type TimelineStepSpec =
  | string
  | {
      title: string;
      label?: string;
      detail?: string;
      description?: string;
      time?: string;
      step?: string;
      status?: 'done' | 'active' | 'pending' | string;
    };

export type MathCurveType = 'exponential' | 'logarithm' | 'sine' | 'parabola' | 'logistic';

export interface MathVariableSpec {
  symbol: string;
  label: string;
  highlight?: boolean;
}

export type DerivationStepSpec =
  | string
  | {
      title?: string;
      label?: string;
      formula?: string;
      detail?: string;
    };

export type AxisLabelsSpec =
  | {
      x?: string;
      y?: string;
    }
  | [string, string];

export interface DiagramNodeSpec {
  id: string;
  label: string;
  sublabel?: string;
  role?: string;
}

export interface DiagramEdgeSpec {
  from: string;
  to: string;
  label?: string;
}

export interface SceneBeat {
  id?: string;
  title?: string;
  subtitle?: string;
  text?: string;
  start?: number;
  end?: number;
  duration?: number;
  emotion?: EmotionName | string;
  speaker?: string;
  character?: CharacterId | string;
  secondaryCharacter?: CharacterId | string;
  secondarySpeaker?: string;
  archetype?: SceneArchetype | string;
  transition?: SceneTransition | string;
  chartData?: ChartDataSpec;
  vsData?: VsDataSpec;
  codeSnippet?: CodeSnippetSpec;
  timelineSteps?: TimelineStepSpec[];
  steps?: TimelineStepSpec[];
  bullets?: string[];
  statValue?: string | number;
  statLabel?: string;
  brollImage?: string;
  brollQuery?: string;
  formula?: string;
  variables?: MathVariableSpec[];
  derivationSteps?: DerivationStepSpec[];
  curveType?: MathCurveType | string;
  axisLabels?: AxisLabelsSpec;
  nodes?: DiagramNodeSpec[];
  edges?: DiagramEdgeSpec[];
  badge?: string;
  accentColor?: string;
  engine?: string;
}

export interface EmotionStudioProps {
  [key: string]: unknown;
  ratio?: Ratio;
  fps?: number;
  durationSeconds?: number;
  title?: string;
  subtitle?: string;
  badgeLabel?: string;
  character?: CharacterId | string;
  speaker?: string;
  emotion?: EmotionName | string;
  accentColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  audioSrc?: string;
  riveSrc?: string;
  lottieData?: Record<string, unknown>;
  visemes?: VisemeFrame[] | VisemeTrack;
  captions?: CaptionCue[] | CaptionTrack;
  scenes?: SceneBeat[];
  showSafeArea?: boolean;
}
