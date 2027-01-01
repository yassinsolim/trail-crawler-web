import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative URLs so the same build works on GitHub Pages and on any static host.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['src/__tests__/**/*.test.ts'], environment: 'node', testTimeout: 60_000 },
});
