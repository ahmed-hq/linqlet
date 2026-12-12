import { env as rawEnv } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import type { Link } from '../lib/db';
import { links } from './links';

// Cast as in Task 2 Step 2 — @cloudflare/vitest-plugin's `cloudflare:test`
// has no ambient binding types.
const env = rawEnv as unknown as Env;

/** A well-formed cover key this user owns (the key check is by format and owner, not by KV contents). */
const coverFor = (userId: string) => `covers/${userId}/${crypto.randomUUID()}`;

function appAs(userId: string | undefined) {
  const app = new Hono<AppBindings>();
  app.use('*', async (c, next) => {
    if (userId) c.set('userId', userId);
    await next();
  });
  app.route('/api', links);
  return app;
}

describe('links API auth', () => {
  it('401s every route when signed out', async () => {
    const res = await appAs(undefined).request('/api/links', {}, env);
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({ error: 'unauthorized' });
  });
});

describe('POST /api/links', () => {
  it('creates a link for an allow-listed destination', async () => {
    const res = await appAs('user_1').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          coverKey: coverFor('user_1'),
          destinationUrl: 'https://cal.com/demo',
        }),
      },
      env,
    );
    expect(res.status).toBe(201);
    const body = await res.json<Link>();
    expect(body.destinationUrl).toBe('https://cal.com/demo');
    expect(body.slug).toMatch(/^[0-9A-Za-z]{7}$/);
  });

  it('requires a cover: a link without one would serve a broken card', async () => {
    const res = await appAs('user_1').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ destinationUrl: 'https://cal.com/demo' }),
      },
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'invalid_input' });
  });

  it('rejects a destination not on the allow-list', async () => {
    const res = await appAs('user_1').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          coverKey: coverFor('user_1'),
          destinationUrl: 'https://evil.example.com',
        }),
      },
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'destination_not_allowed' });
  });

  it('409s a caller-chosen slug that is already taken', async () => {
    const app = appAs('user_1');
    await app.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          coverKey: coverFor('user_1'),
          destinationUrl: 'https://cal.com/a',
          slug: 'dup-slug',
        }),
      },
      env,
    );
    const res = await app.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          coverKey: coverFor('user_1'),
          destinationUrl: 'https://cal.com/b',
          slug: 'dup-slug',
        }),
      },
      env,
    );
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ error: 'slug_taken' });
  });

  it('400s a reserved slug', async () => {
    const res = await appAs('user_1').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          coverKey: coverFor('user_1'),
          destinationUrl: 'https://cal.com/x',
          slug: 'api',
        }),
      },
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'slug_reserved' });
  });

  it('400s an invalid body', async () => {
    const res = await appAs('user_1').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_1'), destinationUrl: 'not-a-url' }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });
});

