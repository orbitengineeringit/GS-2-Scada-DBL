import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    sourcemap: false,
    // Keep the small masthead and login ribbon in the first paint. These are
    // lossless derivatives. The full background photo is requested separately.
    assetsInlineLimit(file) {
      if (/\/(dbl-mark|orbit-login|login-wave)\.webp$/.test(file)) return true;
    },
    rollupOptions: {
      output: {
        // Avoid a separate RTT for every small shared icon or station helper.
        // Keep onlyExplicitManualChunks disabled so shared deps (zod, zustand)
        // never form a circular index <-> stations chunk with processSections.
        manualChunks(id) {
          if (
            /\/node_modules\/(react|react-dom|react-router(-dom)?|@remix-run\/router|scheduler|lucide-react|zod|zustand)\//.test(
              id,
            )
          )
            return 'ui';
          if (
            id.includes('/packages/contracts/') ||
            id.includes('/features/live/') ||
            /\/(ohtMetadata|usePlantScope|ipsSource|readings|tokens)\.[tj]sx?$/.test(
              id,
            ) ||
            /\/tank-(flow|no-flow|gallery)\.webp$/.test(id)
          )
            return 'stations';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        ws: true,
      },
      '/health': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
