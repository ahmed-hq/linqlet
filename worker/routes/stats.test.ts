import { env as rawEnv } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import type { Link } from '../lib/db';
import { links } from './links';
import { redirect } from './redirect';

// LNK-11: recording on the redirect route, and the stats API.
const env = rawEnv as unknown as Env;
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const TWITTERBOT = 'Mozilla/5.0 Twitterbot/1.0';

function appAs(userId: string | undefined) {
  const app = new Hono<AppBindings>();
  app.use('*', async (c, next) => {
    if (userId) c.set('userId', userId);
    await next();
  });
  app.route('/api', links);
  app.route('/', redirect);
  return app;
}

/** An ExecutionContext that remembers what the Worker deferred. */
function executionContext() {
  const pending: Promise<unknown>[] = [];
  return {
    ctx: {
      waitUntil: (p: Promise<unknown>) => void pending.push(p),
      passThroughOnException: () => {},
    } as unknown as ExecutionContext,
    settled: () => Promise.all(pending),
    count: () => pending.length,
  };
}

async function createLink(app: Hono<AppBindings>, slug: string): Promise<Link> {
  const upload = await app.request(
    '/api/covers',
    { method: 'POST', headers: { 'content-type': 'image/png' }, body: new Uint8Array([1, 2]) },
    env,
  );
  const { coverKey } = await upload.json<{ coverKey: string }>();
  const res = await app.request(
    '/api/links',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        destinationUrl: 'https://cal.com/stats',
        slug,
        coverKey,
      }),
    },
    env,
  );
  expect(res.status).toBe(201);
  return res.json<Link>();
}

const getStats = (app: Hono<AppBindings>, id: string) =>
  app.request(`/api/links/${id}/stats`, {}, env);

describe('recording from the redirect route', () => {
  it('counts a person’s click after the redirect, via waitUntil', async () => {
    const app = appAs('user_stats');
    const link = await createLink(app, 'stats-click');
    const exec = executionContext();

    const res = await app.request(
      '/stats-click',
      { headers: { 'User-Agent': BROWSER, Referer: 'https://t.co/abc' }, redirect: 'manual' },
      env,
      exec.ctx,
    );
    // The redirect itself is untouched...
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://cal.com/stats');
    // ...and the write was deferred, not awaited.
    expect(exec.count()).toBe(1);
    await exec.settled();

    const stats = await (
      await getStats(app, link.id)
    ).json<{
      clicks: number;
      cards: number;
      referrers: { host: string }[];
    }>();
    expect(stats.clicks).toBe(1);
    expect(stats.cards).toBe(0);
    expect(stats.referrers[0]?.host).toBe('t.co');
  });

  it('counts a crawler as "card fetched", not as a click, and still serves the card', async () => {
    const app = appAs('user_stats');
    const link = await createLink(app, 'stats-card');
    const exec = executionContext();

    const res = await app.request(
      '/stats-card',
      { headers: { 'User-Agent': TWITTERBOT } },
      env,
      exec.ctx,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
    await exec.settled();

    const stats = await (await getStats(app, link.id)).json<{ clicks: number; cards: number }>();
    expect(stats).toMatchObject({ clicks: 0, cards: 1 });
  });

  it('does not count HEAD requests or disabled links', async () => {
    const app = appAs('user_stats');
    const link = await createLink(app, 'stats-skip');
    const exec = executionContext();

    await app.request(
      '/stats-skip',
      { method: 'HEAD', headers: { 'User-Agent': BROWSER } },
      env,
      exec.ctx,
    );
    await app.request('/api/links/' + link.id, { method: 'DELETE' }, env);
    const gone = await app.request(
      '/stats-skip',
      { headers: { 'User-Agent': BROWSER } },
      env,
      exec.ctx,
    );
    expect(gone.status).toBe(410);
    expect(exec.count()).toBe(0);
  });

  it('still redirects when recording fails', async () => {
    const app = appAs('user_stats');
    await createLink(app, 'stats-fail');
    const exec = executionContext();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = {
      ...env,
      DB: {
        prepare: (sql: string) => env.DB.prepare(sql),
        batch: () => Promise.reject(new Error('d1 down')),
      },
    } as unknown as Env;

    const res = await app.request(
      '/stats-fail',
      { headers: { 'User-Agent': BROWSER }, redirect: 'manual' },
      broken,
      exec.ctx,
    );
    await exec.settled();
    expect(res.status).toBe(302);
    expect(error).toHaveBeenCalledWith('[analytics]', expect.any(Error));
    error.mockRestore();
  });
});

describe('GET /api/links/:id/stats and the list totals', () => {
  it('returns the stats to the owner and 404s for anyone else', async () => {
    const owner = appAs('user_owner_stats');
    const link = await createLink(owner, 'stats-own');
    const res = await getStats(owner, link.id);
    expect(res.status).toBe(200);
    const body = await res.json<{ clicks: number; daily: unknown[] }>();
    expect(body.clicks).toBe(0);
    expect(body.daily).toHaveLength(30);

    expect((await getStats(appAs('user_other_stats'), link.id)).status).toBe(404);
    expect((await getStats(appAs(undefined), link.id)).status).toBe(401);
  });

  it('puts clicks, cards and last click on each link in the list', async () => {
    const app = appAs('user_list_stats');
    const clicked = await createLink(app, 'stats-list-a');
    const quiet = await createLink(app, 'stats-list-b');
    const exec = executionContext();
    await app.request(
      '/stats-list-a',
      { headers: { 'User-Agent': BROWSER }, redirect: 'manual' },
      env,
      exec.ctx,
    );
    await app.request('/stats-list-a', { headers: { 'User-Agent': TWITTERBOT } }, env, exec.ctx);
    await exec.settled();

    const { links: list } = await (
      await app.request('/api/links', {}, env)
    ).json<{
      links: (Link & { clicks: number; cards: number; lastClickAt: string | null })[];
    }>();
    const a = list.find((l) => l.id === clicked.id)!;
    const b = list.find((l) => l.id === quiet.id)!;
    expect(a).toMatchObject({ clicks: 1, cards: 1 });
    expect(a.lastClickAt).not.toBeNull();
    expect(b).toMatchObject({ clicks: 0, cards: 0, lastClickAt: null });
  });
});
