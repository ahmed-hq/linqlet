import type { Env } from './env';

/**
 * LNK-8: one brand kit per user. It's the seller profile every cover (and,
 * later, every offer card) starts from: who you are, what you do, how your
 * covers look. Per-link edits in the editor never write back to it.
 */
export interface BrandKit {
  name: string;
  /** X handle without the `@`. Future offer cards build the "DM me" link from it. */
  handle: string | null;
  /** One line on what you do, e.g. "I design landing pages for SaaS". */
  headline: string | null;
  avatarKey: string | null;
  logoKey: string | null;
  accentColor: string;
  theme: 'light' | 'dark';
  updatedAt: string | null;
}

interface BrandKitRow {
  name: string | null;
  handle: string | null;
  headline: string | null;
  avatar_key: string | null;
  logo_key: string | null;
  accent_color: string | null;
  theme: string | null;
  updated_at: string | null;
}

export const DEFAULT_ACCENT = '#4f46e5';

export async function getBrandKit(env: Env, userId: string): Promise<BrandKit | null> {
  const row = await env.DB.prepare(
    `SELECT name, handle, headline, avatar_key, logo_key, accent_color, theme, updated_at
     FROM brand_kits WHERE user_id = ?`,
  )
    .bind(userId)
    .first<BrandKitRow>();
  if (!row) return null;
  return {
    name: row.name ?? '',
    handle: row.handle,
    headline: row.headline,
    avatarKey: row.avatar_key,
    logoKey: row.logo_key,
    accentColor: row.accent_color ?? DEFAULT_ACCENT,
    theme: row.theme === 'dark' ? 'dark' : 'light',
    updatedAt: row.updated_at,
  };
}

export async function saveBrandKit(
  env: Env,
  userId: string,
  kit: Omit<BrandKit, 'updatedAt'>,
): Promise<BrandKit> {
  const updatedAt = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO brand_kits (user_id, name, handle, headline, avatar_key, logo_key, accent_color, theme, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       name = excluded.name, handle = excluded.handle, headline = excluded.headline,
       avatar_key = excluded.avatar_key, logo_key = excluded.logo_key,
       accent_color = excluded.accent_color, theme = excluded.theme, updated_at = excluded.updated_at`,
  )
    .bind(
      userId,
      kit.name,
      kit.handle,
      kit.headline,
      kit.avatarKey,
      kit.logoKey,
      kit.accentColor,
      kit.theme,
      updatedAt,
    )
    .run();
  return { ...kit, updatedAt };
}
