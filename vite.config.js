import { defineConfig } from 'vite';
export default defineConfig({ base: './', build: { assetsDir: 'app', target: 'es2022', chunkSizeWarningLimit: 900 } });
