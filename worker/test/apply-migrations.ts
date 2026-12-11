import { env, applyD1Migrations, type D1Migration } from 'cloudflare:test';

// @cloudflare/vitest-plugin (see worker/vitest.config.ts for why this is
// the renamed @cloudflare/vitest-pool-workers) doesn't declare a
// `ProvidedEnv` interface to augment (that's an older-major pattern); its
// ambient `env` is typed as the empty `Cloudflare.Env`, which this project
// doesn't merge into (worker/lib/env.ts is the sole source of truth for
// bindings, per CLAUDE.md). Cast locally instead of touching application
// code.
interface TestEnv {
  DB: D1Database;
  TEST_MIGRATIONS: D1Migration[];
}

export default async function setup() {
  const { DB, TEST_MIGRATIONS } = env as unknown as TestEnv;
  await applyD1Migrations(DB, TEST_MIGRATIONS);
}
