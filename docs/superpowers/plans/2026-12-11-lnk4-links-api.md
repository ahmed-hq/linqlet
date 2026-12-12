# Data Model, Links API, Destination Allow-list (LNK-4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Links live in D1 and can be created, read, updated and soft-disabled through a user-scoped API; only allow-listed destination hosts can be wrapped; the redirect engine (LNK-2) reads links from D1 instead of the fixture map.

**Architecture:** `worker/lib/db.ts` replaces `worker/lib/links.ts`'s fixture with D1-backed reads/writes (`getLink`, `getLinkById`, `listLinksForUser`, `createLink`, `updateLink`, `disableLink`, slug generation/validation), behind a `links`/`brand_kits`/`clicks_daily` D1 schema. `worker/lib/allowlist.ts` is a pure host-matching function. `worker/routes/links.ts` is one Hono router mounted at `/api`, covering the links CRUD, the cover-bytes upload endpoint, and the unfurl-prefill endpoint — all three gated by a `userId` context variable that LNK-5's real `requireUser` middleware will populate; until LNK-5 lands, the router 401s closed rather than running unauthenticated. Worker tests move from the plain `node` Vitest pool to `@cloudflare/vitest-plugin` so `db.ts` can be tested against real D1 (migrations applied, constraints enforced) instead of a hand-mocked binding.

**Tech Stack:** Hono, D1 (`env.DB`), KV (`env.COVERS`, already wired by `worker/lib/covers.ts`), `zod` (new dependency — see Deviations), Cloudflare `HTMLRewriter` for unfurl parsing, `@cloudflare/vitest-plugin` (new dev dependency) for worker tests — **not** `@cloudflare/vitest-pool-workers` (see the Task 1 update below: that package is deprecated/renamed upstream and can't start against this project's `compatibility_date`).

**Spec:** LNK-4 Todoist issue (`https://app.todoist.com/app/task/6j8Q7Jp3cRVCHQgj`), the trust-rule and stack sections of `CLAUDE.md`, and LNK-5's issue (`https://app.todoist.com/app/task/6j8VR4Fvm76rWxGj`) for the `requireUser` coordination point.

## Deviations from the ticket brief (flag in the PR, don't silently widen scope)

- **Covers are KV, not R2.** Commit `8487a43` (before this ticket was picked up) already moved cover storage to KV (`env.COVERS`, `worker/lib/covers.ts`). KV has no presigned/direct-upload mechanism the way R2 does, so `POST /api/covers` cannot be a "signed upload to R2" as the brief says — it accepts the image bytes directly in the request body and writes them to KV itself via the existing `putCover`. Same validation (PNG/JPEG/WebP, 5 MB cap, `covers/:userId/:uuid` key shape), different transport.
- **`zod` is a new dependency.** The brief requires "zod validation on every input" across five endpoints with overlapping optional fields. Hand-written validation would duplicate type guards per field and drift from the TypeScript types; zod keeps validation and inference in one declaration and is small enough not to meaningfully affect the Worker bundle (validation runs only on the authenticated write endpoints, never on the `/:slug` redirect hot path).
- **`/api/covers` and `/api/unfurl` are gated behind the same `userId` guard as `/api/links`,** even though the brief's explicit "auth required" list only names the links CRUD routes. Both fetch or store arbitrary bytes server-side on a public Worker; leaving them open to signed-out callers is an abuse surface the brief's own "account required to create links" goal (LNK-5) argues against. Flag this choice in the PR in case Ahmed wants `/api/unfurl` open to signed-out users for some other flow.
- **Unfurl's SSRF guard is a hostname/IP-literal blocklist, not a DNS-rebinding-proof check.** The brief says "block private IPs"; a fully rigorous version would resolve DNS and re-check after every redirect hop, which is the kind of thing LNK-9 ("Web Risk checks") is explicitly scoped to cover. This plan blocks the obvious private/loopback/link-local ranges and `localhost` before fetching, and does not re-validate the resolved IP or follow-redirect targets.
- **`getLink` gains an `env` parameter.** The LNK-2 plan pinned `getLink(slug: string): Promise<Link | null>` with "no `env` parameter" as a constraint for the fixture version. A D1-backed implementation has no way to reach `env.DB` without one — this plan uses `getLink(env: Env, slug: string)`, matching the existing `getCover(env, key)` convention in `worker/lib/covers.ts`. Both call sites (`redirect.ts`, `cover.ts`) are updated in Task 2.

## Global Constraints

- D1 tables: `links` (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status `active`|`disabled`, created_at, updated_at), `brand_kits` (user_id, name, avatar_key, logo_key, colors JSON, font), `clicks_daily` (link_id, day, count). No `users`/`sessions` tables — those are LNK-5's.
- Slugs are 7-char random base62, collision-checked, unique per `(domain, slug)` — not globally. `domain` is nullable (custom domains are LNK-15); every link this ticket creates has `domain = NULL`.
- Reserved slugs are rejected regardless of who's creating the link: `api, c, app, login, logout, signin, signup, auth, admin, dashboard, settings, assets, static, www`.
- Allow-listed destination hosts (`https://` only; matches the host itself or any subdomain): `cal.com, calendly.com, x.com, twitter.com, notion.so, notion.site, linear.app, figma.com, framer.website, github.com, youtube.com, loom.com, docs.google.com, linkedin.com`.
- `PATCH /api/links/:id` bumps `cover_version` only when the patch's `coverKey` differs from the link's current `coverKey`.
- `DELETE /api/links/:id` soft-disables (sets `status = 'disabled'`); it never deletes the row.
- Every `/api/*` response is JSON, success and error alike (`{ error: "code" }` on failure) — never an HTML error page.
- Cover uploads: PNG/JPEG/WebP only, 5 MB cap, stored at `covers/:userId/:uuid`.
- Unfurl: 3s timeout, private/loopback/link-local hosts blocked, response body capped at 2 MB read.
- Out of scope (do not build): Web Risk checks, rate limiting (LNK-9), any UI, the `users`/`sessions` schema (LNK-5), custom-domain-aware lookups (LNK-15).

