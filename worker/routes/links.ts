import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import type { AppBindings } from '../lib/env';
import {
  createLink,
  updateLink,
  disableLink,
  enableLink,
  getLinkById,
  listLinksForUser,
  SlugTakenError,
  ReservedSlugError,
  InvalidSlugError,
  type Link,
} from '../lib/db';
import { isAllowedDestination } from '../lib/allowlist';
import { getLinkStats, listTotalsForUser, NO_TOTALS } from '../lib/analytics';
import { getDesign, isOwnCoverKey, putCover, putDesign } from '../lib/covers';
import {
  checkUrl,
  hitRateLimit,
  lastDisableSource,
  rateLimitedBody,
  type RateLimitName,
} from '../lib/safety';

export const links = new Hono<AppBindings>();

const ALLOWED_COVER_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_COVER_BYTES = 5 * 1024 * 1024;
/** A design holds up to a few cropped images as data URLs; 8 MB leaves room. */
const MAX_DESIGN_BYTES = 8 * 1024 * 1024;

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
links.use('/covers/*', requireUserId);
links.use('/unfurl', requireUserId);

const createLinkSchema = z.object({
  destinationUrl: z.string().url(),
  slug: z.string().min(1).max(50).optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  // A link without a cover would serve a broken card (there is no fallback image).
  coverKey: z.string().min(1),
});

// `.omit({ slug: true })`: PATCH never touches the slug (see the note by
// `updateLink` below), so accepting it would silently no-op instead of
// erroring. `.strict()` turns that silent no-op into a 400 — any unexpected
// field, `slug` included, fails `safeParse` and hits the existing
// `invalid_input` branch below.
const updateLinkSchema = createLinkSchema.omit({ slug: true }).partial().strict();

/** The camelCase `Link` shape already matches the API's response shape. */
function serializeLink(link: Link) {
  return { ...link };
}

/**
 * Fetches a link by id and checks it belongs to the caller, collapsing
 * "missing" and "not yours" into the same 404 — never leaks another user's
 * link via a 403. Callers check `if (!link) return`.
 */
async function requireOwnedLink(c: Context<AppBindings>, id: string): Promise<Link | null> {
  const link = await getLinkById(c.env, id);
  if (!link || link.userId !== c.get('userId')) return null;
  return link;
}

function ownsCoverKey(c: Context<AppBindings>, coverKey: string): boolean {
  return isOwnCoverKey(c.get('userId')!, coverKey);
}

/** Counts this request against the caller's limit; returns the 429 to send when over it. */
async function rateLimited(c: Context<AppBindings>, name: RateLimitName) {
  const result = await hitRateLimit(c.env, name, c.get('userId')!);
  if (result.ok) return null;
  c.header('Retry-After', String(result.retryAfterSeconds));
  return c.json(rateLimitedBody(result.retryAfterSeconds), 429);
}

/** Web Risk check (LNK-9). Returns the 400 to send when Google flags the URL. */
async function unsafeDestination(c: Context<AppBindings>, url: string) {
  const result = await checkUrl(c.env, url);
  if (result.status !== 'unsafe') return null;
  return c.json({ error: 'destination_unsafe' }, 400);
}

links.post('/links', async (c) => {
  const limited = await rateLimited(c, 'createLink');
  if (limited) return limited;

  const parsed = createLinkSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const data = parsed.data;

  if (!isAllowedDestination(data.destinationUrl)) {
    return c.json({ error: 'destination_not_allowed' }, 400);
  }
  if (!ownsCoverKey(c, data.coverKey)) {
    return c.json({ error: 'invalid_cover_key' }, 400);
  }
  const unsafe = await unsafeDestination(c, data.destinationUrl);
  if (unsafe) return unsafe;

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
  const userId = c.get('userId')!;
  const [list, totals] = await Promise.all([
    listLinksForUser(c.env, userId),
    listTotalsForUser(c.env, userId),
  ]);
  // Totals ride along so the dashboard needs one request, not one per row.
  return c.json({
    links: list.map((link) => ({ ...link, ...(totals.get(link.id) ?? NO_TOTALS) })),
  });
});

