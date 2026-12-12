import { Hono } from 'hono';
import type { AppBindings } from '../lib/env';
import { getCover } from '../lib/covers';
import { getLink } from '../lib/db';

export const cover = new Hono<AppBindings>().get('/c/:slug/*', async (c) => {
  const link = await getLink(c.env, c.req.param('slug'));
  if (!link) return c.text('Not found', 404);
  // A disabled link (deleted by its owner, or killed) stops serving its card
  // image too, same as the redirect engine's 410.
  if (link.status === 'disabled') return c.text('Gone', 410);
  if (!link.coverKey) return c.text('Not found', 404);

  const object = await getCover(c.env, link.coverKey);
  if (!object) return c.text('Not found', 404);

  const headers = new Headers();
  headers.set('content-type', object.contentType);
  // The URL embeds the cover version (`/c/:slug/:version.png`), so a new
  // cover gets a new URL rather than invalidating this one — no etag needed.
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');

  return new Response(object.body, { headers });
});
