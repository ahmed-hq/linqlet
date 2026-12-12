-- Migration number: 0001 	 2026-12-11T09:03:28.148Z

CREATE TABLE links (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  domain TEXT,
  user_id TEXT NOT NULL,
  destination_url TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  cover_key TEXT,
  cover_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX links_domain_slug ON links (COALESCE(domain, ''), slug);
CREATE INDEX links_user_id ON links (user_id);

CREATE TABLE brand_kits (
  user_id TEXT PRIMARY KEY,
  name TEXT,
  avatar_key TEXT,
  logo_key TEXT,
  colors TEXT NOT NULL DEFAULT '[]',
  font TEXT
);

CREATE TABLE clicks_daily (
  link_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (link_id, day)
);
