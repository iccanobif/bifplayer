import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs so the build works under https://<user>.github.io/bifplayer/
  base: './',
  server: {
    host: true,
    port: 8000,
    strictPort: true,
    // File change events don't cross Docker Desktop bind mounts on Windows.
    watch: process.env.VITE_POLL ? { usePolling: true, interval: 300 } : undefined,
  },
  build: {
    outDir: 'dist',
  },
});
