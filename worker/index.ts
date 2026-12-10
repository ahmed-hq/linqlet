import { Hono } from 'hono';
import type { AppBindings } from './lib/env';
import { health } from './routes/health';

/**
 * The single Worker in front of everything. `/api/*` is the Hono API; every
 * other path falls through to Static Assets (the SPA), except the redirect
 * route added in LNK-2, which must be mounted here.
 */
export const app = new Hono<AppBindings>().route('/api', health);

app.notFound((c) => c.json({ error: 'not_found' }, 404));

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<AppBindings['Bindings']>;
