import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  ssr: {
    // Vite must not try to bundle the Node built-in SQLite module.
    external: ['node:sqlite'],
  },
  test: {
    environment: 'node',
    server: {
      deps: { external: ['node:sqlite'] },
    },
    include: ['tests/**/*.test.ts'],
    env: {
      NEXUS_DATA_DIR: './.test-data',
    },
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
