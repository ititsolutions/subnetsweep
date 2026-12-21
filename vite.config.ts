import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // CRITICAL for Tauri production builds: relative asset paths so the embedded
  // webview can resolve /assets/* via the tauri:// custom protocol. Without
  // this, the produced index.html references /assets/... absolutely and the
  // webview serves a blank page (no console error). See:
  // https://v2.tauri.app/start/frontend/vite/
  base: './',
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: 'es2022',
    minify: !process.env.TAURI_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_DEBUG,
  },
});
