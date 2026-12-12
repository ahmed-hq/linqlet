import { env as rawEnv } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from './env';
import { checkUrl, hitRateLimit, RATE_LIMITS, recheckActiveLinks } from './safety';

const baseEnv = rawEnv as unknown as Env;
const env: Env = { ...baseEnv, WEB_RISK_API_KEY: 'test-key' };

function webRiskReplies(body: unknown, status = 200) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => new Response(JSON.stringify(body), { status }));
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM url_verdicts');
  await env.DB.exec('DELETE FROM rate_limits');
  await env.DB.exec('DELETE FROM links');
  await env.DB.exec('DELETE FROM disable_log');
});
afterEach(() => vi.restoreAllMocks());

describe('checkUrl', () => {
  it('rejects a URL Web Risk flags, and asks for the three threat types', async () => {
    const fetchSpy = webRiskReplies({
      threat: { threatTypes: ['SOCIAL_ENGINEERING'], expireTime: '2026-12-13T00:00:00Z' },
    });
    const result = await checkUrl(env, 'https://docs.google.com/forms/d/phish');
    expect(result).toEqual({ status: 'unsafe', threats: ['SOCIAL_ENGINEERING'] });
    const called = new URL(String(fetchSpy.mock.calls[0]![0]));
    expect(called.origin + called.pathname).toBe('https://webrisk.googleapis.com/v1/uris:search');
    expect(called.searchParams.getAll('threatTypes')).toEqual([
      'MALWARE',
      'SOCIAL_ENGINEERING',
      'UNWANTED_SOFTWARE',
    ]);
    expect(called.searchParams.get('uri')).toBe('https://docs.google.com/forms/d/phish');
  });

  it('treats an empty answer as safe and caches it for 24h', async () => {
    const fetchSpy = webRiskReplies({});
    expect(await checkUrl(env, 'https://cal.com/ok')).toEqual({ status: 'safe' });
    expect(await checkUrl(env, 'https://cal.com/ok')).toEqual({ status: 'safe' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('re-asks once the cached verdict is older than 24h', async () => {
    await env.DB.prepare(
      `INSERT INTO url_verdicts (url, verdict, threat_types, checked_at) VALUES (?, 'safe', '', ?)`,
    )
      .bind('https://cal.com/old', new Date(Date.now() - 25 * 3600 * 1000).toISOString())
      .run();
    const fetchSpy = webRiskReplies({ threat: { threatTypes: ['MALWARE'] } });
    expect(await checkUrl(env, 'https://cal.com/old')).toMatchObject({ status: 'unsafe' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('fails open (unchecked, not cached) when Web Risk errors', async () => {
    webRiskReplies({ error: 'quota' }, 429);
    expect(await checkUrl(env, 'https://cal.com/x')).toEqual({ status: 'unchecked' });
    const row = await env.DB.prepare('SELECT * FROM url_verdicts').first();
    expect(row).toBeNull();
  });

  it('skips the check without an API key', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await checkUrl(baseEnv, 'https://cal.com/x')).toEqual({ status: 'unchecked' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('hitRateLimit', () => {
  it('allows up to the limit in a window, then returns the seconds to wait', async () => {
    const now = Date.UTC(2026, 11, 12, 10, 15, 0);
    const { limit } = RATE_LIMITS.createLink;
    for (let i = 0; i < limit; i++) {
      expect(await hitRateLimit(env, 'createLink', 'u1', now)).toEqual({ ok: true });
    }
    expect(await hitRateLimit(env, 'createLink', 'u1', now)).toEqual({
      ok: false,
      retryAfterSeconds: 45 * 60,
    });
    // Other users and the next window are unaffected.
    expect(await hitRateLimit(env, 'createLink', 'u2', now)).toEqual({ ok: true });
    expect(await hitRateLimit(env, 'createLink', 'u1', now + 3600 * 1000)).toEqual({ ok: true });
  });
});

describe('recheckActiveLinks', () => {
  it('disables links whose destination turned unsafe and logs why', async () => {
    const insert = (id: string, slug: string, url: string) =>
      env.DB.prepare(
        `INSERT INTO links (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status, created_at, updated_at)
         VALUES (?, ?, NULL, 'user_1', ?, '', '', NULL, 1, 'active', '2026-01-01', '2026-01-01')`,
      )
        .bind(id, slug, url)
        .run();
    await insert('l_bad', 'bad', 'https://notion.site/bad');
    await insert('l_ok', 'ok', 'https://cal.com/ok');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const uri = new URL(String(input)).searchParams.get('uri');
      return new Response(
        JSON.stringify(
          uri === 'https://notion.site/bad' ? { threat: { threatTypes: ['MALWARE'] } } : {},
        ),
      );
    });

    expect(await recheckActiveLinks(env)).toEqual({ checked: 2, disabled: 1 });
    const statuses = await env.DB.prepare('SELECT id, status FROM links ORDER BY id').all();
    expect(statuses.results).toEqual([
      { id: 'l_bad', status: 'disabled' },
      { id: 'l_ok', status: 'active' },
    ]);
    const log = await env.DB.prepare('SELECT link_id, source, reason FROM disable_log').first();
    expect(log).toMatchObject({ link_id: 'l_bad', source: 'web_risk' });
  });
});