describe('GET /api/links and /api/links/:id', () => {
  it("lists only the caller's own links", async () => {
    const owner = appAs('user_a');
    await owner.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    await appAs('user_b').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_b'), destinationUrl: 'https://cal.com/b' }),
      },
      env,
    );
    const res = await owner.request('/api/links', {}, env);
    const body = await res.json<{ links: Link[] }>();
    expect(body.links).toHaveLength(1);
    expect(body.links[0]?.destinationUrl).toBe('https://cal.com/a');
  });

  it("404s GET /api/links/:id for another user's link", async () => {
    const createRes = await appAs('user_a').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await appAs('user_b').request(`/api/links/${id}`, {}, env);
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/links/:id', () => {
  it('404s for a non-owner', async () => {
    const createRes = await appAs('user_a').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await appAs('user_b').request(
      `/api/links/${id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'nope' }),
      },
      env,
    );
    expect(res.status).toBe(404);
  });

  it('updates title/description for the owner', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await owner.request(
      `/api/links/${id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'New title' }),
      },
      env,
    );
    expect(res.status).toBe(200);
    const body = await res.json<Link>();
    expect(body.title).toBe('New title');
  });

  it('400s a body containing slug (PATCH cannot change the slug)', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await owner.request(
      `/api/links/${id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug: 'new-slug' }),
      },
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'invalid_input' });
  });

  it('400s a coverKey not scoped to the caller', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await owner.request(
      `/api/links/${id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: 'covers/user_b/123e4567-e89b-12d3-a456-426614174000' }),
      },
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'invalid_cover_key' });
  });

  it('accepts a coverKey scoped to the caller', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await owner.request(
      `/api/links/${id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: 'covers/user_a/123e4567-e89b-12d3-a456-426614174000' }),
      },
      env,
    );
    expect(res.status).toBe(200);
    const body = await res.json<Link>();
    expect(body.coverKey).toBe('covers/user_a/123e4567-e89b-12d3-a456-426614174000');
  });
});

describe('POST /api/links with a coverKey', () => {
  it('stores a coverKey scoped to the caller', async () => {
    const key = 'covers/user_c/123e4567-e89b-12d3-a456-426614174000';
    const res = await appAs('user_c').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ destinationUrl: 'https://cal.com/c', coverKey: key }),
      },
      env,
    );
    expect(res.status).toBe(201);
    expect((await res.json<Link>()).coverKey).toBe(key);
  });

  it("rejects another user's coverKey", async () => {
    const res = await appAs('user_c').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          destinationUrl: 'https://cal.com/c',
          coverKey: 'covers/user_d/123e4567-e89b-12d3-a456-426614174000',
        }),
      },
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'invalid_cover_key' });
  });
});

describe('DELETE /api/links/:id', () => {
  it('soft-disables for the owner', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await owner.request(`/api/links/${id}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    const getRes = await owner.request(`/api/links/${id}`, {}, env);
    const body = await getRes.json<Link>();
    expect(body.status).toBe('disabled');
  });

  it('404s for a non-owner', async () => {
    const createRes = await appAs('user_a').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: coverFor('user_a'), destinationUrl: 'https://cal.com/a' }),
      },
      env,
    );
    const { id } = await createRes.json<Link>();
    const res = await appAs('user_b').request(`/api/links/${id}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/covers', () => {
  it('stores the bytes in KV and returns a covers/:userId/:uuid key', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const res = await appAs('user_1').request(
      '/api/covers',
      {
        method: 'POST',
        headers: { 'content-type': 'image/png' },
        body: bytes,
      },
      env,
    );
    expect(res.status).toBe(201);
    const { coverKey } = await res.json<{ coverKey: string }>();
    expect(coverKey).toMatch(/^covers\/user_1\/[0-9a-f-]{36}$/);
  });

  it('rejects an unsupported content type', async () => {
    const res = await appAs('user_1').request(
      '/api/covers',
      {
        method: 'POST',
        headers: { 'content-type': 'image/gif' },
        body: new Uint8Array([1]),
      },
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'unsupported_media_type' });
  });

  it('rejects a body over 5 MB', async () => {
    const bytes = new Uint8Array(5 * 1024 * 1024 + 1);
    const res = await appAs('user_1').request(
      '/api/covers',
      {
        method: 'POST',
        headers: { 'content-type': 'image/png' },
        body: bytes,
      },
      env,
    );
    expect(res.status).toBe(413);
    await expect(res.json()).resolves.toEqual({ error: 'payload_too_large' });
  });

  it('401s when signed out', async () => {
    const res = await appAs(undefined).request(
      '/api/covers',
      {
        method: 'POST',
        headers: { 'content-type': 'image/png' },
        body: new Uint8Array([1]),
      },
      env,
    );
    expect(res.status).toBe(401);
  });
});

const SAMPLE_HTML = `<!doctype html><html><head>
  <title>Fallback Title</title>
  <meta property="og:title" content="OG Title">
  <meta property="og:description" content="OG description">
  <meta property="og:image" content="https://example.com/cover.png">
</head><body></body></html>`;

// The brief's original test used `fetchMock` from `cloudflare:test`, an
// undici `MockAgent` re-exported by `@cloudflare/vitest-pool-workers`.
// Task 1 moved this project to `@cloudflare/vitest-pool-workers`'s renamed
// successor, `@cloudflare/vitest-plugin` (v1.11.3) — and that package does
// not re-export `fetchMock`/`MockAgent` at all: `grep -r fetchMock
// node_modules/@cloudflare/vitest-plugin` finds nothing, and its
// `cloudflare:test` shim (dist/worker/lib/cloudflare/test.mjs) re-exports
// only the non-fetch test APIs (env, SELF, D1 migrations, Durable Object
// helpers, etc.) from `cloudflare:test-internal`. So instead of intercepting
// requests through undici, these tests mock the Worker's own global
// `fetch` directly with `vi.spyOn` — the route under test calls the global
// `fetch()`, and these tests run inside real workerd via the Vitest
// integration, so `vi.spyOn(globalThis, 'fetch')` observes and replaces it
// the same way `fetchMock` would have.
describe('GET /api/unfurl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts og:title/description/image, preferring them over <title>', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(SAMPLE_HTML, { status: 200, headers: { 'content-type': 'text/html' } }),
      );
    const res = await appAs('user_1').request('/api/unfurl?url=https://cal.com/demo', {}, env);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      title: 'OG Title',
      description: 'OG description',
      image: 'https://example.com/cover.png',
    });
    expect(fetchSpy).toHaveBeenCalledOnce();
  });

  it('rejects a destination not on the allow-list without making a request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    for (const url of [
      'https://example.com/',
      'http://127.0.0.1/',
      'http://localhost:8080/',
      'http://[::1]/',
      'http://cal.com/x',
    ]) {
      const res = await appAs('user_1').request(
        `/api/unfurl?url=${encodeURIComponent(url)}`,
        {},
        env,
      );
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toEqual({ error: 'destination_not_allowed' });
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('resolves a relative og:image against the page URL', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<meta property="og:image" content="/img/c.png"><title> Hi </title>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    );
    const res = await appAs('user_1').request('/api/unfurl?url=https://cal.com/ahmed', {}, env);
    await expect(res.json()).resolves.toEqual({
      title: 'Hi',
      description: null,
      image: 'https://cal.com/img/c.png',
    });
  });

  it('decodes HTML entities in the title, description and image URL', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        '<title>Tom &amp; Jerry</title>' +
          '<meta name="description" content="It&#39;s &quot;fine&quot; &lt;3 &#x2014; ok">' +
          '<meta property="og:image" content="https://cal.com/og?a=1&amp;b=2">',
        { status: 200, headers: { 'content-type': 'text/html' } },
      ),
    );
    const res = await appAs('user_1').request('/api/unfurl?url=https://cal.com/ahmed', {}, env);
    await expect(res.json()).resolves.toEqual({
      title: 'Tom & Jerry',
      description: 'It\'s "fine" <3 \u2014 ok',
      image: 'https://cal.com/og?a=1&b=2',
    });
  });

  it('502s with unfurl_failed when the body stream rejects mid-read (e.g. the abort timeout firing after fetch resolved)', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('<html>'));
      },
      pull(controller) {
        // Errors the stream synchronously, the same observable outcome as
        // `AbortSignal.timeout` tearing down the response body mid-read,
        // without leaving a rejected pull-algorithm promise dangling.
        controller.error(new Error('aborted'));
      },
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(body, { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    const res = await appAs('user_1').request('/api/unfurl?url=https://cal.com/demo', {}, env);
    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toEqual({ error: 'unfurl_failed' });
  });

  it('400s a missing/invalid url param', async () => {
    const res = await appAs('user_1').request('/api/unfurl', {}, env);
    expect(res.status).toBe(400);
  });

  it('401s when signed out', async () => {
    const res = await appAs(undefined).request('/api/unfurl?url=https://cal.com/demo', {}, env);
    expect(res.status).toBe(401);
  });
});

describe('LNK-9 safety on links', () => {
  const unsafeEnv: Env = { ...env, WEB_RISK_API_KEY: 'test-key' };

  afterEach(() => vi.restoreAllMocks());

  it('rejects a destination Google Web Risk flags', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ threat: { threatTypes: ['SOCIAL_ENGINEERING'] } })),
    );
    const res = await appAs('user_safety').request(
      '/api/links',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          coverKey: coverFor('user_safety'),
          destinationUrl: 'https://docs.google.com/forms/d/phish',
        }),
      },
      unsafeEnv,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'destination_unsafe' });
  });

  it('returns a friendly 429 after 20 links in an hour', async () => {
    const app = appAs('user_ratelimit');
    const create = () =>
      app.request(
        '/api/links',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            coverKey: coverFor('user_ratelimit'),
            destinationUrl: 'https://cal.com/a',
          }),
        },
        env,
      );
    for (let i = 0; i < 20; i++) expect((await create()).status).toBe(201);
    const res = await create();
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
    await expect(res.json()).resolves.toMatchObject({
      error: 'rate_limited',
      message: expect.stringContaining('Try again in'),
    });
  });
});
