import { Hono } from 'hono';
import type { AppBindings } from '../lib/env';
import { getLink } from '../lib/links';

export const cover = new Hono<AppBindings>().get('/c/:slug/*', async (c) => {
  const link = await getLink(c.req.param('slug'));
  if (!link) return c.text('Not found', 404);

  const object = await c.env.COVERS.get(link.coverKey);
  if (!object) return c.text('Not found', 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('etag', object.httpEtag);

  return new Response(object.body, { headers });
});
