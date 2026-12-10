import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const alias = {
  '@': fileURLToPath(new URL('./src', import.meta.url)),
};

// Two projects: the SPA runs in jsdom, the Worker runs in node and is exercised
// through `app.request()` rather than a real workerd instance. Swap the worker
// project for @cloudflare/vitest-pool-workers once a test needs real bindings.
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
      {
        test: {
          name: 'worker',
          environment: 'node',
          globals: true,
          include: ['worker/**/*.test.ts'],
        },
      },
    ],
  },
});
