import { Hono } from 'hono';
import type { AppBindings } from '../lib/env';

export const health = new Hono<AppBindings>().get('/health', (c) =>
  c.json({ ok: true, env: c.env.APP_ENV ?? 'unknown' }),
);
