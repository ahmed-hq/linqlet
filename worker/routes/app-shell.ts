import { Hono } from 'hono';
import type { AppBindings } from '../lib/env';

/**
 * The signed-in app lives under `/app/*` (LNK-16). Deeper paths already fall
 * through to Static Assets, but a bare `/app` is one segment, so the redirect
 * engine's `/:slug` would answer it with a 404. `app` is a reserved slug, so
 * no link can own it: hand it to the SPA shell instead.
 */
export const appShell = new Hono<AppBindings>().on(['GET', 'HEAD'], ['/app', '/app/'], (c) =>
  c.env.ASSETS.fetch(c.req.raw),
);