## Review Focus

- A `POST /api/links` whose `destinationUrl` host isn't on the allow-list must be rejected with a clear `400`, not silently created or 500'd — this is one of the ticket's two explicit "Done when" criteria. Covered in Task 4's route tests.
- A signed-in user hitting `GET/PATCH/DELETE /api/links/:id` for a link they don't own must get a `404`, never the other user's data and never a successful mutation. Covered in Task 4.
- A user-chosen slug that collides with an existing `(domain, slug)` must return `409`, not silently overwrite the existing link or throw an unhandled D1 constraint error past the route layer. Covered in Task 2 (`db.ts`) and Task 4 (route-level mapping to `409`).
- A reserved slug (`api`, `c`, …) must be rejected at creation, since the redirect engine's catch-all route would otherwise let a user shadow a real top-level route. Covered in Task 2 and Task 4.
- `GET /api/unfurl?url=` against a private/loopback/link-local host must be blocked before any `fetch` happens (SSRF). Covered in Task 6.

---

### Task 1: Move worker tests onto `@cloudflare/vitest-plugin` — COMPLETE, updated below to match what actually shipped

D1 (and the slug-collision logic in particular) is worth testing against a real database rather than a hand-mocked `D1Database`. This task only swaps the test runtime; it changes no application code and no existing test file.

> **Post-implementation note:** the brief originally named `@cloudflare/vitest-pool-workers`. That package is deprecated upstream, renamed to `@cloudflare/vitest-plugin`, and its last release bundles a `workerd` too old to start against this project's `compatibility_date: "2026-12-01"` — it fails before any test runs. The implementer installed `@cloudflare/vitest-plugin@^1.11.3` instead (same maintainers, same purpose, actively updated) and adapted the config/API shape accordingly (ruling recorded in the SDD ledger). **Every task below this point that imports from `cloudflare:test` must account for this:** the package's `cloudflare:test` module has no `ProvidedEnv` augmentation, so `env` there is typed as an empty `Cloudflare.Env` — any test file that does `import { env } from 'cloudflare:test'` and then calls `env.DB`/`env.COVERS` needs a local cast, e.g. `import { env as rawEnv } from 'cloudflare:test'; import type { Env } from '<path to worker/lib/env.ts>'; const env = rawEnv as unknown as Env;`. This plan's remaining task texts have been updated with that cast everywhere they use `env` this way.

**Files (as actually changed):**
- Modified: `package.json` / `package-lock.json` — new devDependency `@cloudflare/vitest-plugin: ^1.11.3` (no other dependency versions changed)
- Modified: `vitest.config.ts` — the `worker` project is now the path reference `'./worker/vitest.config.ts'`
- Modified: `tsconfig.worker.json` — added `@cloudflare/vitest-plugin/types` to `types`
- Created: `worker/vitest.config.ts`
- Created: `worker/test/apply-migrations.ts`

**Interfaces:**
- Produces: a `worker` Vitest project that runs inside real `workerd`/Miniflare, with `env.DB` and `env.COVERS` as real bindings, and any D1 migrations under `migrations/` applied before each test file runs. Later tasks import `{ env } from 'cloudflare:test'` to get those real bindings, **cast as described in the note above**.

