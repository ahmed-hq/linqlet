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

// Vitest `setupFiles` are plain modules: Vitest imports them and runs
// whatever top-level code they contain, but — unlike `globalSetup` — it
// never calls a default export. An earlier version of this file wrapped the
// migration call in `export default async function setup() { ... }`, which
// meant nothing ever invoked it and every table was silently missing until
// LNK-4 Task 2 (the first task to actually touch D1) exposed it. Run the
// migration at module scope instead, so it executes as soon as this file is
// imported for each test file.
const { DB, TEST_MIGRATIONS } = env as unknown as TestEnv;
await applyD1Migrations(DB, TEST_MIGRATIONS);
