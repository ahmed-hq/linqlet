import { env as rawEnv } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { report } from './report';
import { RATE_LIMITS } from '../lib/safety';

const env = rawEnv as unknown as Env;
const app = new Hono<AppBindings>().route('/', report);

function submit(fields: Record<string, string>, ip = '1.2.3.4') {
  return app.request(
    '/report/demo',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'cf-connecting-ip': ip,
      },
      body: new URLSearchParams(fields).toString(),
    },
    env,
  );
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM links');
  await env.DB.exec('DELETE FROM reports');
  await env.DB.exec('DELETE FROM rate_limits');
  await env.DB.prepare(
    `INSERT INTO links (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status, created_at, updated_at)
     VALUES ('link_1', 'demo', NULL, 'user_1', 'https://cal.com/demo', '', '', NULL, 1, 'active', '2026-01-01', '2026-01-01')`,
  ).run();
});

describe('/report/:slug', () => {
  it('shows a plain form with the destination', async () => {
    const res = await app.request('/report/demo', {}, env);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('https://cal.com/demo');
    expect(html).toContain('<form method="post">');
  });

  it('404s an unknown slug', async () => {
    expect((await app.request('/report/nope', {}, env)).status).toBe(404);
  });

  it('stores a report in D1', async () => {
    const res = await submit({ reason: 'phishing', details: 'fake login', email: 'r@example.com' });
    expect(res.status).toBe(201);
    const row = await env.DB.prepare(
      'SELECT link_id, slug, reason, details, email, status FROM reports',
    ).first();
    expect(row).toEqual({
      link_id: 'link_1',
      slug: 'demo',
      reason: 'phishing',
      details: 'fake login',
      email: 'r@example.com',
      status: 'open',
    });
  });

  it('400s a missing reason and keeps the email optional', async () => {
    expect((await submit({ details: 'x' })).status).toBe(400);
    expect((await submit({ reason: 'spam', email: '' })).status).toBe(201);
  });

  it('rate-limits reports per IP with a friendly message', async () => {
    for (let i = 0; i < RATE_LIMITS.report.limit; i++) {
      expect((await submit({ reason: 'spam' }, '9.9.9.9')).status).toBe(201);
    }
    const res = await submit({ reason: 'spam' }, '9.9.9.9');
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
    expect(await res.text()).toContain('going a bit fast');
  });
});
