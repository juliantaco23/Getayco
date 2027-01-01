import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const apiTarget = process.env.API_PROXY_TARGET || 'http://127.0.0.1:3000';
const webPort = Number(process.env.WEB_PORT || 5173);
const previewPort = Number(process.env.PREVIEW_PORT || 4173);

const apiProxy = {
  '/api': {
    target: apiTarget,
    changeOrigin: false,
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: webPort,
    strictPort: true,
    allowedHosts: ['.trycloudflare.com'],
    proxy: apiProxy,
  },
  preview: {
    port: previewPort,
    strictPort: true,
    allowedHosts: ['.trycloudflare.com'],
    proxy: apiProxy,
  },
  test: {
    environment: 'jsdom',
    setupFiles: './test/setup.js',
  },
});
