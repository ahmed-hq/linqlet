import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

// `@cloudflare/vitest-pool-workers` (named in the LNK-4 brief) is deprecated
// and renamed upstream to `@cloudflare/vitest-plugin` — same maintainers,
// same API, just a new name. We install the renamed package directly: the
// old name's last release bundles a miniflare/workerd build too old for this
// project's `compatibility_date` (2026-12-01) and fails to start, and its
// peer dependency pins vitest to ^4.1.0 where this project is on vitest 5.
// `@cloudflare/vitest-plugin` peers on `vitest ^4.1.0 || ^5.0.0` and bundles
// a current miniflare, so no vitest downgrade is needed either. See the
// task report for the full trail.
//
// Bindings are wired through a Vite plugin (`cloudflareTest`) rather than
// the older `test.poolOptions.workers` shape.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, '../migrations'));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: '../wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            APP_ENV: 'test',
            BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-0123',
          },
        },
      }),
    ],
    test: {
      name: 'worker',
      include: ['**/*.test.ts'],
      setupFiles: ['./test/apply-migrations.ts'],
    },
  };
});
