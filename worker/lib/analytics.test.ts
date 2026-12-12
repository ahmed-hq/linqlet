import { env as rawEnv } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Env } from './env';
import {
  countryCode,
  getLinkStats,
  MAX_REFERRERS_PER_LINK,
  recordCardFetch,
  recordClick,
  referrerHost,
} from './analytics';

const env = rawEnv as unknown as Env;
const DAY = 86_400_000;

describe('referrerHost / countryCode', () => {
  it('keeps only the host, lower-cased, without www', () => {
    expect(referrerHost('https://www.T.co/abc?x=1')).toBe('t.co');
    expect(referrerHost('android-app://com.twitter.android/')).toBe('com.twitter.android');
  });
  it('is "direct" for a missing or junk referrer', () => {
    expect(referrerHost(null)).toBe('direct');
    expect(referrerHost('')).toBe('direct');
    expect(referrerHost('not a url')).toBe('direct');
  });
  it('maps missing, XX and Tor (T1) to "unknown"', () => {
    expect(countryCode('GB')).toBe('GB');
    expect(countryCode(undefined)).toBe('unknown');
    expect(countryCode('XX')).toBe('unknown');
    expect(countryCode('T1')).toBe('unknown');
    expect(countryCode('<script>')).toBe('unknown');
  });
});

describe('recordClick / recordCardFetch / getLinkStats', () => {
  it('counts clicks and tracks first and last click, day, country and referrer', async () => {
    const id = 'stats-basic';
    const t1 = new Date('2026-12-10T10:00:00Z');
    const t2 = new Date('2026-12-12T09:30:00Z');
    await recordClick(env, id, { country: 'GB', referer: 'https://t.co/x', now: t1 });
    await recordClick(env, id, { country: 'GB', now: t2 });
    await recordClick(env, id, { country: 'US', referer: 'https://t.co/y', now: t2 });

    const stats = await getLinkStats(env, id, new Date('2026-12-12T12:00:00Z'));
    expect(stats.clicks).toBe(3);
    expect(stats.firstClickAt).toBe(t1.toISOString());
    expect(stats.lastClickAt).toBe(t2.toISOString());
    expect(stats.countries).toEqual([
      { country: 'GB', count: 2 },
      { country: 'US', count: 1 },
    ]);
    expect(stats.referrers).toEqual([
      { host: 't.co', count: 2 },
      { host: 'direct', count: 1 },
    ]);
    expect(stats.daily).toHaveLength(30);
    expect(stats.daily.at(-1)).toEqual({ day: '2026-12-12', count: 2 });
    expect(stats.daily.find((d) => d.day === '2026-12-10')?.count).toBe(1);
    expect(stats.daily.find((d) => d.day === '2026-12-11')?.count).toBe(0);
  });

  it('counts crawler fetches apart from clicks', async () => {
    const id = 'stats-cards';
    await recordCardFetch(env, id, new Date('2026-12-11T00:00:00Z'));
    await recordCardFetch(env, id, new Date('2026-12-12T00:00:00Z'));
    const stats = await getLinkStats(env, id, new Date('2026-12-12T12:00:00Z'));
    expect(stats.cards).toBe(2);
    expect(stats.clicks).toBe(0);
    expect(stats.firstClickAt).toBeNull();
    expect(stats.lastCardAt).toBe('2026-12-12T00:00:00.000Z');
  });

  it('does not lose a first click that follows a card fetch', async () => {
    const id = 'stats-card-then-click';
    const t = new Date('2026-12-12T08:00:00Z');
    await recordCardFetch(env, id, t);
    await recordClick(env, id, { now: t });
    const stats = await getLinkStats(env, id, t);
    expect(stats).toMatchObject({ clicks: 1, cards: 1, firstClickAt: t.toISOString() });
  });

  it('drops days older than 30 from the chart', async () => {
    const id = 'stats-window';
    const now = new Date('2026-12-12T12:00:00Z');
    await recordClick(env, id, { now: new Date(now.getTime() - 40 * DAY) });
    const stats = await getLinkStats(env, id, now);
    expect(stats.clicks).toBe(1);
    expect(stats.daily.every((d) => d.count === 0)).toBe(true);
  });

  it('caps distinct referrer hosts per link, folding the rest into "other"', async () => {
    const id = 'stats-cap';
    for (let i = 0; i < MAX_REFERRERS_PER_LINK + 5; i++) {
      await recordClick(env, id, { referer: `https://spam-${i}.example/` });
    }
    // A host already stored keeps counting under its own name.
    await recordClick(env, id, { referer: 'https://spam-0.example/' });
    const { results } = await env.DB.prepare(
      'SELECT host, count FROM click_referrers WHERE link_id = ?',
    )
      .bind(id)
      .all<{ host: string; count: number }>();
    expect(results).toHaveLength(MAX_REFERRERS_PER_LINK + 1);
    expect(results.find((r) => r.host === 'other')?.count).toBe(5);
    expect(results.find((r) => r.host === 'spam-0.example')?.count).toBe(2);
  });

  it('returns zeros for a link nobody has opened', async () => {
    const stats = await getLinkStats(env, 'stats-none');
    expect(stats).toMatchObject({ clicks: 0, cards: 0, firstClickAt: null, countries: [] });
  });
});
