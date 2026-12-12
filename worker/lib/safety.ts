import type { Env } from './env';
import { sendEmail } from './email';

/**
 * LNK-9 safety: Google Web Risk checks, per-user rate limits, and the
 * disable log. One bad actor must not get the shared domain flagged on X or
 * LinkedIn, because every user's links depend on it.
 */

// ---- Google Web Risk ----

const WEB_RISK_ENDPOINT = 'https://webrisk.googleapis.com/v1/uris:search';
const THREAT_TYPES = ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'] as const;
const VERDICT_TTL_MS = 24 * 60 * 60 * 1000;
const WEB_RISK_TIMEOUT_MS = 3000;

export type UrlCheck =
  | { status: 'safe' }
  | { status: 'unsafe'; threats: string[] }
  /** Not checked: no API key, or Web Risk didn't answer. The caller allows it. */
  | { status: 'unchecked' };

interface VerdictRow {
  verdict: 'safe' | 'unsafe';
  threat_types: string;
  checked_at: string;
}

async function cachedVerdict(env: Env, url: string): Promise<UrlCheck | null> {
  const row = await env.DB.prepare(
    'SELECT verdict, threat_types, checked_at FROM url_verdicts WHERE url = ?',
  )
    .bind(url)
    .first<VerdictRow>();
  if (!row || Date.now() - Date.parse(row.checked_at) > VERDICT_TTL_MS) return null;
  return row.verdict === 'safe'
    ? { status: 'safe' }
    : { status: 'unsafe', threats: row.threat_types.split(',').filter(Boolean) };
}

async function lookupWebRisk(env: Env, url: string): Promise<UrlCheck> {
  const query = new URLSearchParams();
  for (const type of THREAT_TYPES) query.append('threatTypes', type);
  query.set('uri', url);
  query.set('key', env.WEB_RISK_API_KEY!);

  let res: Response;
  try {
    res = await fetch(`${WEB_RISK_ENDPOINT}?${query}`, {
      signal: AbortSignal.timeout(WEB_RISK_TIMEOUT_MS),
    });
  } catch (error) {
    console.error('[safety] Web Risk unreachable', error);
    return { status: 'unchecked' };
  }
  if (!res.ok) {
    console.error(`[safety] Web Risk ${res.status}: ${await res.text().catch(() => '')}`);
    return { status: 'unchecked' };
  }
  // `{}` when the URL is on no list; `{ threat: { threatTypes, expireTime } }` otherwise.
  const body = (await res.json().catch(() => ({}))) as { threat?: { threatTypes?: string[] } };
  const threats = body.threat?.threatTypes ?? [];
  return threats.length ? { status: 'unsafe', threats } : { status: 'safe' };
}

/**
 * Checks a destination with Google Web Risk, with a 24h D1 cache per exact
 * URL. Fails open (`unchecked`) when there's no key or the API is down: the
 * destination allow-list is still in front of this, and a Google outage
 * shouldn't stop every user from making links.
 */
export async function checkUrl(env: Env, url: string): Promise<UrlCheck> {
  if (!env.WEB_RISK_API_KEY) {
    console.warn('[safety] WEB_RISK_API_KEY unset, destination not checked');
    return { status: 'unchecked' };
  }
  const cached = await cachedVerdict(env, url);
  if (cached) return cached;

  const result = await lookupWebRisk(env, url);
  if (result.status !== 'unchecked') {
    await env.DB.prepare(
      `INSERT INTO url_verdicts (url, verdict, threat_types, checked_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET verdict = excluded.verdict, threat_types = excluded.threat_types, checked_at = excluded.checked_at`,
    )
      .bind(
        url,
        result.status,
        result.status === 'unsafe' ? result.threats.join(',') : '',
        new Date().toISOString(),
      )
      .run();
  }
  return result;
}

// ---- Rate limits ----

export interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

