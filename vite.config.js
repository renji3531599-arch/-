import { defineConfig } from 'vite';

// Sandbox/preview friendly: accept any host header (e.g. the *.e2b.app preview proxy)
// and bind all interfaces so the live preview can reach the dev server.
export default defineConfig({
  server: { host: true, allowedHosts: true },
  preview: { host: true, allowedHosts: true },
  build: { chunkSizeWarningLimit: 900 },
});
