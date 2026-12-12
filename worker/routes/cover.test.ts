import { env as rawEnv } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { cover } from './cover';

const app = new Hono<AppBindings>().route('/', cover);

// `cloudflare:test`'s `env` has no ambient binding types under
// @cloudflare/vitest-plugin (no `ProvidedEnv` augmentation) — cast to this
// project's own `Env` (worker/lib/env.ts), the single source of truth.
const env = rawEnv as unknown as Env;

async function seedLink(overrides: Partial<Record<string, unknown>> = {}) {
  const row = {
    id: 'link_1',
    slug: 'demo',
    domain: null,
    user_id: 'user_1',
    destination_url: 'https://cal.com/demo',
    title: 'Book time with me',
    description: 'Grab 15 minutes on my calendar.',
    cover_key: 'fixtures/demo.png',
    cover_version: 1,
    status: 'active',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
  await env.DB.prepare(
    `INSERT INTO links (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
    .bind(
      row.id,
      row.slug,
      row.domain,
      row.user_id,
      row.destination_url,
      row.title,
      row.description,
      row.cover_key,
      row.cover_version,
      row.status,
      row.created_at,
      row.updated_at,
    )
    .run();
  return row;
}

// This installed version of @cloudflare/vitest-plugin does not reset D1 or
// KV storage between individual `it()` blocks within a file (only between
// test files), so clear both ourselves — each case below seeds only what it
// needs.
beforeEach(async () => {
  await env.DB.exec('DELETE FROM links');
  await env.COVERS.delete('fixtures/demo.png');
});

describe('GET /c/:slug/*', () => {
  it('serves the cover bytes with a long-lived cache header for a known slug', async () => {
    await seedLink();
    await env.COVERS.put('fixtures/demo.png', new Uint8Array([1, 2, 3]).buffer, {
      metadata: { contentType: 'image/png' },
    });

    const res = await app.request('/c/demo/1.png', {}, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('content-type')).toBe('image/png');
  });

  it('404s when the slug has no fixture', async () => {
    const res = await app.request('/c/does-not-exist/1.png', {}, env);
    expect(res.status).toBe(404);
  });

  it('404s when the fixture exists but the KV entry is missing', async () => {
    await seedLink();
    const res = await app.request('/c/demo/1.png', {}, env);
    expect(res.status).toBe(404);
  });

  it('410s for a disabled link even when the cover bytes still exist', async () => {
    await seedLink({ status: 'disabled' });
    await env.COVERS.put('fixtures/demo.png', new Uint8Array([1, 2, 3]).buffer, {
      metadata: { contentType: 'image/png' },
    });
    const res = await app.request('/c/demo/1.png', {}, env);
    expect(res.status).toBe(410);
  });
});
