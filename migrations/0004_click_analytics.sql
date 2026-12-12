-- Migration number: 0004 	 2026-12-12T18:00:00.000Z
-- LNK-11 basic click analytics. D1 counters, no IPs, no cookies, no per-click rows.
-- `clicks_daily` (link_id, day, count) already exists from 0001 and holds the
-- per-day human clicks; these tables hold the rest.

-- One row per link. `clicks` = people redirected; `cards` = crawler fetches of
-- the card (a sign the link was shared somewhere). Timestamps are ISO UTC.
CREATE TABLE link_stats (
  link_id TEXT PRIMARY KEY,
  clicks INTEGER NOT NULL DEFAULT 0,
  cards INTEGER NOT NULL DEFAULT 0,
  first_click_at TEXT,
  last_click_at TEXT,
  last_card_at TEXT
);

-- ISO country from Cloudflare (`cf.country`), or 'unknown'.
CREATE TABLE click_countries (
  link_id TEXT NOT NULL,
  country TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (link_id, country)
);

-- Referrer host only ('direct' when there is none). Capped per link in code.
CREATE TABLE click_referrers (
  link_id TEXT NOT NULL,
  host TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (link_id, host)
);