links.get('/links/:id/stats', async (c) => {
  const link = await requireOwnedLink(c, c.req.param('id'));
  if (!link) return c.json({ error: 'not_found' }, 404);
  return c.json(await getLinkStats(c.env, link.id), 200);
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
  if (data.coverKey !== undefined && !ownsCoverKey(c, data.coverKey)) {
    return c.json({ error: 'invalid_cover_key' }, 400);
  }

  if (data.destinationUrl !== undefined && data.destinationUrl !== link.destinationUrl) {
    const unsafe = await unsafeDestination(c, data.destinationUrl);
    if (unsafe) return unsafe;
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

  await disableLink(c.env, link.id, { source: 'owner', reason: 'Deleted by its owner' });
  return c.json({ ok: true }, 200);
});

// Undo for the dashboard's "disable" (LNK-10). Only reverses a disable the
// owner made themselves; a link disabled by an admin, Web Risk or an
// account deletion answers 403 `disabled_by_linqlet` and stays off.
links.post('/links/:id/enable', async (c) => {
  const link = await requireOwnedLink(c, c.req.param('id'));
  if (!link) return c.json({ error: 'not_found' }, 404);
  if (link.status === 'active') return c.json(serializeLink(link), 200);

  if ((await lastDisableSource(c.env, link.id)) !== 'owner') {
    return c.json({ error: 'disabled_by_linqlet' }, 403);
  }
  // The allow-list or Web Risk may have changed since the link was made.
  if (!isAllowedDestination(link.destinationUrl)) {
    return c.json({ error: 'destination_not_allowed' }, 400);
  }
  const unsafe = await unsafeDestination(c, link.destinationUrl);
  if (unsafe) return unsafe;

  const enabled = await enableLink(c.env, link.id);
  return c.json(serializeLink(enabled!), 200);
});

links.post('/covers', async (c) => {
  const limited = await rateLimited(c, 'upload');
  if (limited) return limited;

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

// The editable design behind a cover (LNK-10). Addressed by the cover's
// uuid; the user id half of the key always comes from the session, so a
// caller can only ever read or write designs for their own covers.
const coverIdSchema = z.string().regex(/^[0-9a-f-]{36}$/);
const designSchema = z.object({
  templateId: z.string().min(1).max(50),
  fields: z.record(z.string(), z.unknown()),
});

function ownCoverKey(c: Context<AppBindings>): string | null {
  const id = coverIdSchema.safeParse(c.req.param('id'));
  return id.success ? `covers/${c.get('userId')}/${id.data}` : null;
}

links.put('/covers/:id/design', async (c) => {
  const coverKey = ownCoverKey(c);
  if (!coverKey) return c.json({ error: 'not_found' }, 404);

  const text = await c.req.text();
  if (text.length > MAX_DESIGN_BYTES) return c.json({ error: 'payload_too_large' }, 413);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return c.json({ error: 'invalid_input' }, 400);
  }
  const parsed = designSchema.safeParse(json);
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);

  await putDesign(c.env, coverKey, JSON.stringify(parsed.data));
  return c.json({ ok: true }, 200);
});

links.get('/covers/:id/design', async (c) => {
  const coverKey = ownCoverKey(c);
  if (!coverKey) return c.json({ error: 'not_found' }, 404);
  const design = await getDesign(c.env, coverKey);
  // Covers made before LNK-10 have no saved design.
  if (!design) return c.json({ error: 'not_found' }, 404);
  return c.body(design, 200, { 'content-type': 'application/json' });
});

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};

/**
 * HTMLRewriter hands back attribute values and text exactly as written in the
 * source, entities and all (`Tom &amp; Jerry`). Decode the common named ones
 * and every numeric one; leave anything unknown as written.
 */
function decodeEntities(value: string | null): string | null {
  if (value === null) return null;
  return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code =
        entity[1] === 'x' || entity[1] === 'X'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** og:image is often relative; resolve it against the page and keep only https. */
function absoluteHttpsUrl(value: string | null, base: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

const unfurlQuerySchema = z.object({ url: z.string().url() });
const UNFURL_TIMEOUT_MS = 3000;
const UNFURL_MAX_BYTES = 2 * 1024 * 1024;

links.get('/unfurl', async (c) => {
  const limited = await rateLimited(c, 'unfurl');
  if (limited) return limited;

  const parsed = unfurlQuerySchema.safeParse({ url: c.req.query('url') });
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);

  // Unfurl only what could become a link anyway. This is also the SSRF
  // guard: allow-listed destinations are https-only public SaaS hosts, so
  // no loopback/private-IP target can get through. (Redirects are followed;
  // a SaaS host redirecting to an internal address is out of scope.)
  if (!isAllowedDestination(parsed.data.url)) {
    return c.json({ error: 'destination_not_allowed' }, 400);
  }

  const target = new URL(parsed.data.url);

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
    .on('title', {
      text: (t) => {
        title = (title ?? '') + t.text;
      },
    })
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

  return c.json({
    // Casts: TS narrows these to `null` because it can't see the HTMLRewriter
    // callbacks above assigning them.
    title: decodeEntities((ogTitle as string | null) ?? (title as string | null))?.trim() || null,
    description: decodeEntities(description as string | null)?.trim() || null,
    image: absoluteHttpsUrl(decodeEntities(image as string | null), response.url || target.href),
  });
});