- [x] **Step 1: Install the dependency** — `@cloudflare/vitest-plugin@^1.11.3` (see note above for why, not the brief's original package name).

- [x] **Step 2: `worker/vitest.config.ts`**, as built:

```ts
import path from 'node:path';
import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, '../migrations'));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: '../wrangler.jsonc' },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations, APP_ENV: 'test' } },
      }),
    ],
    test: {
      name: 'worker',
      include: ['**/*.test.ts'],
      setupFiles: ['./test/apply-migrations.ts'],
    },
  };
});
```

- [x] **Step 3: `worker/test/apply-migrations.ts`**, as built — corrected by Task 2 (see that task's Deviation #1): a `setupFiles` entry only *imports* the module, it never calls an exported function, so the original `export default async function setup() { ... }` shape silently never ran. Every D1 query across every worker test file was hitting a tableless database until Task 2's own tests exposed it. Fixed to top-level `await`:

```ts
import { env, applyD1Migrations, type D1Migration } from 'cloudflare:test';

interface TestEnv {
  DB: D1Database;
  TEST_MIGRATIONS: D1Migration[];
}

const { DB, TEST_MIGRATIONS } = env as unknown as TestEnv;
await applyD1Migrations(DB, TEST_MIGRATIONS);
```

> **Second post-implementation note (from Task 2):** this installed `@cloudflare/vitest-plugin` version does **not** reset D1/KV storage between individual `it()` blocks within one test file — only between test *files* — despite its README's claim of per-test isolation. (This matches the pre-flight ledger's ruling that the plan doesn't rely on per-test isolation — but the pre-flight scan missed that Task 2's own `db.test.ts` *does* reuse a fixed id (`'link_1'`) across two separate `describe` blocks via a shared `seedLink()` helper's default, which collides without a fix.) Task 2 added a top-level `beforeEach` in every test file it seeds D1/KV fixtures into (`db.test.ts`: `DELETE FROM links`; `redirect.test.ts`: same; `cover.test.ts`: same plus `env.COVERS.delete('fixtures/demo.png')`). **Any later task that seeds D1/KV rows with a fixed id/slug/key reused across more than one `it()` in the same file needs the same `beforeEach` cleanup.** Tasks 4-6 build `worker/routes/links.test.ts` incrementally; their planned tests use freshly-generated ids/slugs per call (no fixed literals reused across tests), so this plan has not added the same cleanup there — but double-check this still holds as that file grows, since storage persists for the file's whole run.

- [x] **Step 4:** `vitest.config.ts`'s `projects` array points at `'./worker/vitest.config.ts'`.

- [x] **Step 5:** `tsconfig.worker.json`'s `types` array includes `@cloudflare/vitest-plugin/types` (not a bare `@cloudflare/vitest-plugin` — the ambient `cloudflare:test` types live on that subpath).

- [x] **Step 6:** `npm test` — 7 test files, 42 tests, all pass; zero existing test files touched.

- [x] **Step 7: Commit**

Commit `62511cf2d412ce8e73fa47894a8ae943c569417b` — "LNK-4: run worker tests under vitest-pool-workers for real D1" (subject text kept from the brief; it still accurately describes the outcome).

---

### Task 2: D1 schema and `worker/lib/db.ts`, replacing the LNK-2 fixture

**Files:**
- Create: `migrations/0001_links_schema.sql`
- Create: `worker/lib/db.ts`
- Create: `worker/lib/db.test.ts`
- Delete: `worker/lib/links.ts`, `worker/lib/links.test.ts`
- Modify: `worker/routes/redirect.ts`, `worker/routes/redirect.test.ts`
- Modify: `worker/routes/cover.ts`, `worker/routes/cover.test.ts`

**Interfaces:**
- Produces, from `worker/lib/db.ts`:
  - `interface Link { id: string; slug: string; domain: string | null; userId: string; destinationUrl: string; title: string; description: string; coverKey: string | null; coverVersion: number; status: 'active' | 'disabled'; createdAt: string; updatedAt: string }`
  - `getLink(env: Env, slug: string): Promise<Link | null>` — free-tier lookup (`domain IS NULL`); used by Task 4 (`redirect.ts`) and Task 4 (`cover.ts`, already-modified call site).
  - `getLinkById(env: Env, id: string): Promise<Link | null>`
  - `listLinksForUser(env: Env, userId: string): Promise<Link[]>`
  - `isReservedSlug(slug: string): boolean`, `export const RESERVED_SLUGS: readonly string[]`
  - `interface CreateLinkInput { userId: string; destinationUrl: string; slug?: string; title?: string; description?: string }`
  - `createLink(env: Env, input: CreateLinkInput): Promise<Link>` — throws `ReservedSlugError` / `InvalidSlugError` / `SlugTakenError` (all exported classes extending `Error`)
  - `interface UpdateLinkInput { destinationUrl?: string; title?: string; description?: string; coverKey?: string }`
  - `updateLink(env: Env, id: string, patch: UpdateLinkInput): Promise<Link | null>` (`null` if `id` doesn't exist)
  - `disableLink(env: Env, id: string): Promise<Link | null>`
- Consumed by: Task 4's route handlers (all of the above except the two now-private slug helpers, which Task 4 only reaches indirectly through `createLink`'s thrown errors).

- [ ] **Step 1: Create the migration**

```bash
npx wrangler d1 migrations create linqlet-db links_schema
```

Expected output file: `migrations/0001_links_schema.sql`. Fill it with:

```sql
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
```

The `COALESCE(domain, '')` expression index is what makes `(domain, slug)` uniqueness actually hold when `domain` is `NULL` — plain SQLite `UNIQUE(domain, slug)` would treat every `NULL` as distinct and let two free-tier links collide on the same slug.

- [ ] **Step 2: Write the failing tests for reads and slug helpers**

```ts
import { env as rawEnv } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { Env } from './env';
import { getLink, getLinkById, isReservedSlug, RESERVED_SLUGS } from './db';

// `cloudflare:test`'s `env` has no ambient binding types under
// @cloudflare/vitest-plugin (no `ProvidedEnv` augmentation) — cast to this
// project's own `Env` (worker/lib/env.ts), the single source of truth.
const env = rawEnv as unknown as Env;

async function seedLink(overrides: Partial<Record<string, unknown>> = {}) {
  const row = {
    id: 'link_1', slug: 'demo', domain: null, user_id: 'user_1',
    destination_url: 'https://cal.com/demo', title: 'Book time with me',
    description: 'Grab 15 minutes.', cover_key: 'fixtures/demo.png', cover_version: 1,
    status: 'active', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
  await env.DB.prepare(
    `INSERT INTO links (id, slug, domain, user_id, destination_url, title, description, cover_key, cover_version, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(row.id, row.slug, row.domain, row.user_id, row.destination_url, row.title, row.description, row.cover_key, row.cover_version, row.status, row.created_at, row.updated_at).run();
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
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run worker/lib/db.test.ts`
Expected: FAIL with "Cannot find module './db'".

- [ ] **Step 4: Implement reads and slug helpers in `worker/lib/db.ts`**

Write a private `mapRow` converting a D1 row (snake_case) to the camelCase `Link` shape (`cover_version` → `Number(row.cover_version)`). `getLink` runs `SELECT * FROM links WHERE slug = ? AND domain IS NULL` via `env.DB.prepare(...).bind(slug).first()`, mapping the row or returning `null`. `getLinkById` is the same against `WHERE id = ?`. `RESERVED_SLUGS` is the exact array from Global Constraints; `isReservedSlug` does a case-sensitive `includes` check against it.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run worker/lib/db.test.ts`
Expected: PASS.

- [ ] **Step 6: Write the failing tests for `createLink`, `updateLink`, `disableLink`**

```ts
import {
  createLink, updateLink, disableLink, listLinksForUser,
  SlugTakenError, ReservedSlugError, InvalidSlugError,
} from './db';

describe('createLink', () => {
  it('creates a link with a generated 7-char base62 slug', async () => {
    const link = await createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x' });
    expect(link.slug).toMatch(/^[0-9A-Za-z]{7}$/);
    expect(link.userId).toBe('user_1');
    expect(link.coverVersion).toBe(1);
    expect(link.status).toBe('active');
  });

  it('creates a link with a caller-chosen slug', async () => {
    const link = await createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x', slug: 'book-a-call' });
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
      createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x', slug: 'has a space' }),
    ).rejects.toThrow(InvalidSlugError);
  });
});

describe('updateLink', () => {
  it('bumps coverVersion only when coverKey actually changes', async () => {
    const link = await createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x', slug: 'cv-test' });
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
    const link = await createLink(env, { userId: 'user_1', destinationUrl: 'https://cal.com/x', slug: 'to-disable' });
    const disabled = await disableLink(env, link.id);
    expect(disabled?.status).toBe('disabled');
    expect(await getLinkById(env, link.id)).toMatchObject({ status: 'disabled' });
  });
});

describe('listLinksForUser', () => {
  it('only returns the given user\'s links', async () => {
    await createLink(env, { userId: 'user_a', destinationUrl: 'https://cal.com/a', slug: 'a-link' });
    await createLink(env, { userId: 'user_b', destinationUrl: 'https://cal.com/b', slug: 'b-link' });
    const links = await listLinksForUser(env, 'user_a');
    expect(links.map((l) => l.slug)).toEqual(['a-link']);
  });
});
```

- [ ] **Step 7: Run the tests to verify they fail**

Run: `npx vitest run worker/lib/db.test.ts`
Expected: FAIL — `createLink`/`updateLink`/`disableLink`/`listLinksForUser`/the three error classes don't exist yet.

- [ ] **Step 8: Implement writes in `worker/lib/db.ts`**

- `SlugTakenError`, `ReservedSlugError`, `InvalidSlugError`: `export class X extends Error {}`.
- A private `isValidSlugFormat(slug: string): boolean` matching `/^[A-Za-z0-9_-]{1,50}$/`.
- A private `randomSlug(): string` producing 7 characters from `0-9A-Za-z` using `crypto.getRandomValues`.
- `createLink`: if `input.slug` is given, validate format (`InvalidSlugError`) then reserved-ness (`ReservedSlugError`); otherwise loop calling `randomSlug()` (cap at, say, 10 attempts before throwing — random 7-char base62 collisions should never exhaust this in practice). Insert via `env.DB.prepare('INSERT INTO links (...) VALUES (...)')` with a generated `id = crypto.randomUUID()`, `domain = null`, `cover_version = 1`, `status = 'active'`, `created_at = updated_at = new Date().toISOString()`. If the insert throws and the error message contains `UNIQUE constraint failed` (D1's `D1Error`/`message` surfaces this), and the slug was caller-chosen, rethrow as `SlugTakenError`; if it was generated, retry with a new random slug instead of failing. Return the mapped row (re-`SELECT` by id, or build the `Link` from the known insert values — either is fine, the test only checks the return shape).
- `updateLink`: fetch current row by id; `null` if missing. Build the merged values; if `patch.coverKey !== undefined && patch.coverKey !== current.coverKey`, set `cover_version = current.coverVersion + 1`, else keep it. `UPDATE links SET ... , updated_at = ? WHERE id = ?`. Return the updated `Link`.
- `disableLink`: `UPDATE links SET status = 'disabled', updated_at = ? WHERE id = ?`; return `null` if no row matched (check `meta.changes` on the D1 result), else the updated `Link`.
- `listLinksForUser`: `SELECT * FROM links WHERE user_id = ? ORDER BY created_at DESC`, mapped.

- [ ] **Step 9: Run the tests to verify they pass**

Run: `npx vitest run worker/lib/db.test.ts`
Expected: PASS.

- [ ] **Step 10: Point the redirect and cover routes at `db.ts`, delete the fixture**

In `worker/routes/redirect.ts` and `worker/routes/cover.ts`, change `import { getLink } from '../lib/links'` to `import { getLink } from '../lib/db'`, and `getLink(c.req.param('slug'))` to `getLink(c.env, c.req.param('slug'))`. Delete `worker/lib/links.ts` and `worker/lib/links.test.ts`.

In `worker/routes/redirect.test.ts`, replace the hand-built `const env = {} as Env` with real `env` from `cloudflare:test`, cast the same way as Task 2 Step 2 (`import { env as rawEnv } from 'cloudflare:test'; const env = rawEnv as unknown as Env;`, using the existing `Env` import from `../lib/env`), and in a top-level `beforeEach`, seed both fixtures it uses into `env.DB` with the same raw `INSERT` shown in Task 2 Step 2's `seedLink`: `demo` (`status: 'active'`, `destination_url: 'https://cal.com/demo'`, `cover_key: 'fixtures/demo.png'`, `cover_version: 1`) and `demo-disabled` (same shape, `status: 'disabled'`). `nope` stays unseeded — that's what makes the 404 test exercise a real miss.

In `worker/routes/cover.test.ts`, drop the `envWithCovers` helper and import real `env` from `cloudflare:test`, cast the same way (`import { env as rawEnv } from 'cloudflare:test'; const env = rawEnv as unknown as Env;`). It has three cases; seed D1/KV per case, not uniformly:
- *"serves the cover bytes..."*: seed `demo` into `env.DB` (as above) **and** put its bytes into KV: `await env.COVERS.put('fixtures/demo.png', new Uint8Array([1, 2, 3]).buffer, { metadata: { contentType: 'image/png' } });`.
- *"404s when the slug has no fixture"*: seed nothing — `does-not-exist` has no D1 row, so `getLink` already returns `null` before KV is ever touched.
- *"404s when the fixture exists but the KV entry is missing"*: seed `demo` into `env.DB` (so `getLink` succeeds) but do **not** call `env.COVERS.put` — the point of this case is a D1 hit with a KV miss.

- [ ] **Step 11: Run the full suite**

Run: `npm test`
Expected: PASS — `db.test.ts`, updated `redirect.test.ts` and `cover.test.ts`, and everything untouched (`bots.test.ts`, `card-html.test.ts`, `index.test.ts`).

- [ ] **Step 12: Commit**

```bash
git add migrations/0001_links_schema.sql worker/lib/db.ts worker/lib/db.test.ts worker/routes/redirect.ts worker/routes/redirect.test.ts worker/routes/cover.ts worker/routes/cover.test.ts
git rm worker/lib/links.ts worker/lib/links.test.ts
git commit -m "LNK-4: back links with D1 via worker/lib/db.ts, retire the fixture"
```

---

### Task 3: Destination allow-list — `worker/lib/allowlist.ts`

**Files:**
- Create: `worker/lib/allowlist.ts`
- Create: `worker/lib/allowlist.test.ts`

**Interfaces:**
- Produces: `export const ALLOWED_HOSTS: readonly string[]` and `isAllowedDestination(url: string): boolean` — used by Task 4 (`routes/links.ts`).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { isAllowedDestination, ALLOWED_HOSTS } from './allowlist';

describe('isAllowedDestination', () => {
  it.each(ALLOWED_HOSTS)('allows https://%s/anything', (host) => {
    expect(isAllowedDestination(`https://${host}/anything`)).toBe(true);
  });

  it('allows a subdomain of an allow-listed host', () => {
    expect(isAllowedDestination('https://app.cal.com/x')).toBe(true);
  });

  it('rejects a host not on the list', () => {
    expect(isAllowedDestination('https://evil.example.com/x')).toBe(false);
  });

  it('rejects a lookalike host that merely ends with an allowed one', () => {
    expect(isAllowedDestination('https://notcal.com/x')).toBe(false);
  });

  it('rejects http:// even for an allow-listed host', () => {
    expect(isAllowedDestination('http://cal.com/x')).toBe(false);
  });

  it('rejects a malformed URL', () => {
    expect(isAllowedDestination('not-a-url')).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run worker/lib/allowlist.test.ts`
Expected: FAIL with "Cannot find module './allowlist'".

- [ ] **Step 3: Implement `worker/lib/allowlist.ts`**

`ALLOWED_HOSTS` is the exact array from Global Constraints. `isAllowedDestination` wraps `new URL(url)` in a `try/catch` (malformed → `false`), checks `parsed.protocol === 'https:'`, then checks `ALLOWED_HOSTS.some((host) => parsed.hostname === host || parsed.hostname.endsWith(\`.${host}\`))`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run worker/lib/allowlist.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add worker/lib/allowlist.ts worker/lib/allowlist.test.ts
git commit -m "LNK-4: add the destination allow-list"
```

---

### Task 4: Links CRUD API — `worker/routes/links.ts`

**Files:**
- Modify: `worker/lib/env.ts` (add `Variables` to `AppBindings`)
- Create: `worker/routes/links.ts`
- Create: `worker/routes/links.test.ts`
- Modify: `worker/index.ts` (mount the router)
- Modify: `package.json` (new `zod` dependency)

**Interfaces:**
- Consumes: `createLink`, `updateLink`, `disableLink`, `getLinkById`, `listLinksForUser`, `SlugTakenError`, `ReservedSlugError`, `InvalidSlugError`, `Link` (Task 2); `isAllowedDestination` (Task 3).
- Produces: `export const links = new Hono<AppBindings>()`, mounted at `/api` — `POST /api/links`, `GET /api/links`, `GET /api/links/:id`, `PATCH /api/links/:id`, `DELETE /api/links/:id`. Reads the caller's id via `c.get('userId')`; 401s if unset. (Task 5 and Task 6 extend this same router with `/api/covers` and `/api/unfurl`.)

- [ ] **Step 1: Install `zod`**

```bash
npm install zod
```

- [ ] **Step 2: Add `Variables` to `AppBindings`**

In `worker/lib/env.ts`, change `export type AppBindings = { Bindings: Env };` to:

```ts
export type AppBindings = { Bindings: Env; Variables: { userId?: string } };
```

Add a one-line comment: `userId` is set by LNK-5's `requireUser` middleware once it exists; until then, routes that need it 401 when it's unset.

- [ ] **Step 3: Write the failing tests**

```ts
import { env as rawEnv } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { links } from './links';

// Cast as in Task 2 Step 2 — @cloudflare/vitest-plugin's `cloudflare:test`
// has no ambient binding types.
const env = rawEnv as unknown as Env;

function appAs(userId: string | undefined) {
  const app = new Hono<AppBindings>();
  app.use('*', async (c, next) => {
    if (userId) c.set('userId', userId);
    await next();
  });
  app.route('/api', links);
  return app;
}

describe('links API auth', () => {
  it('401s every route when signed out', async () => {
    const res = await appAs(undefined).request('/api/links', {}, env);
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({ error: 'unauthorized' });
  });
});

describe('POST /api/links', () => {
  it('creates a link for an allow-listed destination', async () => {
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/demo' }),
    }, env);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.destinationUrl).toBe('https://cal.com/demo');
    expect(body.slug).toMatch(/^[0-9A-Za-z]{7}$/);
  });

  it('rejects a destination not on the allow-list', async () => {
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://evil.example.com' }),
    }, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'destination_not_allowed' });
  });

  it('409s a caller-chosen slug that is already taken', async () => {
    const app = appAs('user_1');
    await app.request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/a', slug: 'dup-slug' }),
    }, env);
    const res = await app.request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/b', slug: 'dup-slug' }),
    }, env);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ error: 'slug_taken' });
  });

  it('400s a reserved slug', async () => {
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'https://cal.com/x', slug: 'api' }),
    }, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'slug_reserved' });
  });

  it('400s an invalid body', async () => {
    const res = await appAs('user_1').request('/api/links', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ destinationUrl: 'not-a-url' }),
    }, env);
    expect(res.status).toBe(400);
  });
});

