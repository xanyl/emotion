export type Ratio = '16:9' | '9:16';

export type EmotionName =
  | 'neutral'
  | 'happy'
  | 'excited'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'thinking'
  | 'skeptical'
  | 'worried';

export type VisemeCode = 'X' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export type CharacterId = 'nova' | 'chalk' | 'bit';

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
}

export interface CaptionTrack {
  duration?: number;
  fps?: number;
  cues?: CaptionCue[];
}

export interface SceneBeat {
  id?: string;
  title?: string;
  subtitle?: string;
  text?: string;
  start?: number;
  end?: number;
  emotion?: EmotionName | string;
  speaker?: string;
  character?: CharacterId | string;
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
