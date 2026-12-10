import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { cover } from './cover';

const app = new Hono<AppBindings>().route('/', cover);

function envWithCovers(get: (key: string) => Promise<unknown>) {
  return { COVERS: { get } } as unknown as Env;
}

describe('GET /c/:slug/*', () => {
  it('serves the cover bytes with a long-lived cache header for a known slug', async () => {
    const object = {
      body: new ReadableStream(),
      httpEtag: '"abc"',
      writeHttpMetadata: vi.fn((headers: Headers) => headers.set('content-type', 'image/png')),
    };
    const env = envWithCovers(async () => object);

    const res = await app.request('/c/demo/1.png', {}, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('content-type')).toBe('image/png');
  });

  it('404s when the slug has no fixture', async () => {
    const env = envWithCovers(async () => null);
    const res = await app.request('/c/does-not-exist/1.png', {}, env);
    expect(res.status).toBe(404);
  });

  it('404s when the fixture exists but the R2 object is missing', async () => {
    const env = envWithCovers(async () => null);
    const res = await app.request('/c/demo/1.png', {}, env);
    expect(res.status).toBe(404);
  });
});
