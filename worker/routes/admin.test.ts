import { env as rawEnv } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { admin } from './admin';
import { redirect } from './redirect';

const env: Env = { ...(rawEnv as unknown as Env), ADMIN_EMAILS: 'Boss@Example.com, other@x.com' };

function appAs(userId: string | undefined) {
  return new Hono<AppBindings>()
    .use('*', async (c, next) => {
      if (userId) c.set('userId', userId);
      await next();
    })
    .route('/api', admin)
    .route('/', redirect);
}

const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

beforeEach(async () => {
  for (const table of ['links', 'reports', 'disable_log', '"session"', '"user"']) {
    await env.DB.exec(`DELETE FROM ${table}`);
  }
  const now = new Date().toISOString();
  for (const [id, email] of [
    ['admin_1', 'boss@example.com'],
    ['user_1', 'someone@example.com'],
  ]) {
    await env.DB.prepare(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES (?, ?, ?, 1, ?, ?)`,
    )
      .bind(id, id, email, now, now)
      .run();
  }
  await env.DB.prepare(
    `INSERT INTO links (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status, created_at, updated_at)
     VALUES ('link_1', 'bad-link', NULL, 'user_1', 'https://cal.com/x', '', '', NULL, 1, 'active', ?, ?)`,
  )
    .bind(now, now)
    .run();
  await env.DB.prepare(
    `INSERT INTO reports (id, link_id, slug, reason, details, email, status, created_at)
     VALUES ('r1', 'link_1', 'bad-link', 'phishing', 'looks fake', NULL, 'open', ?)`,
  )
    .bind(now)
    .run();
});

describe('admin gate', () => {
  it('401s signed out and 403s a non-admin', async () => {
    expect((await appAs(undefined).request('/api/admin/reports', {}, env)).status).toBe(401);
    expect((await appAs('user_1').request('/api/admin/reports', {}, env)).status).toBe(403);
  });
});

describe('admin actions', () => {
  it('lists open reports with the link and owner', async () => {
    const res = await appAs('admin_1').request('/api/admin/reports', {}, env);
    expect(res.status).toBe(200);
    const body = await res.json<{ reports: { id: string; link: { ownerEmail: string } }[] }>();
    expect(body.reports).toHaveLength(1);
    expect(body.reports[0]).toMatchObject({
      id: 'r1',
      reason: 'phishing',
      link: { id: 'link_1', ownerEmail: 'someone@example.com', status: 'active' },
    });
  });

  it('disables a link: it 410s right away and the disable is logged', async () => {
    const res = await appAs('admin_1').request(
      '/api/admin/links/link_1/disable',
      post({ reason: 'Phishing report r1' }),
      env,
    );
    expect(res.status).toBe(200);
    const visit = await appAs(undefined).request('/bad-link', {}, env);
    expect(visit.status).toBe(410);
    const log = await env.DB.prepare('SELECT source, reason FROM disable_log').first();
    expect(log).toEqual({ source: 'admin', reason: 'Phishing report r1' });
    const report = await env.DB.prepare(`SELECT status FROM reports WHERE id = 'r1'`).first();
    expect(report).toEqual({ status: 'resolved' });
  });

  it('requires a reason to disable', async () => {
    const res = await appAs('admin_1').request('/api/admin/links/link_1/disable', post({}), env);
    expect(res.status).toBe(400);
  });

  it('disables a user: soft-deletes them and turns off their links', async () => {
    const res = await appAs('admin_1').request(
      '/api/admin/users/user_1/disable',
      post({ reason: 'Spam account' }),
      env,
    );
    expect(res.status).toBe(200);
    const user = await env.DB.prepare(`SELECT "deletedAt" FROM "user" WHERE id = 'user_1'`).first<{
      deletedAt: string | null;
    }>();
    expect(user?.deletedAt).toBeTruthy();
    expect((await appAs(undefined).request('/bad-link', {}, env)).status).toBe(410);
  });
});
