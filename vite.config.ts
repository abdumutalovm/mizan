import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

/** MediaPipe WASM fayllarini paketdan public papkaga ko'chiradi (CDN'ga bog'liq emas). */
function mediapipeAssets() {
  return {
    name: 'mizan-mediapipe-assets',
    buildStart() {
      const src = resolve('node_modules/@mediapipe/tasks-vision/wasm');
      const dst = resolve('public/mediapipe');
      if (!existsSync(src)) return;
      mkdirSync(dst, { recursive: true });
      for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
        if (!existsSync(resolve(dst, f))) cpSync(resolve(src, f), resolve(dst, f));
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), mediapipeAssets()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
