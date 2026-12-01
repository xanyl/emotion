import path from 'node:path';
import {fileURLToPath} from 'node:url';
import motionCanvas from '@motion-canvas/vite-plugin';
import {defineConfig} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const motionCanvasPlugin =
  typeof motionCanvas === 'function' ? motionCanvas : (motionCanvas as {default: typeof motionCanvas}).default;

export default defineConfig({
  plugins: [
    motionCanvasPlugin({
      project: './src/project.ts',
      editor: path.resolve(__dirname, 'src/headless-editor/index.ts'),
    }),
  ],
});
