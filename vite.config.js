import { defineConfig } from 'vite';
export default defineConfig({ base: './', worker: { format: 'es' }, build: { assetsDir: 'app', target: 'es2022', chunkSizeWarningLimit: 900 } });
