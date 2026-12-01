import {
  Renderer,
  RendererResult,
  Vector2,
  type Exporter,
  type ExporterClass,
  type Project,
  type RendererSettings,
} from '@motion-canvas/core';

interface RenderOptions {
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  variables?: Record<string, unknown>;
}

declare global {
  interface Window {
    __emotionSaveFrame?: (frameIndex: number, dataUrl: string) => Promise<void>;
    __emotionRender?: (options: RenderOptions) => Promise<{
      result: number;
      frameCount: number;
    }>;
    __emotionReady?: boolean;
  }
}

const HEADLESS_EXPORTER_ID = '@emotion/headless-png-exporter';

function createHeadlessExporterClass(counter: {count: number}): ExporterClass {
  return {
    id: HEADLESS_EXPORTER_ID,
    displayName: 'eMotion Headless PNG Exporter',
    meta: (() => null) as unknown as ExporterClass['meta'],
    async create(_project: Project, _settings: RendererSettings): Promise<Exporter> {
      return {
        async handleFrame(canvas: HTMLCanvasElement): Promise<void> {
          const dataUrl = canvas.toDataURL('image/png');
          const idx = counter.count++;
          if (!window.__emotionSaveFrame) {
            throw new Error('window.__emotionSaveFrame is not bound');
          }
          await window.__emotionSaveFrame(idx, dataUrl);
        },
      };
    },
  };
}

export function editor(project: Project): void {
  window.__emotionRender = async (options: RenderOptions) => {
    const counter = {count: 0};
    const exporterClass = createHeadlessExporterClass(counter);
    const exporters = project.meta.rendering.exporter.exporters;
    if (!exporters.some((e) => e.id === HEADLESS_EXPORTER_ID)) {
      exporters.push(exporterClass);
    }

    if (options.variables) {
      project.variables = {
        ...(project.variables ?? {}),
        ...options.variables,
      };
    }

    const renderer = new Renderer(project);
    let finalResult = RendererResult.Error;

    const donePromise = new Promise<number>((resolve) => {
      const unsubscribe = renderer.onFinished.subscribe((res) => {
        unsubscribe();
        resolve(res);
      });
    });

    await renderer.render({
      name: project.name || 'emotion-mc',
      size: new Vector2(options.width, options.height),
      resolutionScale: 1,
      colorSpace: 'srgb',
      background: '#090E1A',
      fps: options.fps,
      range: [0, options.durationSeconds],
      exporter: {
        name: HEADLESS_EXPORTER_ID,
        options: {},
      },
    });

    finalResult = await donePromise;
    return {
      result: finalResult,
      frameCount: counter.count,
    };
  };

  window.__emotionReady = true;
}
