import { defineConfig } from 'vite';
export default defineConfig({ base: './', define: { __BUILT__: JSON.stringify(new Date().toISOString().slice(0, 16)) }, worker: { format: 'es' }, build: { assetsDir: 'app', target: 'es2022', chunkSizeWarningLimit: 900 } });
