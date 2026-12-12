import { env as rawEnv } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { brandKit } from './brand-kit';

const env = rawEnv as unknown as Env;
const AVATAR_KEY = 'covers/user_1/00000000-0000-4000-8000-000000000001';

function appAs(userId: string | undefined) {
  return new Hono<AppBindings>()
    .use('*', async (c, next) => {
      if (userId) c.set('userId', userId);
      await next();
    })
    .route('/api', brandKit);
}

const put = (body: unknown) => ({
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const VALID = { name: 'Ahmed', accentColor: '#16a34a', theme: 'dark' };

beforeEach(async () => {
  await env.DB.exec('DELETE FROM brand_kits');
  await env.DB.exec('DELETE FROM "user"');
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO "user" (id, name, email, "emailVerified", image, "createdAt", "updatedAt")
     VALUES ('user_1', 'Ahmed W', 'a@example.com', 1, 'https://lh3.googleusercontent.com/a/photo', ?, ?)`,
  )
    .bind(now, now)
    .run();
});
afterEach(() => vi.restoreAllMocks());

describe('GET /api/brand-kit', () => {
  it('401s signed out', async () => {
    expect((await appAs(undefined).request('/api/brand-kit', {}, env)).status).toBe(401);
  });

  it('returns no kit yet, plus the profile to prefill setup from', async () => {
    const res = await appAs('user_1').request('/api/brand-kit', {}, env);
    expect(await res.json()).toEqual({
      kit: null,
      profile: { name: 'Ahmed W', image: 'https://lh3.googleusercontent.com/a/photo' },
    });
  });
});

describe('PUT /api/brand-kit', () => {
  it('saves the kit and reads it back', async () => {
    const app = appAs('user_1');
    const res = await app.request(
      '/api/brand-kit',
      put({
        ...VALID,
        handle: '@ahmed_hq',
        headline: 'I design landing pages',
        avatarKey: AVATAR_KEY,
      }),
      env,
    );
    expect(res.status).toBe(200);
    const { kit } = await (
      await app.request('/api/brand-kit', {}, env)
    ).json<{
      kit: Record<string, unknown>;
    }>();
    expect(kit).toMatchObject({
      name: 'Ahmed',
      handle: 'ahmed_hq',
      headline: 'I design landing pages',
      accentColor: '#16a34a',
      theme: 'dark',
      avatarKey: AVATAR_KEY,
      avatarUrl: '/api/brand-kit/image/avatar?v=00000000-0000-4000-8000-000000000001',
      logoUrl: null,
    });
  });

  it("rejects another user's image key", async () => {
    const res = await appAs('user_1').request(
      '/api/brand-kit',
      put({ ...VALID, logoKey: 'covers/user_2/00000000-0000-4000-8000-000000000001' }),
      env,
    );
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'invalid_image_key' });
  });

  it('rejects a bad handle or color', async () => {
    const app = appAs('user_1');
    expect(
      (await app.request('/api/brand-kit', put({ ...VALID, handle: 'has space' }), env)).status,
    ).toBe(400);
    expect(
      (await app.request('/api/brand-kit', put({ ...VALID, accentColor: 'red' }), env)).status,
    ).toBe(400);
  });

  it('copies the Google profile photo into the kit when asked', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }),
    );
    const res = await appAs('user_1').request(
      '/api/brand-kit',
      put({ ...VALID, avatarFromProfile: true }),
      env,
    );
    const { kit } = await res.json<{ kit: { avatarKey: string } }>();
    expect(kit.avatarKey).toMatch(/^covers\/user_1\/[0-9a-f-]{36}$/);
    const image = await appAs('user_1').request('/api/brand-kit/image/avatar', {}, env);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/jpeg');
  });
});
