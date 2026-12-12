import { env as rawEnv } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../lib/env';
import { app } from '../index';

const env = rawEnv as unknown as Env;
const ORIGIN = 'http://localhost';

function post(path: string, body: unknown, cookie?: string) {
  return app.request(
    `${ORIGIN}${path}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    },
    env,
  );
}

/** Signs in with an email code, reading the code from the "no Resend key" log line. */
async function signIn(email: string): Promise<string> {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const sent = await post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' });
  expect(sent.status).toBe(200);
  const line = warn.mock.calls.map((args) => String(args[0])).find((l) => l.includes(email));
  const otp = /code is (\d{6})/.exec(line ?? '')?.[1];
  expect(otp).toBeDefined();
  const res = await post('/api/auth/sign-in/email-otp', { email, otp });
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const token = /(better-auth\.session_token=[^;]+)/.exec(setCookie)?.[1];
  expect(token).toBeDefined();
  return token!;
}

/** Uploads a tiny cover as the signed-in user: a link can't be created without one. */
async function uploadCover(cookie: string): Promise<string> {
  const res = await app.request(
    `${ORIGIN}/api/covers`,
    {
      method: 'POST',
      headers: { 'content-type': 'image/png', origin: ORIGIN, cookie },
      body: new Uint8Array([1, 2]),
    },
    env,
  );
  expect(res.status).toBe(201);
  return (await res.json<{ coverKey: string }>()).coverKey;
}

function get(path: string, cookie?: string) {
  return app.request(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} }, env);
}

describe('auth', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reports signed out and the configured providers', async () => {
    const res = await get('/api/me');
    await expect(res.json()).resolves.toEqual({
      user: null,
      isAdmin: false,
      providers: { google: false, emailOtp: true },
    });
  });

  it('401s /api/links when signed out', async () => {
    const res = await get('/api/links');
    expect(res.status).toBe(401);
  });

  it('signs in with an email code, then creates a link as that user', async () => {
    const cookie = await signIn('ahmed@example.com');

    const me = await get('/api/me', cookie);
    const { user } = await me.json<{ user: { email: string } | null }>();
    expect(user?.email).toBe('ahmed@example.com');

    const created = await post(
      '/api/links',
      { destinationUrl: 'https://cal.com/ahmed', coverKey: await uploadCover(cookie) },
      cookie,
    );
    expect(created.status).toBe(201);
    const list = await get('/api/links', cookie);
    const { links } = await list.json<{ links: { destinationUrl: string }[] }>();
    expect(links.map((l) => l.destinationUrl)).toEqual(['https://cal.com/ahmed']);
  });

  it('rejects a wrong code', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await post('/api/auth/email-otp/send-verification-otp', {
      email: 'x@example.com',
      type: 'sign-in',
    });
    const res = await post('/api/auth/sign-in/email-otp', {
      email: 'x@example.com',
      otp: '000000',
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('delete account signs out, disables links, and blocks signing back in', async () => {
    const cookie = await signIn('leaver@example.com');
    const created = await post(
      '/api/links',
      {
        destinationUrl: 'https://cal.com/leaver',
        slug: 'leaver',
        coverKey: await uploadCover(cookie),
      },
      cookie,
    );
    expect(created.status).toBe(201);

    const del = await app.request(
      `${ORIGIN}/api/account`,
      { method: 'DELETE', headers: { cookie, origin: ORIGIN } },
      env,
    );
    expect(del.status).toBe(200);

    expect((await get('/api/links', cookie)).status).toBe(401);
    const redirect = await get('/leaver');
    expect(redirect.status).toBe(410);

    // A fresh code for the same email must not produce a session.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await post('/api/auth/email-otp/send-verification-otp', {
      email: 'leaver@example.com',
      type: 'sign-in',
    });
    const otp = /code is (\d{6})/.exec(String(warn.mock.calls.at(-1)?.[0]))?.[1];
    const again = await post('/api/auth/sign-in/email-otp', { email: 'leaver@example.com', otp });
    expect(again.headers.get('set-cookie') ?? '').not.toMatch(/better-auth\.session_token=[^;]+/);
  });
});