/** Per-user (or per-IP for public routes) limits. Free plan numbers. */
export const RATE_LIMITS = {
  createLink: { limit: 20, windowSeconds: 3600 },
  upload: { limit: 60, windowSeconds: 3600 },
  unfurl: { limit: 120, windowSeconds: 3600 },
  report: { limit: 10, windowSeconds: 3600 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitName = keyof typeof RATE_LIMITS;

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * Fixed-window counter in D1: one upsert per call. Counts every attempt,
 * including ones that fail validation afterwards, so the limit can't be
 * probed for free.
 */
export async function hitRateLimit(
  env: Env,
  name: RateLimitName,
  subject: string,
  now = Date.now(),
): Promise<RateLimitResult> {
  const { limit, windowSeconds } = RATE_LIMITS[name];
  const nowSeconds = Math.floor(now / 1000);
  const windowStart = nowSeconds - (nowSeconds % windowSeconds);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(key, window_start) DO UPDATE SET count = count + 1
     RETURNING count`,
  )
    .bind(`${name}:${subject}`, windowStart)
    .first<{ count: number }>();
  if ((row?.count ?? 0) <= limit) return { ok: true };
  return { ok: false, retryAfterSeconds: windowStart + windowSeconds - nowSeconds };
}

/** The friendly 429 body every rate-limited route returns. */
export function rateLimitedBody(retryAfterSeconds: number) {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return {
    error: 'rate_limited',
    message: `You're going a bit fast. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    retryAfter: retryAfterSeconds,
  };
}

// ---- Disable log ----

export type DisableSource = 'owner' | 'admin' | 'web_risk' | 'account';

export function logDisableStatement(
  env: Env,
  entry: { linkId: string | null; userId: string | null; source: DisableSource; reason: string },
): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO disable_log (id, link_id, user_id, source, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(
    crypto.randomUUID(),
    entry.linkId,
    entry.userId,
    entry.source,
    entry.reason,
    new Date().toISOString(),
  );
}

/**
 * Who disabled this link most recently, or null if it never was. The owner
 * may only undo their own disable: never one by an admin, Web Risk, or an
 * account deletion.
 */
export async function lastDisableSource(env: Env, linkId: string): Promise<DisableSource | null> {
  const row = await env.DB.prepare(
    'SELECT source FROM disable_log WHERE link_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
  )
    .bind(linkId)
    .first<{ source: DisableSource }>();
  return row?.source ?? null;
}

/**
 * Disables a whole account: soft-deletes the user (they can't sign back in,
 * see the session hook in `auth.ts`), drops their sessions, disables every
 * active link, and logs it. Used by "Delete account" and by admins.
 */
export async function disableAccount(
  env: Env,
  userId: string,
  source: 'account' | 'admin',
  reason: string,
): Promise<void> {
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('UPDATE "user" SET "deletedAt" = ?, "updatedAt" = ? WHERE id = ?').bind(
      now,
      now,
      userId,
    ),
    env.DB.prepare('DELETE FROM "session" WHERE "userId" = ?').bind(userId),
    env.DB.prepare(
      `UPDATE links SET status = 'disabled', updated_at = ? WHERE user_id = ? AND status = 'active'`,
    ).bind(now, userId),
    logDisableStatement(env, { linkId: null, userId, source, reason }),
  ]);
}

// ---- Daily re-check (Worker cron) ----

/** Max distinct destinations re-checked per run; keeps one run well inside CPU and API limits. */
const RECHECK_BATCH = 500;

interface ActiveDestinationRow {
  destination_url: string;
}

interface OwnerRow {
  id: string;
  user_id: string;
  slug: string;
  email: string | null;
}

/**
 * Re-checks every active link's destination (the 24h cache means a daily
 * run asks Google again), disables links whose destination turned unsafe,
 * logs each disable and emails the owner. Also sweeps stale rate-limit rows.
 */
export async function recheckActiveLinks(env: Env): Promise<{ checked: number; disabled: number }> {
  const sweepBefore = Math.floor(Date.now() / 1000) - 2 * 24 * 3600;
  await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(sweepBefore).run();

  if (!env.WEB_RISK_API_KEY) {
    console.warn('[safety] WEB_RISK_API_KEY unset, skipping daily re-check');
    return { checked: 0, disabled: 0 };
  }

  const { results } = await env.DB.prepare(
    `SELECT DISTINCT destination_url FROM links WHERE status = 'active' ORDER BY destination_url LIMIT ?`,
  )
    .bind(RECHECK_BATCH)
    .all<ActiveDestinationRow>();

  let disabled = 0;
  for (const { destination_url: url } of results) {
    const result = await checkUrl(env, url);
    if (result.status !== 'unsafe') continue;

    const { results: owned } = await env.DB.prepare(
      `SELECT links.id, links.user_id, links.slug, "user".email AS email
       FROM links LEFT JOIN "user" ON "user".id = links.user_id
       WHERE links.destination_url = ? AND links.status = 'active'`,
    )
      .bind(url)
      .all<OwnerRow>();

    const now = new Date().toISOString();
    const reason = `Google Web Risk flagged the destination: ${result.threats.join(', ')}`;
    await env.DB.batch(
      owned.flatMap((link) => [
        env.DB.prepare(`UPDATE links SET status = 'disabled', updated_at = ? WHERE id = ?`).bind(
          now,
          link.id,
        ),
        logDisableStatement(env, {
          linkId: link.id,
          userId: link.user_id,
          source: 'web_risk',
          reason,
        }),
      ]),
    );
    disabled += owned.length;

    await Promise.all(
      owned
        .filter((link) => link.email)
        .map((link) =>
          sendEmail(env, {
            to: link.email!,
            subject: `Your Linqlet link /${link.slug} was turned off`,
            text: `Google Web Risk now flags the page your link /${link.slug} points to (${url}) as unsafe, so we turned the link off to protect the people you send it to. If you think this is a mistake, reply to this email.`,
          }),
        ),
    );
  }
  return { checked: results.length, disabled };
}
