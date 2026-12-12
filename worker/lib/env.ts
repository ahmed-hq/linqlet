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
  /** Secret. Signs Better Auth sessions. `openssl rand -base64 32`. */
  BETTER_AUTH_SECRET: string;
  /** Secrets. Google OAuth client; Google sign-in is hidden when unset. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Secret. Resend API key for sign-in codes; codes are logged when unset. */
  RESEND_API_KEY?: string;
  /** Var. Sender for sign-in codes, e.g. `Linqlet <login@yourdomain.com>`. */
  EMAIL_FROM?: string;
  /**
   * Secret. Google Web Risk API key (LNK-9). Unset: destinations aren't
   * checked against Web Risk (the allow-list still applies) and a warning
   * is logged.
   */
  WEB_RISK_API_KEY?: string;
  /** Var or secret. Comma-separated emails allowed into `/api/admin/*`. */
  ADMIN_EMAILS?: string;
}

/**
 * Hono generic, so routes get `c.env` typed. `userId` is set by `requireUser`
 * (`worker/lib/session.ts`) from the Better Auth session cookie.
 */
export type AppBindings = { Bindings: Env; Variables: { userId?: string } };
