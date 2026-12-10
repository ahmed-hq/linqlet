/**
 * Every binding in `wrangler.jsonc` is declared here by hand. If you add a
 * binding there, add it here too — this type is the only source of truth the
 * TypeScript side has.
 */
export interface Env {
  /** D1: links, users, click events. Migrations live in `migrations/`. */
  DB: D1Database;
  /** R2: rendered 1200x630 cover PNGs. */
  COVERS: R2Bucket;
  /** Static assets binding injected by Cloudflare Static Assets. */
  ASSETS: Fetcher;
  APP_ENV: string;
}

/** Hono generic, so routes get `c.env` typed. */
export type AppBindings = { Bindings: Env };
