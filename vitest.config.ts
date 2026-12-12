import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const alias = {
  '@': fileURLToPath(new URL('./src', import.meta.url)),
};

// Two projects: the SPA runs in jsdom. The Worker runs inside real
// workerd/Miniflare via @cloudflare/vitest-plugin, with D1 migrations
// applied before each test file — see worker/vitest.config.ts.
export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: 'spa',
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./src/test/setup.ts'],
          include: ['src/**/*.test.{ts,tsx}'],
        },
      },
      './worker/vitest.config.ts',
    ],
  },
});
