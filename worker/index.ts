import { Hono } from 'hono';
import type { AppBindings } from './lib/env';
import { health } from './routes/health';
import { cover } from './routes/cover';
import { redirect } from './routes/redirect';
import { links } from './routes/links';

/**
 * The single Worker in front of everything. `/api/*` is the Hono API, `/c/*`
 * serves cover images, and `/:slug` is the redirect engine. Everything else
 * falls through to Static Assets (the SPA, real static files).
 */
export const app = new Hono<AppBindings>()
  .route('/api', health)
  .route('/api', links)
  .route('/', cover)
  .route('/', redirect);

app.notFound((c) =>
  c.req.path.startsWith('/api/')
    ? c.json({ error: 'not_found' }, 404)
    : c.env.ASSETS.fetch(c.req.raw),
);

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<AppBindings['Bindings']>;
