import { describe, expect, it } from 'vitest';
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
});
