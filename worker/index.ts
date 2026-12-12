import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppBindings } from './lib/env';
import { health } from './routes/health';
import { cover } from './routes/cover';
import { redirect } from './routes/redirect';
import { links } from './routes/links';
import { auth } from './routes/auth';
import { admin } from './routes/admin';
import { report } from './routes/report';
import { appShell } from './routes/app-shell';
import { loadUser } from './lib/session';
import { recheckActiveLinks } from './lib/safety';

/**
 * The single Worker in front of everything. `/api/*` is the Hono API, `/c/*`
 * serves cover images, and `/:slug` is the redirect engine, and `/app/*` is the SPA. Everything else
 * falls through to Static Assets (the SPA, real static files).
 */
export const app = new Hono<AppBindings>()
  .use('/api/*', loadUser)
  .route('/api', health)
  .route('/api', auth)
  .route('/api', links)
  .route('/api', admin)
  .route('/', report)
  .route('/', appShell)
  .route('/', cover)
  .route('/', redirect);

app.notFound((c) =>
  c.req.path.startsWith('/api/')
    ? c.json({ error: 'not_found' }, 404)
    : c.env.ASSETS.fetch(c.req.raw),
);

// Keeps CLAUDE.md's "the API returns JSON on every path, errors included"
// rule true even when a route handler throws — without this, Hono's default
// error handler falls back to `c.text('Internal Server Error', 500)`, a
// plain-text body under `/api/*`.
app.onError((err, c) => {
  console.error(err);
  const isApi = c.req.path.startsWith('/api/');
  if (err instanceof HTTPException) {
    return isApi ? c.json({ error: err.message || 'error' }, err.status) : err.getResponse();
  }
  return isApi ? c.json({ error: 'internal' }, 500) : c.text('Internal Server Error', 500);
});

export default {
  fetch: app.fetch,
  // LNK-9: daily Web Risk re-check of active links (cron in wrangler.jsonc).
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(recheckActiveLinks(env).then((r) => console.log('[safety] re-check', r)));
  },
} satisfies ExportedHandler<AppBindings['Bindings']>;
