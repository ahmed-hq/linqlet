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
links.use('/unfurl', requireUserId);

const createLinkSchema = z.object({
  destinationUrl: z.string().url(),
  slug: z.string().min(1).max(50).optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
});

// `.omit({ slug: true })`: PATCH never touches the slug (see the note by
// `updateLink` below), so accepting it would silently no-op instead of
// erroring. `.strict()` turns that silent no-op into a 400 — any unexpected
// field, `slug` included, fails `safeParse` and hits the existing
// `invalid_input` branch below.
const updateLinkSchema = createLinkSchema
  .omit({ slug: true })
  .extend({ coverKey: z.string().optional() })
  .partial()
  .strict();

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

  // Without this, a caller could point their link's cover at any KV key —
  // another user's `covers/<otherUser>/<uuid>`, or anything else — which
  // then gets served publicly via `/c/:slug/*`. Only keys this user's own
  // `POST /covers` could have produced are allowed.
  if (data.coverKey !== undefined && !data.coverKey.startsWith(`covers/${c.get('userId')}/`)) {
    return c.json({ error: 'invalid_cover_key' }, 400);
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

const PRIVATE_HOSTNAMES = new Set(['localhost', '0.0.0.0', '::1']);

/**
 * SSRF guard for `/unfurl`, which fetches a caller-supplied URL server-side.
 * Scoped to the one risk (an internal/loopback fetch target) — no
 * DNS-rebinding defense and no redirect-target re-validation; those are a
 * separate ticket's job.
 */
function isPrivateHost(hostname: string): boolean {
  // `new URL(...).hostname` keeps the brackets around an IPv6 literal
  // (`[::1]`, `[fe80::1]`) — strip them so the checks below, which are
  // written for the unbracketed form, actually have a chance to match.
  const isIpv6Literal = /^\[.*\]$/.test(hostname);
  const h = hostname.replace(/^\[|\]$/g, '');
  if (PRIVATE_HOSTNAMES.has(h)) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  // Only meaningful for an actual IPv6 literal (bracketed in the URL) — an
  // ordinary domain name that happens to start with these letters (e.g.
  // `fdic.gov`, `fcbarcelona.com`) is not a link-local/unique-local address
  // and must not be flagged by this check.
  if (isIpv6Literal && /^(fc|fd|fe80)/i.test(h)) return true; // IPv6 unique-local / link-local
  return false;
}

const unfurlQuerySchema = z.object({ url: z.string().url() });
const UNFURL_TIMEOUT_MS = 3000;
const UNFURL_MAX_BYTES = 2 * 1024 * 1024;

links.get('/unfurl', async (c) => {
  const parsed = unfurlQuerySchema.safeParse({ url: c.req.query('url') });
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);

  const target = new URL(parsed.data.url);
  if ((target.protocol !== 'http:' && target.protocol !== 'https:') || isPrivateHost(target.hostname)) {
    return c.json({ error: 'host_not_allowed' }, 400);
  }

  let response: Response;
  try {
    response = await fetch(target, { signal: AbortSignal.timeout(UNFURL_TIMEOUT_MS) });
  } catch {
    return c.json({ error: 'unfurl_failed' }, 502);
  }

  let title: string | null = null;
  let ogTitle: string | null = null;
  let description: string | null = null;
  let image: string | null = null;

  const rewritten = new HTMLRewriter()
    .on('title', { text: (t) => { title = (title ?? '') + t.text; } })
    .on('meta', {
      element: (el) => {
        const property = el.getAttribute('property') ?? el.getAttribute('name');
        const content = el.getAttribute('content');
        if (!property || !content) return;
        if (property === 'og:title') ogTitle = content;
        if (property === 'og:description' || property === 'description') description ??= content;
        if (property === 'og:image') image = content;
      },
    })
    .transform(response);

  const reader = rewritten.body?.getReader();
  let bytesRead = 0;
  if (reader) {
    // `AbortSignal.timeout` above aborts the response body stream too, not
    // just the initial `fetch` — a timeout that lands mid-stream rejects
    // `reader.read()` here, outside the try/catch around `fetch`. Without
    // this try/catch, that rejection would propagate past this handler.
    try {
      while (bytesRead < UNFURL_MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        bytesRead += value.byteLength;
      }
    } catch {
      return c.json({ error: 'unfurl_failed' }, 502);
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  return c.json({ title: ogTitle ?? title, description, image });
});
