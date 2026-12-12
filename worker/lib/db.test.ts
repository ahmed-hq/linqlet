import { env as rawEnv } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Env } from './env';
import {
  getLink,
  getLinkById,
  isReservedSlug,
  RESERVED_SLUGS,
  createLink,
  updateLink,
  disableLink,
  listLinksForUser,
  SlugTakenError,
  ReservedSlugError,
  InvalidSlugError,
} from './db';

// `cloudflare:test`'s `env` has no ambient binding types under
// @cloudflare/vitest-plugin (no `ProvidedEnv` augmentation) — cast to this
// project's own `Env` (worker/lib/env.ts), the single source of truth.
const env = rawEnv as unknown as Env;

// This installed version of @cloudflare/vitest-plugin does not reset D1
// storage between individual `it()` blocks within a file (only between test
// files) — despite the package README's "isolated per-test storage"
// bullet, no such per-test reset is wired up here. Clear the table
// ourselves so tests that reuse the same fixture slug/id don't collide.
beforeEach(async () => {
  await env.DB.exec('DELETE FROM links');
});

async function seedLink(overrides: Partial<Record<string, unknown>> = {}) {
  const row = {
    id: 'link_1',
    slug: 'demo',
    domain: null,
    user_id: 'user_1',
    destination_url: 'https://cal.com/demo',
    title: 'Book time with me',
    description: 'Grab 15 minutes.',
    cover_key: 'fixtures/demo.png',
    cover_version: 1,
    status: 'active',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
  await env.DB.prepare(
    `INSERT INTO links (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
    .bind(
      row.id,
      row.slug,
      row.domain,
      row.user_id,
      row.destination_url,
      row.title,
      row.description,
      row.cover_key,
      row.cover_version,
      row.status,
      row.created_at,
      row.updated_at,
    )
    .run();
  return row;
}

describe('getLink', () => {
  it('returns a seeded active link for its slug', async () => {
    await seedLink();
    const link = await getLink(env, 'demo');
    expect(link).toMatchObject({ slug: 'demo', status: 'active', userId: 'user_1' });
  });

  it('returns a seeded disabled link too (caller decides what to do with it)', async () => {
    await seedLink({ id: 'link_2', slug: 'demo-disabled', status: 'disabled' });
    const link = await getLink(env, 'demo-disabled');
    expect(link).toMatchObject({ status: 'disabled' });
  });

  it('returns null for an unknown slug', async () => {
    expect(await getLink(env, 'does-not-exist')).toBeNull();
  });
});

describe('getLinkById', () => {
  it('returns the link by id', async () => {
    await seedLink();
    expect(await getLinkById(env, 'link_1')).toMatchObject({ id: 'link_1' });
  });

  it('returns null for an unknown id', async () => {
    expect(await getLinkById(env, 'nope')).toBeNull();
  });
});

describe('isReservedSlug', () => {
  it.each(RESERVED_SLUGS)('rejects reserved slug %s', (slug) => {
    expect(isReservedSlug(slug)).toBe(true);
  });

  it('accepts an ordinary slug', () => {
    expect(isReservedSlug('book-a-call')).toBe(false);
  });

  it('rejects a mixed-case reserved slug', () => {
    expect(isReservedSlug('Admin')).toBe(true);
  });
});

describe('createLink', () => {
  it('creates a link with a generated 7-char base62 slug', async () => {
    const link = await createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x' });
    expect(link.slug).toMatch(/^[0-9A-Za-z]{7}$/);
    expect(link.userId).toBe('user_1');
    expect(link.coverVersion).toBe(1);
    expect(link.status).toBe('active');
  });

  it('creates a link with a caller-chosen slug', async () => {
    const link = await createLink(env, {
      userId: 'user_1',
      destinationUrl: 'https://cal.com/x',
      slug: 'book-a-call',
    });
    expect(link.slug).toBe('book-a-call');
  });

  it('throws SlugTakenError for a slug already used on the same (null) domain', async () => {
    await createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x', slug: 'taken' });
    await expect(
      createLink(env, { userId: 'user_2', destinationUrl: 'https://cal.com/y', slug: 'taken' }),
    ).rejects.toThrow(SlugTakenError);
  });

  it('throws ReservedSlugError for a reserved word', async () => {
    await expect(
      createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x', slug: 'api' }),
    ).rejects.toThrow(ReservedSlugError);
  });

  it('throws InvalidSlugError for a slug with characters outside [A-Za-z0-9_-]', async () => {
    await expect(
      createLink(env, {
        userId: 'user_1',
        destinationUrl: 'https://cal.com/x',
        slug: 'has a space',
      }),
    ).rejects.toThrow(InvalidSlugError);
  });
});

describe('updateLink', () => {
  it('bumps coverVersion only when coverKey actually changes', async () => {
    const link = await createLink(env, {
      userId: 'user_1',
      destinationUrl: 'https://cal.com/x',
      slug: 'cv-test',
    });
    const same = await updateLink(env, link.id, { coverKey: link.coverKey ?? undefined });
    expect(same?.coverVersion).toBe(1);
    const changed = await updateLink(env, link.id, { coverKey: 'covers/user_1/new.png' });
    expect(changed?.coverVersion).toBe(2);
  });

  it('returns null for an unknown id', async () => {
    expect(await updateLink(env, 'nope', { title: 'x' })).toBeNull();
  });
});

describe('disableLink', () => {
  it('soft-disables without deleting the row', async () => {
    const link = await createLink(env, {
      userId: 'user_1',
      destinationUrl: 'https://cal.com/x',
      slug: 'to-disable',
    });
    const disabled = await disableLink(env, link.id, { source: 'owner', reason: 'test' });
    expect(disabled?.status).toBe('disabled');
    expect(await getLinkById(env, link.id)).toMatchObject({ status: 'disabled' });
    const log = await env.DB.prepare(
      'SELECT source, reason, user_id FROM disable_log WHERE link_id = ?',
    )
      .bind(link.id)
      .first();
    expect(log).toEqual({ source: 'owner', reason: 'test', user_id: 'user_1' });
  });
});

describe('listLinksForUser', () => {
  it("only returns the given user's links", async () => {
    await createLink(env, {
      userId: 'user_a',
      destinationUrl: 'https://cal.com/a',
      slug: 'a-link',
    });
    await createLink(env, {
      userId: 'user_b',
      destinationUrl: 'https://cal.com/b',
      slug: 'b-link',
    });
    const links = await listLinksForUser(env, 'user_a');
    expect(links.map((l) => l.slug)).toEqual(['a-link']);
  });
});
