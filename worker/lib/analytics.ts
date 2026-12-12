import type { Env } from './env';

/**
 * Basic click analytics (LNK-11). D1 counters, written after the response
 * (`ctx.waitUntil` in the redirect route), so the redirect never waits on
 * them. Privacy: no cookies, no IP addresses, no user agents, no per-click
 * rows. All we keep is counts, first/last timestamps, a country code and a
 * referrer host.
 */

/** Distinct referrer hosts kept per link; the rest are counted as 'other'. */
export const MAX_REFERRERS_PER_LINK = 50;
const MAX_HOST_LENGTH = 100;
const DAYS = 30;

/** `https://www.t.co/x` → `t.co`; missing or unparseable → `direct`. */
export function referrerHost(referer: string | null | undefined): string {
  if (!referer) return 'direct';
  try {
    const host = new URL(referer).hostname.toLowerCase().replace(/^www\./, '');
    return host.slice(0, MAX_HOST_LENGTH) || 'direct';
  } catch {
    return 'direct';
  }
}

/** Cloudflare sends `XX` for unknown and `T1` for Tor; both become `unknown`. */
export function countryCode(country: string | null | undefined): string {
  return country && /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : 'unknown';
}

const utcDay = (date: Date) => date.toISOString().slice(0, 10);

export interface Click {
  country?: string | null;
  referer?: string | null;
  now?: Date;
}

/** Records one human redirect. One D1 batch: total, day, country, referrer. */
export async function recordClick(env: Env, linkId: string, click: Click = {}): Promise<void> {
  const now = click.now ?? new Date();
  const iso = now.toISOString();
  const host = referrerHost(click.referer);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO link_stats (link_id, clicks, first_click_at, last_click_at)
       VALUES (?, 1, ?, ?)
       ON CONFLICT (link_id) DO UPDATE SET
         clicks = clicks + 1,
         first_click_at = COALESCE(first_click_at, excluded.first_click_at),
         last_click_at = excluded.last_click_at`,
    ).bind(linkId, iso, iso),
    env.DB.prepare(
      `INSERT INTO clicks_daily (link_id, day, count) VALUES (?, ?, 1)
       ON CONFLICT (link_id, day) DO UPDATE SET count = count + 1`,
    ).bind(linkId, utcDay(now)),
    env.DB.prepare(
      `INSERT INTO click_countries (link_id, country, count) VALUES (?, ?, 1)
       ON CONFLICT (link_id, country) DO UPDATE SET count = count + 1`,
    ).bind(linkId, countryCode(click.country)),
    // Anyone can send any Referer, so cap the distinct hosts per link: a host
    // already seen (or room left) keeps its name, anything else becomes 'other'.
    env.DB.prepare(
      `INSERT INTO click_referrers (link_id, host, count)
       SELECT ?1, CASE
         WHEN EXISTS (SELECT 1 FROM click_referrers WHERE link_id = ?1 AND host = ?2)
           OR (SELECT COUNT(*) FROM click_referrers WHERE link_id = ?1 AND host != 'other') < ?3
         THEN ?2 ELSE 'other' END, 1
       WHERE true
       ON CONFLICT (link_id, host) DO UPDATE SET count = count + 1`,
    ).bind(linkId, host, MAX_REFERRERS_PER_LINK),
  ]);
}

/** Records one crawler fetch of the card ("card fetched", not a click). */
export async function recordCardFetch(env: Env, linkId: string, now = new Date()): Promise<void> {
  const iso = now.toISOString();
  await env.DB.prepare(
    `INSERT INTO link_stats (link_id, cards, last_card_at) VALUES (?, 1, ?)
     ON CONFLICT (link_id) DO UPDATE SET cards = cards + 1, last_card_at = excluded.last_card_at`,
  )
    .bind(linkId, iso)
    .run();
}

export interface LinkTotals {
  clicks: number;
  cards: number;
  lastClickAt: string | null;
}

export const NO_TOTALS: LinkTotals = { clicks: 0, cards: 0, lastClickAt: null };

/** Totals for every link a user owns, keyed by link id, for the dashboard list. */
export async function listTotalsForUser(
  env: Env,
  userId: string,
): Promise<Map<string, LinkTotals>> {
  const { results } = await env.DB.prepare(
    `SELECT s.link_id, s.clicks, s.cards, s.last_click_at
     FROM link_stats s JOIN links l ON l.id = s.link_id WHERE l.user_id = ?`,
  )
    .bind(userId)
    .all<{ link_id: string; clicks: number; cards: number; last_click_at: string | null }>();
  return new Map(
    results.map((r) => [
      r.link_id,
      { clicks: Number(r.clicks), cards: Number(r.cards), lastClickAt: r.last_click_at },
    ]),
  );
}

export interface LinkStats extends LinkTotals {
  firstClickAt: string | null;
  lastCardAt: string | null;
  /** The last 30 UTC days, oldest first, zero-filled. */
  daily: { day: string; count: number }[];
  countries: { country: string; count: number }[];
  referrers: { host: string; count: number }[];
}

export async function getLinkStats(env: Env, linkId: string, now = new Date()): Promise<LinkStats> {
  const since = utcDay(new Date(now.getTime() - (DAYS - 1) * 86_400_000));
  const [totals, daily, countries, referrers] = await env.DB.batch([
    env.DB.prepare(
      `SELECT clicks, cards, first_click_at, last_click_at, last_card_at
       FROM link_stats WHERE link_id = ?`,
    ).bind(linkId),
    env.DB.prepare('SELECT day, count FROM clicks_daily WHERE link_id = ? AND day >= ?').bind(
      linkId,
      since,
    ),
    env.DB.prepare(
      'SELECT country, count FROM click_countries WHERE link_id = ? ORDER BY count DESC, country LIMIT 10',
    ).bind(linkId),
    env.DB.prepare(
      'SELECT host, count FROM click_referrers WHERE link_id = ? ORDER BY count DESC, host LIMIT 10',
    ).bind(linkId),
  ]);

  const row = totals!.results[0] as
    | {
        clicks: number;
        cards: number;
        first_click_at: string | null;
        last_click_at: string | null;
        last_card_at: string | null;
      }
    | undefined;
  const perDay = new Map(
    (daily!.results as { day: string; count: number }[]).map((r) => [r.day, Number(r.count)]),
  );

  return {
    clicks: Number(row?.clicks ?? 0),
    cards: Number(row?.cards ?? 0),
    firstClickAt: row?.first_click_at ?? null,
    lastClickAt: row?.last_click_at ?? null,
    lastCardAt: row?.last_card_at ?? null,
    daily: Array.from({ length: DAYS }, (_, i) => {
      const day = utcDay(new Date(now.getTime() - (DAYS - 1 - i) * 86_400_000));
      return { day, count: perDay.get(day) ?? 0 };
    }),
    countries: (countries!.results as { country: string; count: number }[]).map((r) => ({
      country: r.country,
      count: Number(r.count),
    })),
    referrers: (referrers!.results as { host: string; count: number }[]).map((r) => ({
      host: r.host,
      count: Number(r.count),
    })),
  };
}
