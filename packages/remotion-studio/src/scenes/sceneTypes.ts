import type {LottieAnimationData} from '@remotion/lottie';
import type {SceneBeat, VisemeFrame, VisemeTrack} from '../types';

export interface SceneComponentProps {
  scene: SceneBeat;
  sceneFrame: number;
  sceneDurationFrames: number;
  fps: number;
  width: number;
  height: number;
  isPortrait: boolean;
  accentColor: string;
  secondaryColor: string;
  emotion: string;
  character: string;
  speaker?: string;
  activeCueSpeaker?: string;
  visemes?: VisemeFrame[] | VisemeTrack;
  lottieData: LottieAnimationData;
}
