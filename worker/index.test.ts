import { describe, expect, it, vi } from 'vitest';
import { app } from './index';
import type { Env } from './lib/env';

const env = { APP_ENV: 'test' } as Env;

describe('worker', () => {
  it('answers /api/health', async () => {
    const res = await app.request('/api/health', {}, env);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, env: 'test' });
  });

  it('404s an unknown api route as JSON', async () => {
    const res = await app.request('/api/nope', {}, env);

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({ error: 'not_found' });
  });

  it('falls through to ASSETS for a path the Worker does not own', async () => {
    const fetchAssets = vi.fn(async () => new Response('spa-shell', { status: 200 }));
    const envWithAssets = { APP_ENV: 'test', ASSETS: { fetch: fetchAssets } } as unknown as Env;

    const res = await app.request('/robots.txt', {}, envWithAssets);

    expect(fetchAssets).toHaveBeenCalledOnce();
    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toBe('spa-shell');
  });

  it('still 404s an unknown api route as JSON without touching ASSETS', async () => {
    const fetchAssets = vi.fn();
    const envWithAssets = { APP_ENV: 'test', ASSETS: { fetch: fetchAssets } } as unknown as Env;

    const res = await app.request('/api/nope', {}, envWithAssets);

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({ error: 'not_found' });
    expect(fetchAssets).not.toHaveBeenCalled();
  });

  it.each(['/app', '/app/', '/app/links/abc'])('serves the SPA shell at %s', async (path) => {
    const fetchAssets = vi.fn(async () => new Response('spa-shell', { status: 200 }));
    const envWithAssets = { APP_ENV: 'test', ASSETS: { fetch: fetchAssets } } as unknown as Env;

    const res = await app.request(path, {}, envWithAssets);

    expect(fetchAssets).toHaveBeenCalledOnce();
    await expect(res.text()).resolves.toBe('spa-shell');
  });
});
