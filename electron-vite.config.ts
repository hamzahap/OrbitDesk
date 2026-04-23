import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('.', import.meta.url));
const fromRoot = (path: string): string => resolve(root, path);
const sharedAlias = fromRoot('src/shared');
const sharedSchemasAlias = fromRoot('src/shared/schemas.ts');
const rendererAlias = fromRoot('src/renderer/src');
const aliases = {
  '@shared/schemas': sharedSchemasAlias,
  '@shared': sharedAlias
};

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: aliases
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: aliases
    }
  },
  renderer: {
    root: 'src/renderer',
    plugins: [react()],
    resolve: {
      alias: {
        ...aliases,
        '@renderer': rendererAlias,
      }
    }
  }
});
