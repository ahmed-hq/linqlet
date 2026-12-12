-- Migration number: 0003 	 2026-12-12T12:00:00.000Z
-- LNK-8 brand kit + LNK-9 safety.

-- Brand kit (LNK-8). `brand_kits` already exists from 0001 (name, avatar_key,
-- logo_key, colors, font). It is the seller profile future offer cards read
-- from, keyed by user_id so an `offers` table can reference it later.
-- `colors` and `font` stay unused for now; the kit has one accent color.
ALTER TABLE brand_kits ADD COLUMN handle TEXT;
ALTER TABLE brand_kits ADD COLUMN headline TEXT;
ALTER TABLE brand_kits ADD COLUMN accent_color TEXT;
ALTER TABLE brand_kits ADD COLUMN theme TEXT;
ALTER TABLE brand_kits ADD COLUMN updated_at TEXT;

-- Google Web Risk verdicts, cached 24h per exact URL (LNK-9).
CREATE TABLE url_verdicts (
  url TEXT PRIMARY KEY,
  verdict TEXT NOT NULL CHECK (verdict IN ('safe', 'unsafe')),
  threat_types TEXT NOT NULL DEFAULT '',
  checked_at TEXT NOT NULL
);

-- Fixed-window rate-limit counters. `key` is e.g. `create_link:<userId>`,
-- `window_start` is the window's unix second. Old windows are swept by cron.
CREATE TABLE rate_limits (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- Public abuse reports from /report/:slug.
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  link_id TEXT,
  slug TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  email TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TEXT NOT NULL
);
CREATE INDEX reports_status_created ON reports (status, created_at);

-- Every disable, with who did it and why. `link_id` is null when a whole
-- account was disabled (then `user_id` is set).
CREATE TABLE disable_log (
  id TEXT PRIMARY KEY,
  link_id TEXT,
  user_id TEXT,
  source TEXT NOT NULL CHECK (source IN ('owner', 'admin', 'web_risk', 'account')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX disable_log_link ON disable_log (link_id);
