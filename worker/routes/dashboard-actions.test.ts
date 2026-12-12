import { env as rawEnv } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import type { Link } from '../lib/db';
import { disableLink } from '../lib/db';
import { links } from './links';
import { redirect } from './redirect';

// LNK-10: the API behind the dashboard's edit, duplicate and disable/undo.
const env = rawEnv as unknown as Env;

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

async function uploadCover(app: Hono<AppBindings>): Promise<string> {
  const res = await app.request(
    '/api/covers',
    { method: 'POST', headers: { 'content-type': 'image/png' }, body: new Uint8Array([1, 2]) },
    env,
  );
  return (await res.json<{ coverKey: string }>()).coverKey;
}

async function createLink(app: Hono<AppBindings>, body: Record<string, unknown>): Promise<Link> {
  const res = await app.request(
    '/api/links',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        destinationUrl: 'https://cal.com/dash',
        coverKey: await uploadCover(app),
        ...body,
      }),
    },
    env,
  );
  expect(res.status).toBe(201);
  return res.json<Link>();
}

const coverId = (key: string) => key.split('/').pop()!;

describe('editing a cover', () => {
  it('bumps cover_version, and the crawler card serves the new image URL', async () => {
    const app = appAs('user_edit');
    const link = await createLink(app, { coverKey: await uploadCover(app), slug: 'edit-me' });
    expect(link.coverVersion).toBe(1);

    const res = await app.request(
      `/api/links/${link.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ coverKey: await uploadCover(app) }),
      },
      env,
    );
    expect((await res.json<Link>()).coverVersion).toBe(2);

    const card = await app.request(
      '/edit-me',
      { headers: { 'User-Agent': 'Mozilla/5.0 Twitterbot/1.0' } },
      env,
    );
    const html = await card.text();
    expect(html).toContain('/c/edit-me/2.png');
    expect(html).not.toContain('/c/edit-me/1.png');
  });
});

describe('cover designs', () => {
  const design = { templateId: 'intro', fields: { name: 'Ahmed', accentColor: '#000' } };

  it('round-trips a design for the caller’s own cover', async () => {
    const app = appAs('user_design');
    const id = coverId(await uploadCover(app));
    const put = await app.request(
      `/api/covers/${id}/design`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(design),
      },
      env,
    );
    expect(put.status).toBe(200);
    const get = await app.request(`/api/covers/${id}/design`, {}, env);
    expect(get.status).toBe(200);
    await expect(get.json()).resolves.toEqual(design);
  });

  it('never reads another user’s design (the key is scoped by the session)', async () => {
    const id = coverId(await uploadCover(appAs('user_owner')));
    await appAs('user_owner').request(
      `/api/covers/${id}/design`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(design),
      },
      env,
    );
    const res = await appAs('user_other').request(`/api/covers/${id}/design`, {}, env);
    expect(res.status).toBe(404);
  });

  it('404s a cover with no saved design and 400s a malformed one', async () => {
    const app = appAs('user_design');
    const id = coverId(await uploadCover(app));
    expect((await app.request(`/api/covers/${id}/design`, {}, env)).status).toBe(404);
    const bad = await app.request(
      `/api/covers/${id}/design`,
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"fields":1}' },
      env,
    );
    expect(bad.status).toBe(400);
  });

  it('404s a malformed cover id and 401s when signed out', async () => {
    expect((await appAs('user_design').request('/api/covers/../design', {}, env)).status).toBe(404);
    const id = '00000000-0000-0000-0000-000000000000';
    expect((await appAs(undefined).request(`/api/covers/${id}/design`, {}, env)).status).toBe(401);
  });
});

describe('POST /api/links/:id/enable (undo disable)', () => {
  it('re-activates a link its owner disabled', async () => {
    const app = appAs('user_undo');
    const link = await createLink(app, {});
    await app.request(`/api/links/${link.id}`, { method: 'DELETE' }, env);

    const res = await app.request(`/api/links/${link.id}/enable`, { method: 'POST' }, env);
    expect(res.status).toBe(200);
    expect((await res.json<Link>()).status).toBe('active');
  });

  it('refuses to undo a disable Linqlet made (admin, Web Risk)', async () => {
    const app = appAs('user_undo');
    const link = await createLink(app, {});
    await app.request(`/api/links/${link.id}`, { method: 'DELETE' }, env);
    await disableLink(env, link.id, { source: 'admin', reason: 'Phishing report' });

    const res = await app.request(`/api/links/${link.id}/enable`, { method: 'POST' }, env);
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: 'disabled_by_linqlet' });
  });

  it('404s for a non-owner', async () => {
    const link = await createLink(appAs('user_undo'), {});
    await appAs('user_undo').request(`/api/links/${link.id}`, { method: 'DELETE' }, env);
    const res = await appAs('user_x').request(
      `/api/links/${link.id}/enable`,
      { method: 'POST' },
      env,
    );
    expect(res.status).toBe(404);
  });
});

describe('duplicating a link', () => {
  it('can reuse the original’s cover key, so it shares the cover and its design', async () => {
    const app = appAs('user_dup');
    const coverKey = await uploadCover(app);
    const original = await createLink(app, { coverKey, title: 'Book a call' });
    const copy = await createLink(app, { coverKey: original.coverKey, title: original.title });
    expect(copy.id).not.toBe(original.id);
    expect(copy.slug).not.toBe(original.slug);
    expect(copy.coverKey).toBe(coverKey);
  });
});
