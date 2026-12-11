import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { cover } from './cover';

const app = new Hono<AppBindings>().route('/', cover);

function envWithCovers(getWithMetadata: (key: string) => Promise<{ value: unknown; metadata: unknown }>) {
  return { COVERS: { getWithMetadata } } as unknown as Env;
}

describe('GET /c/:slug/*', () => {
  it('serves the cover bytes with a long-lived cache header for a known slug', async () => {
    const env = envWithCovers(async () => ({
      value: new ReadableStream(),
      metadata: { contentType: 'image/png' },
    }));

    const res = await app.request('/c/demo/1.png', {}, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('content-type')).toBe('image/png');
  });

  it('404s when the slug has no fixture', async () => {
    const env = envWithCovers(async () => ({ value: null, metadata: null }));
    const res = await app.request('/c/does-not-exist/1.png', {}, env);
    expect(res.status).toBe(404);
  });

  it('404s when the fixture exists but the KV entry is missing', async () => {
    const env = envWithCovers(async () => ({ value: null, metadata: null }));
    const res = await app.request('/c/demo/1.png', {}, env);
    expect(res.status).toBe(404);
  });
});