describe('GET /api/links and /api/links/:id', () => {
  it('lists only the caller\'s own links', async () => {
    const owner = appAs('user_a');
    await owner.request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    await appAs('user_b').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/b' }) }, env);
    const res = await owner.request('/api/links', {}, env);
    const body = await res.json();
    expect(body.links).toHaveLength(1);
    expect(body.links[0].destinationUrl).toBe('https://cal.com/a');
  });

  it('404s GET /api/links/:id for another user\'s link', async () => {
    const createRes = await appAs('user_a').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json();
    const res = await appAs('user_b').request(`/api/links/${id}`, {}, env);
    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/links/:id', () => {
  it('404s for a non-owner', async () => {
    const createRes = await appAs('user_a').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json();
    const res = await appAs('user_b').request(`/api/links/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'nope' }) }, env);
    expect(res.status).toBe(404);
  });

  it('updates title/description for the owner', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json();
    const res = await owner.request(`/api/links/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'New title' }) }, env);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.title).toBe('New title');
  });
});

describe('DELETE /api/links/:id', () => {
  it('soft-disables for the owner', async () => {
    const owner = appAs('user_a');
    const createRes = await owner.request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json();
    const res = await owner.request(`/api/links/${id}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(200);
    const getRes = await owner.request(`/api/links/${id}`, {}, env);
    const body = await getRes.json();
    expect(body.status).toBe('disabled');
  });

  it('404s for a non-owner', async () => {
    const createRes = await appAs('user_a').request('/api/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ destinationUrl: 'https://cal.com/a' }) }, env);
    const { id } = await createRes.json();
    const res = await appAs('user_b').request(`/api/links/${id}`, { method: 'DELETE' }, env);
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 4: Run the tests to verify they fail**

Run: `npx vitest run worker/routes/links.test.ts`
Expected: FAIL with "Cannot find module './links'".

- [ ] **Step 5: Implement `worker/routes/links.ts`**

```ts
export const links = new Hono<AppBindings>();

export const requireUserId = async (c: Context<AppBindings>, next: () => Promise<void>) => {
  if (!c.get('userId')) return c.json({ error: 'unauthorized' }, 401);
  await next();
};

links.use('/links', requireUserId);
links.use('/links/*', requireUserId);
```

> **Post-implementation correction:** a bare `links.use('*', ...)` looked right in isolation (all route tests passed), but once this router is mounted at `/api` in `worker/index.ts`, Hono treats `'*'` as matching *every* path under that mount point — including `/api/nope`, which has no route in `links` at all and should fall through to the top-level `404 { error: 'not_found' }` handler. A bare `'*'` guard intercepts it first and returns `401` instead, which broke two existing `worker/index.test.ts` tests. The fix is to scope the guard to the exact paths this router actually defines, as shown above. **This is why Tasks 5 and 6 below each register `requireUserId` on their own new paths explicitly (`/covers`, `/unfurl`) instead of relying on a blanket guard that doesn't actually cover them.** Import `Context` from `hono` for the type annotation.

Define zod schemas: `createLinkSchema = z.object({ destinationUrl: z.string().url(), slug: z.string().min(1).max(50).optional(), title: z.string().max(200).optional(), description: z.string().max(1000).optional() })`; `updateLinkSchema = createLinkSchema.partial().extend({ coverKey: z.string().optional() })` minus requiring `destinationUrl` (it's already optional via `.partial()`).

Serialize a `Link` to its JSON response shape by spreading it as-is (the camelCase fields already match what the tests expect: `id`, `slug`, `destinationUrl`, `title`, `description`, `coverKey`, `coverVersion`, `status`, `userId`, `createdAt`, `updatedAt`).

- `POST /links`: parse body with `createLinkSchema` (`safeParse`; `400 { error: 'invalid_input' }` on failure). If `!isAllowedDestination(data.destinationUrl)`, `400 { error: 'destination_not_allowed' }`. Call `createLink(c.env, { userId: c.get('userId')!, ...data })`; catch `SlugTakenError` → `409 { error: 'slug_taken' }`, `ReservedSlugError` → `400 { error: 'slug_reserved' }`, `InvalidSlugError` → `400 { error: 'invalid_slug' }`. Success → `201` with the serialized link.
- `GET /links`: `c.json({ links: await listLinksForUser(c.env, c.get('userId')!) })`.
- A private helper `requireOwnedLink(c, id)` fetching via `getLinkById`, returning the link or writing a `404 { error: 'not_found' }` response and returning `null` — used by the next three routes to collapse "missing or not yours" into one check.
- `GET /links/:id`: via the helper, `200` with the serialized link.
- `PATCH /links/:id`: via the helper; parse body with `updateLinkSchema`; if `destinationUrl` present, allow-list check same as `POST`; call `updateLink`; `200` with the serialized result.
- `DELETE /links/:id`: via the helper; call `disableLink`; `200 { ok: true }`.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run worker/routes/links.test.ts`
Expected: PASS.

- [ ] **Step 7: Mount the router**

In `worker/index.ts`, import `links` from `./routes/links` and add `.route('/api', links)` to the chain (order relative to `health`/`cover`/`redirect` doesn't matter — the paths don't overlap).

- [ ] **Step 8: Run the full suite**

Run: `npm test`
Expected: PASS, including `worker/index.test.ts` unchanged.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json worker/lib/env.ts worker/routes/links.ts worker/routes/links.test.ts worker/index.ts
git commit -m "LNK-4: add the user-scoped links CRUD API"
```

---

### Task 5: Cover upload endpoint — `POST /api/covers`

**Files:**
- Modify: `worker/routes/links.ts`, `worker/routes/links.test.ts`

**Interfaces:**
- Consumes: `putCover(env, key, body, contentType)` from `worker/lib/covers.ts` (unchanged).
- Produces: `POST /api/covers` on the same `links` router, returning `{ coverKey: string }`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('POST /api/covers', () => {
  it('stores the bytes in KV and returns a covers/:userId/:uuid key', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const res = await appAs('user_1').request('/api/covers', {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: bytes,
    }, env);
    expect(res.status).toBe(201);
    const { coverKey } = await res.json();
    expect(coverKey).toMatch(/^covers\/user_1\/[0-9a-f-]{36}$/);
  });

  it('rejects an unsupported content type', async () => {
    const res = await appAs('user_1').request('/api/covers', {
      method: 'POST',
      headers: { 'content-type': 'image/gif' },
      body: new Uint8Array([1]),
    }, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'unsupported_media_type' });
  });

  it('rejects a body over 5 MB', async () => {
    const bytes = new Uint8Array(5 * 1024 * 1024 + 1);
    const res = await appAs('user_1').request('/api/covers', {
      method: 'POST',
      headers: { 'content-type': 'image/png' },
      body: bytes,
    }, env);
    expect(res.status).toBe(413);
    await expect(res.json()).resolves.toEqual({ error: 'payload_too_large' });
  });

  it('401s when signed out', async () => {
    const res = await appAs(undefined).request('/api/covers', {
      method: 'POST', headers: { 'content-type': 'image/png' }, body: new Uint8Array([1]),
    }, env);
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run worker/routes/links.test.ts`
Expected: FAIL — `POST /api/covers` doesn't exist (404 instead of the expected statuses).

- [ ] **Step 3: Implement the route**

Add to `worker/routes/links.ts`: `const ALLOWED_COVER_TYPES = ['image/png', 'image/jpeg', 'image/webp']; const MAX_COVER_BYTES = 5 * 1024 * 1024;`

Register the same `requireUserId` guard Task 4 defined, on this route's own path — **not** a bare `'*'`, which Task 4 found swallows sibling 404s once mounted at `/api` (see that task's post-implementation correction): `links.use('/covers', requireUserId);`

```ts
links.post('/covers', async (c) => {
  const contentType = c.req.header('content-type') ?? '';
  if (!ALLOWED_COVER_TYPES.includes(contentType)) {
    return c.json({ error: 'unsupported_media_type' }, 400);
  }
  const body = await c.req.arrayBuffer();
  if (body.byteLength > MAX_COVER_BYTES) {
    return c.json({ error: 'payload_too_large' }, 413);
  }
  const coverKey = `covers/${c.get('userId')}/${crypto.randomUUID()}`;
  await putCover(c.env, coverKey, body, contentType);
  return c.json({ coverKey }, 201);
});
```

Import `putCover` from `../lib/covers`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run worker/routes/links.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add worker/routes/links.ts worker/routes/links.test.ts
git commit -m "LNK-4: add POST /api/covers upload endpoint"
```

---

### Task 6: Unfurl endpoint — `GET /api/unfurl`

**Files:**
- Modify: `worker/routes/links.ts`, `worker/routes/links.test.ts`

**Interfaces:**
- Produces: `GET /api/unfurl?url=` on the same `links` router, returning `{ title: string | null, description: string | null, image: string | null }`.

- [ ] **Step 1: Write the failing tests**

Task 1 switched the worker test project from the brief's original `@cloudflare/vitest-pool-workers` to `@cloudflare/vitest-plugin` (see Task 1's post-implementation note) — confirm `fetchMock` is still exported from `cloudflare:test` under that package before writing these tests (`grep -r fetchMock node_modules/@cloudflare/vitest-plugin`); if it moved or was renamed, adjust the import accordingly and note it in your report. The intercept API below (`fetchMock.get(...).intercept(...).reply(...)`, `activate()`, `assertNoPendingInterceptors()`) is undici's `MockAgent` shape, which `@cloudflare/vitest-pool-workers` re-exported as-is — check it's unchanged in the renamed package too.

```ts
import { fetchMock } from 'cloudflare:test';

const SAMPLE_HTML = `<!doctype html><html><head>
  <title>Fallback Title</title>
  <meta property="og:title" content="OG Title">
  <meta property="og:description" content="OG description">
  <meta property="og:image" content="https://example.com/cover.png">
</head><body></body></html>`;

describe('GET /api/unfurl', () => {
  beforeAll(() => fetchMock.activate());
  afterEach(() => fetchMock.assertNoPendingInterceptors());

  it('extracts og:title/description/image, preferring them over <title>', async () => {
    fetchMock.get('https://example.com').intercept({ path: '/' }).reply(200, SAMPLE_HTML, {
      headers: { 'content-type': 'text/html' },
    });
    const res = await appAs('user_1').request('/api/unfurl?url=https://example.com/', {}, env);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      title: 'OG Title', description: 'OG description', image: 'https://example.com/cover.png',
    });
  });

  it('blocks a private-IP host without making a request', async () => {
    const res = await appAs('user_1').request('/api/unfurl?url=http://127.0.0.1/', {}, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'host_not_allowed' });
  });

  it('blocks localhost', async () => {
    const res = await appAs('user_1').request('/api/unfurl?url=http://localhost:8080/', {}, env);
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'host_not_allowed' });
  });

  it('400s a missing/invalid url param', async () => {
    const res = await appAs('user_1').request('/api/unfurl', {}, env);
    expect(res.status).toBe(400);
  });

  it('401s when signed out', async () => {
    const res = await appAs(undefined).request('/api/unfurl?url=https://example.com/', {}, env);
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run worker/routes/links.test.ts`
Expected: FAIL — `GET /api/unfurl` doesn't exist.

- [ ] **Step 3: Implement the private-host guard**

Add to `worker/routes/links.ts`:

```ts
const PRIVATE_HOSTNAMES = new Set(['localhost', '0.0.0.0', '::1']);

function isPrivateHost(hostname: string): boolean {
  if (PRIVATE_HOSTNAMES.has(hostname)) return true;
  const ipv4 = hostname.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  if (/^(fc|fd|fe80)/i.test(hostname)) return true; // IPv6 unique-local / link-local
  return false;
}
```

- [ ] **Step 4: Implement the route**

Register the same `requireUserId` guard Task 4 defined, on this route's own path — **not** a bare `'*'`, which Task 4 found swallows sibling 404s once mounted at `/api` (see that task's post-implementation correction): `links.use('/unfurl', requireUserId);`

```ts
const unfurlQuerySchema = z.object({ url: z.string().url() });
const UNFURL_TIMEOUT_MS = 3000;
const UNFURL_MAX_BYTES = 2 * 1024 * 1024;

links.get('/unfurl', async (c) => {
  const parsed = unfurlQuerySchema.safeParse({ url: c.req.query('url') });
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);

  const target = new URL(parsed.data.url);
  if ((target.protocol !== 'http:' && target.protocol !== 'https:') || isPrivateHost(target.hostname)) {
    return c.json({ error: 'host_not_allowed' }, 400);
  }

  let response: Response;
  try {
    response = await fetch(target, { signal: AbortSignal.timeout(UNFURL_TIMEOUT_MS) });
  } catch {
    return c.json({ error: 'unfurl_failed' }, 502);
  }

  let title: string | null = null;
  let ogTitle: string | null = null;
  let description: string | null = null;
  let image: string | null = null;

  const rewritten = new HTMLRewriter()
    .on('title', { text: (t) => { title = (title ?? '') + t.text; } })
    .on('meta', {
      element: (el) => {
        const property = el.getAttribute('property') ?? el.getAttribute('name');
        const content = el.getAttribute('content');
        if (!property || !content) return;
        if (property === 'og:title') ogTitle = content;
        if (property === 'og:description' || property === 'description') description ??= content;
        if (property === 'og:image') image = content;
      },
    })
    .transform(response);

  const reader = rewritten.body?.getReader();
  let bytesRead = 0;
  if (reader) {
    while (bytesRead < UNFURL_MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
    }
    await reader.cancel();
  }

  return c.json({ title: ogTitle ?? title, description, image });
});
```

Import `z` from `zod` (already a dependency from Task 4).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run worker/routes/links.test.ts`
Expected: PASS.

- [ ] **Step 6: Run the full gate**

Run: `npm run lint && npm run typecheck && npm test && npm run build`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add worker/routes/links.ts worker/routes/links.test.ts
git commit -m "LNK-4: add GET /api/unfurl with an SSRF host guard"
```

---

### Task 7: Manual verification against the issue's Done-when criteria

No new files.

- [ ] **Step 1:** Run `npm run dev`. From another terminal, confirm `curl http://localhost:5173/demo` (seeded earlier only in tests, not locally) 404s — i.e. the redirect engine really is reading D1 and not any leftover fixture. Then apply migrations locally (`npx wrangler d1 migrations apply linqlet-db --local`) and insert a test row directly via `npx wrangler d1 execute linqlet-db --local --command "INSERT INTO links (...) VALUES (...)"`, and re-confirm the slug now resolves.
- [ ] **Step 2:** Without a session cookie/header, `curl -X POST http://localhost:5173/api/links` returns `401`.
- [ ] **Step 3:** `curl -X POST http://localhost:5173/api/links -d '{"destinationUrl":"https://evil.example.com"}'` (with whatever stand-in auth the test harness used) returns `400 { "error": "destination_not_allowed" }` — the ticket's second explicit "Done when" criterion.
- [ ] **Step 4:** Note in the PR that `/api/links*` and `/api/covers`/`/api/unfurl` are reachable but fail closed (401) until LNK-5 merges a real `requireUser` that calls `c.set('userId', ...)` — no further change needed in this file once that lands.
- [ ] **Step 5:** Note in the PR the two deviations from the brief recorded at the top of this plan (KV instead of R2 for `/api/covers`; the SSRF guard's scope) so Ahmed can weigh in before LNK-15/LNK-9 build on top of them.
