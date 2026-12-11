import { env as rawEnv } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import type { Link } from '../lib/db';
import { links } from './links';

// Cast as in Task 2 Step 2 — @cloudflare/vitest-plugin's `cloudflare:test`
// has no ambient binding types.
const env = rawEnv as unknown as Env;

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
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/demo' }),
    }, env);
    expect(res.status).toBe(201);
    const body = await res.json<Link>();
    expect(body.destinationUrl).toBe('https://cal.com/demo');
    expect(body.slug).toMatch(/^[0-9A-Za-z]{7}$/);
  });

  it('rejects a destination not on the allow-list', async () => {
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://evil.example.com' }),
    }, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'destination_not_allowed' });
  });

  it('409s a caller-chosen slug that is already taken', async () => {
    const app = appAs('user_1');
    await app.request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/a', slug: 'dup-slug' }),
    }, env);
    const res = await app.request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/b', slug: 'dup-slug' }),
    }, env);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ error: 'slug_taken' });
  });

  it('400s a reserved slug', async () => {
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/x', slug: 'api' }),
    }, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'slug_reserved' });
  });

  it('400s an invalid body', async () => {
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'not-a-url' }),
    }, env);
    expect(res.status).toBe(400);
  });
});

describe('GET /api/links and /api/links/:id', () => {
  it('lists only the caller\'s own links', async () => {
    const owner = appAs('user_a');
    await owner.request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    await appAs('user_b').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/b' }) }, env);
    const res = await owner.request('/api/links', {}, env);
    const body = await res.json<{ links: Link[] }>();
    expect(body.links).toHaveLength(1);
    expect(body.links[0]?.destinationUrl).toBe('https://cal.com/a');
  });

  it('404s GET /api/links/:id for another user\'s link', async () => {
    const createRes = await appAs('user_a').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json<Link>();
    const res = await appAs('user_b').request(`/api/links/${id}`, {}, env);
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/links/:id', () => {
  it('404s for a non-owner', async () => {
    const createRes = await appAs('user_a').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json<Link>();
    const res = await appAs('user_b').request(`/api/links/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'nope' }) }, env);
    expect(res.status).toBe(404);
  });

  it('updates title/description for the owner', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json<Link>();
    const res = await owner.request(`/api/links/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'New title' }) }, env);
    expect(res.status).toBe(200);
    const body = await res.json<Link>();
    expect(body.title).toBe('New title');
  });
});

describe('DELETE /api/links/:id', () => {
  it('soft-disables for the owner', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json<Link>();
    const res = await owner.request(`/api/links/${id}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    const getRes = await owner.request(`/api/links/${id}`, {}, env);
    const body = await getRes.json<Link>();
    expect(body.status).toBe('disabled');
  });

  it('404s for a non-owner', async () => {
    const createRes = await appAs('user_a').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json<Link>();
    const res = await appAs('user_b').request(`/api/links/${id}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/covers', () => {
  it('stores the bytes in KV and returns a covers/:userId/:uuid key', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const res = await appAs('user_1').request('/api/covers', {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: bytes,
    }, env);
    expect(res.status).toBe(201);
    const { coverKey } = await res.json<{ coverKey: string }>();
    expect(coverKey).toMatch(/^covers\/user_1\/[0-9a-f-]{36}$/);
  });

  it('rejects an unsupported content type', async () => {
    const res = await appAs('user_1').request('/api/covers', {
      method: 'POST',
      headers: { 'content-type': 'image/gif' },
      body: new Uint8Array([1]),
    }, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'unsupported_media_type' });
  });

  it('rejects a body over 5 MB', async () => {
    const bytes = new Uint8Array(5 * 1024 * 1024 + 1);
    const res = await appAs('user_1').request('/api/covers', {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: bytes,
    }, env);
    expect(res.status).toBe(413);
    await expect(res.json()).resolves.toEqual({ error: 'payload_too_large' });
  });

  it('401s when signed out', async () => {
    const res = await appAs(undefined).request('/api/covers', {
      method: 'POST', headers: { 'content-type': 'image/png' }, body: new Uint8Array([1]),
    }, env);
    expect(res.status).toBe(401);
  });
});
