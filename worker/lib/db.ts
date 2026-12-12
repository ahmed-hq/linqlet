import type { Env } from './env';
import { logDisableStatement, type DisableSource } from './safety';

export interface Link {
  id: string;
  slug: string;
  domain: string | null;
  userId: string;
  destinationUrl: string;
  title: string;
  description: string;
  coverKey: string | null;
  coverVersion: number;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

/** Row shape as it comes back from D1 — snake_case, exactly the columns in `links`. */
interface LinkRow {
  id: string;
  slug: string;
  domain: string | null;
  user_id: string;
  destination_url: string;
  title: string;
  description: string;
  cover_key: string | null;
  cover_version: number;
  status: 'active' | 'disabled';
  created_at: string;
  updated_at: string;
}

function mapRow(row: LinkRow): Link {
  return {
    id: row.id,
    slug: row.slug,
    domain: row.domain,
    userId: row.user_id,
    destinationUrl: row.destination_url,
    title: row.title,
    description: row.description,
    coverKey: row.cover_key,
    coverVersion: Number(row.cover_version),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Free-tier lookup — only matches links with no custom domain. */
export async function getLink(env: Env, slug: string): Promise<Link | null> {
  const row = await env.DB.prepare('SELECT * FROM links WHERE slug = ? AND domain IS NULL')
    .bind(slug)
    .first<LinkRow>();
  return row ? mapRow(row) : null;
}

export async function getLinkById(env: Env, id: string): Promise<Link | null> {
  const row = await env.DB.prepare('SELECT * FROM links WHERE id = ?').bind(id).first<LinkRow>();
  return row ? mapRow(row) : null;
}

export async function listLinksForUser(env: Env, userId: string): Promise<Link[]> {
  const { results } = await env.DB.prepare(
    'SELECT * FROM links WHERE user_id = ? ORDER BY created_at DESC',
  )
    .bind(userId)
    .all<LinkRow>();
  return results.map(mapRow);
}

/**
 * Reserved regardless of who's creating the link — the redirect engine's
 * catch-all `/:slug` route would otherwise let a user shadow a real
 * top-level route (`/api`, `/c`, `/login`, …).
 */
export const RESERVED_SLUGS: readonly string[] = [
  'api',
  'c',
  'app',
  'login',
  'logout',
  'signin',
  'signup',
  'auth',
  'admin',
  'dashboard',
  'settings',
  'assets',
  'static',
  'www',
  'report',
];

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.includes(slug.toLowerCase());
}

function isValidSlugFormat(slug: string): boolean {
  return /^[A-Za-z0-9_-]{1,50}$/.test(slug);
}

const SLUG_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

function randomSlug(): string {
  const bytes = new Uint8Array(7);
  crypto.getRandomValues(bytes);
  let slug = '';
  for (const byte of bytes) {
    slug += SLUG_ALPHABET[byte % SLUG_ALPHABET.length];
  }
  return slug;
}

export class SlugTakenError extends Error {}
export class ReservedSlugError extends Error {}
export class InvalidSlugError extends Error {}

export interface CreateLinkInput {
  userId: string;
  destinationUrl: string;
  slug?: string;
  title?: string;
  description?: string;
  coverKey?: string;
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('UNIQUE constraint failed');
}

async function insertLink(env: Env, slug: string, input: CreateLinkInput): Promise<Link> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const title = input.title ?? '';
  const description = input.description ?? '';
  const coverKey = input.coverKey ?? null;

  await env.DB.prepare(
    `INSERT INTO links (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status, created_at, updated_at)
     VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 1, 'active', ?, ?)`,
  )
    .bind(id, slug, input.userId, input.destinationUrl, title, description, coverKey, now, now)
    .run();

  return {
    id,
    slug,
    domain: null,
    userId: input.userId,
    destinationUrl: input.destinationUrl,
    title,
    description,
    coverKey,
    coverVersion: 1,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
}

export async function createLink(env: Env, input: CreateLinkInput): Promise<Link> {
  if (input.slug !== undefined) {
    if (!isValidSlugFormat(input.slug)) throw new InvalidSlugError(input.slug);
    if (isReservedSlug(input.slug)) throw new ReservedSlugError(input.slug);

    try {
      return await insertLink(env, input.slug, input);
    } catch (error) {
      if (isUniqueConstraintError(error)) throw new SlugTakenError(input.slug);
      throw error;
    }
  }

  const MAX_ATTEMPTS = 10;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const slug = randomSlug();
    try {
      return await insertLink(env, slug, input);
    } catch (error) {
      if (isUniqueConstraintError(error)) continue;
      throw error;
    }
  }
  throw new Error('Exhausted random slug attempts');
}

export interface UpdateLinkInput {
  destinationUrl?: string;
  title?: string;
  description?: string;
  coverKey?: string;
}

export async function updateLink(
  env: Env,
  id: string,
  patch: UpdateLinkInput,
): Promise<Link | null> {
  const current = await getLinkById(env, id);
  if (!current) return null;

  const destinationUrl = patch.destinationUrl ?? current.destinationUrl;
  const title = patch.title ?? current.title;
  const description = patch.description ?? current.description;
  const coverKey = patch.coverKey !== undefined ? patch.coverKey : current.coverKey;
  const coverVersion =
    patch.coverKey !== undefined && patch.coverKey !== current.coverKey
      ? current.coverVersion + 1
      : current.coverVersion;
  const updatedAt = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE links
     SET destination_url = ?, title = ?, description = ?, cover_key = ?, cover_version = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(destinationUrl, title, description, coverKey, coverVersion, updatedAt, id)
    .run();

  return {
    ...current,
    destinationUrl,
    title,
    description,
    coverKey,
    coverVersion,
    updatedAt,
  };
}

/** Disables a link and records who did it and why in `disable_log`. */
export async function disableLink(
  env: Env,
  id: string,
  by: { source: DisableSource; reason: string },
): Promise<Link | null> {
  const current = await getLinkById(env, id);
  if (!current) return null;
  const updatedAt = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE links SET status = 'disabled', updated_at = ? WHERE id = ?`).bind(
      updatedAt,
      id,
    ),
    logDisableStatement(env, { linkId: id, userId: current.userId, ...by }),
  ]);
  return { ...current, status: 'disabled', updatedAt };
}

/** Re-activates a disabled link. Callers decide whether that's allowed (see `lastDisableSource`). */
export async function enableLink(env: Env, id: string): Promise<Link | null> {
  const current = await getLinkById(env, id);
  if (!current) return null;
  const updatedAt = new Date().toISOString();
  await env.DB.prepare(`UPDATE links SET status = 'active', updated_at = ? WHERE id = ?`)
    .bind(updatedAt, id)
    .run();
  return { ...current, status: 'active', updatedAt };
}
