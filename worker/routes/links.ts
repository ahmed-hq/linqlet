import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import type { AppBindings } from '../lib/env';
import {
  createLink,
  updateLink,
  disableLink,
  getLinkById,
  listLinksForUser,
  SlugTakenError,
  ReservedSlugError,
  InvalidSlugError,
  type Link,
} from '../lib/db';
import { isAllowedDestination } from '../lib/allowlist';
import { putCover } from '../lib/covers';

export const links = new Hono<AppBindings>();

const ALLOWED_COVER_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_COVER_BYTES = 5 * 1024 * 1024;

// Scoped to this router's own routes (`/links`, `/links/*`), not a bare
// `'*'`: once mounted at `/api`, a `'*'` middleware here would match every
// path under `/api/*`, including ones no route owns (e.g. `/api/nope`),
// short-circuiting the Worker's top-level 404 with a 401 instead.
const requireUserId = async (c: Context<AppBindings>, next: () => Promise<void>) => {
  if (!c.get('userId')) return c.json({ error: 'unauthorized' }, 401);
  await next();
};
links.use('/links', requireUserId);
links.use('/links/*', requireUserId);
links.use('/covers', requireUserId);

const createLinkSchema = z.object({
  destinationUrl: z.string().url(),
  slug: z.string().min(1).max(50).optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
});

const updateLinkSchema = createLinkSchema.partial().extend({
  coverKey: z.string().optional(),
});

/** The camelCase `Link` shape already matches the API's response shape. */
function serializeLink(link: Link) {
  return { ...link };
}

/**
 * Fetches a link by id and checks it belongs to the caller, collapsing
 * "missing" and "not yours" into the same 404 — never leaks another user's
 * link via a 403. Callers check `if (!link) return`.
 */
async function requireOwnedLink(
  c: Context<AppBindings>,
  id: string,
): Promise<Link | null> {
  const link = await getLinkById(c.env, id);
  if (!link || link.userId !== c.get('userId')) return null;
  return link;
}

links.post('/links', async (c) => {
  const parsed = createLinkSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const data = parsed.data;

  if (!isAllowedDestination(data.destinationUrl)) {
    return c.json({ error: 'destination_not_allowed' }, 400);
  }

  try {
    const link = await createLink(c.env, { userId: c.get('userId')!, ...data });
    return c.json(serializeLink(link), 201);
  } catch (error) {
    if (error instanceof SlugTakenError) return c.json({ error: 'slug_taken' }, 409);
    if (error instanceof ReservedSlugError) return c.json({ error: 'slug_reserved' }, 400);
    if (error instanceof InvalidSlugError) return c.json({ error: 'invalid_slug' }, 400);
    throw error;
  }
});

links.get('/links', async (c) => {
  return c.json({ links: await listLinksForUser(c.env, c.get('userId')!) });
});

links.get('/links/:id', async (c) => {
  const link = await requireOwnedLink(c, c.req.param('id'));
  if (!link) return c.json({ error: 'not_found' }, 404);
  return c.json(serializeLink(link), 200);
});

links.patch('/links/:id', async (c) => {
  const link = await requireOwnedLink(c, c.req.param('id'));
  if (!link) return c.json({ error: 'not_found' }, 404);

  const parsed = updateLinkSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const data = parsed.data;

  if (data.destinationUrl !== undefined && !isAllowedDestination(data.destinationUrl)) {
    return c.json({ error: 'destination_not_allowed' }, 400);
  }

  // `updateLink` never touches the slug (`UpdateLinkInput` has no `slug`
  // field), so it can't throw the slug errors `createLink` can — no
  // try/catch needed here, unlike POST.
  const updated = await updateLink(c.env, link.id, data);
  return c.json(serializeLink(updated!), 200);
});

links.delete('/links/:id', async (c) => {
  const link = await requireOwnedLink(c, c.req.param('id'));
  if (!link) return c.json({ error: 'not_found' }, 404);

  await disableLink(c.env, link.id);
  return c.json({ ok: true }, 200);
});

links.post('/covers', async (c) => {
  const contentType = c.req.header('content-type') ?? '';
  if (!ALLOWED_COVER_TYPES.includes(contentType)) {
    return c.json({ error: 'unsupported_media_type' }, 400);
  }
  const body = await c.req.arrayBuffer();
  if (body.byteLength > MAX_COVER_BYTES) {
    return c.json({ error: 'payload_too_large' }, 413);
  }
  const coverKey = `covers/${c.get('userId')}/${crypto.randomUUID()}`;
  await putCover(c.env, coverKey, body, contentType);
  return c.json({ coverKey }, 201);
});
