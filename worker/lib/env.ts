/**
 * Every binding in `wrangler.jsonc` is declared here by hand. If you add a
 * binding there, add it here too — this type is the only source of truth the
 * TypeScript side has.
 */
export interface Env {
  /** D1: links, users, click events. Migrations live in `migrations/`. */
  DB: D1Database;
  /**
   * Rendered 1200x630 cover PNGs. KV for now (free, no payment method
   * needed); R2 is the better long-term fit for binary blobs. Swapping back
   * means changing this to `R2Bucket` and updating `worker/lib/covers.ts`.
   */
  COVERS: KVNamespace;
  /** Static assets binding injected by Cloudflare Static Assets. */
  ASSETS: Fetcher;
  APP_ENV: string;
}

/**
 * Hono generic, so routes get `c.env` typed. `userId` is set by LNK-5's
 * `requireUser` middleware once it exists; until then, routes that need it
 * 401 when it's unset.
 */
export type AppBindings = { Bindings: Env; Variables: { userId?: string } };
