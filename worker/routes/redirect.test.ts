import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { redirect } from './redirect';

const app = new Hono<AppBindings>().route('/', redirect);
const env = {} as Env;

const TWITTERBOT = 'Mozilla/5.0 Twitterbot/1.0';
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

describe('GET /:slug', () => {
  it('serves the card to a crawler UA with no redirect', async () => {
    const res = await app.request('/demo', { headers: { 'User-Agent': TWITTERBOT } }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
    const body = await res.text();
    expect(body).toContain('summary_large_image');
  });

  it('302s a person UA straight to the destination with no-store', async () => {
    const res = await app.request(
      '/demo',
      { headers: { 'User-Agent': BROWSER }, redirect: 'manual' },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://cal.com/demo');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('302s a HEAD request from a person the same way', async () => {
    const res = await app.request(
      '/demo',
      { method: 'HEAD', headers: { 'User-Agent': BROWSER }, redirect: 'manual' },
      env,
    );
    expect(res.status).toBe(302);
  });

  it('404s an unknown slug for both a crawler and a person', async () => {
    for (const ua of [TWITTERBOT, BROWSER]) {
      const res = await app.request('/nope', { headers: { 'User-Agent': ua } }, env);
      expect(res.status).toBe(404);
    }
  });

  it('410s a disabled slug for both a crawler and a person', async () => {
    for (const ua of [TWITTERBOT, BROWSER]) {
      const res = await app.request(
        '/demo-disabled',
        { headers: { 'User-Agent': ua }, redirect: 'manual' },
        env,
      );
      expect(res.status).toBe(410);
    }
  });

  it('treats a missing User-Agent as a person', async () => {
    const res = await app.request('/demo', { redirect: 'manual' }, env);
    expect(res.status).toBe(302);
  });

  it('redirects a person on a trailing-slash slug the same as without one', async () => {
    const res = await app.request(
      '/demo/',
      { headers: { 'User-Agent': BROWSER }, redirect: 'manual' },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://cal.com/demo');
  });

  it('serves the card to a crawler on a trailing-slash slug the same as without one', async () => {
    const res = await app.request('/demo/', { headers: { 'User-Agent': TWITTERBOT } }, env);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('summary_large_image');
  });

  it('always emits an https:// image and canonical URL, even over an http request', async () => {
    const res = await app.request(
      'http://example.com/demo',
      { headers: { 'User-Agent': TWITTERBOT } },
      env,
    );
    const body = await res.text();
    expect(body).toContain('content="https://example.com/demo"');
    expect(body).toContain('content="https://example.com/c/demo/1.png"');
    expect(body).not.toContain('http://example.com');
  });
});
