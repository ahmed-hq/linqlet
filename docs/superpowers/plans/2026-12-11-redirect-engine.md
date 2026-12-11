# Redirect Engine (LNK-2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `GET /:slug` serves a server-rendered OG/Twitter card to link-preview crawlers and an instant `302` to everyone else, reading link data from a hardcoded fixture map (LNK-4 later swaps in D1 behind the same `getLink(slug)` interface).

**Architecture:** Three pure `worker/lib/*` modules (`bots.ts` crawler detection, `card-html.ts` escaped HTML rendering, `links.ts` fixture-backed `getLink`) feed two Hono route groups mounted at the Worker root: `worker/routes/redirect.ts` (the `/:slug` card-or-302 engine) and `worker/routes/cover.ts` (serves the versioned cover PNG/JPEG from R2 at `/c/:slug/*`, the path shape the card's `image` tags point to). `worker/index.ts` mounts both ahead of a branching `notFound` handler, and `wrangler.jsonc` switches `assets.run_worker_first` from `["/api/*"]` to `true` so every request reaches the Worker, which falls through to `c.env.ASSETS.fetch()` for anything it doesn't own (the SPA, real static files like `robots.txt`).

**Tech Stack:** Hono (already a dependency), Cloudflare Workers runtime (`Request`/`Response`/`URL`), R2 binding `COVERS`, Vitest `worker` project (`app.request()`, no real bindings — stub `env.ASSETS`/`env.COVERS` per test).

**Spec:** LNK-2 Todoist issue (`https://app.todoist.com/app/task/6j8Q7Jg6rH8cVFCj`) plus the redirect-rule and X-card-rule sections of `CLAUDE.md`.

## Global Constraints

- Detection is server-side only, on `User-Agent`. Unknown/missing agents are treated as people.
- No interstitial, ever: a person gets a bare `302`, never HTML.
- `twitter:card` is always `summary_large_image`. Emit `twitter:title/description/image` and `og:title/description/image/url/type` too.
- `twitter:image` / `og:image` must be absolute `https://` URLs — no relative or protocol-relative paths.
- Covers are 1200×630; emit matching width/height meta tags.
- No redirect, `noindex`, or auth wall on the crawler (card) response.
- Person's `302` response carries `Cache-Control: no-store`.
- Image URLs are absolute and versioned (`/c/:slug/:version.png`) so a cover edit busts platform caches.
- Unknown slug → `404`. Disabled link → `410`.
- `getLink(slug)` is a fixture now; LNK-4 replaces its implementation in `worker/lib/db.ts` with the same call signature — keep it to `(slug: string) => Promise<Link | null>`, no `env` parameter.
- Reserved top-level segments `api` and `c` (per LNK-4's reserved-word list) must keep working as literal routes, not fall into the slug catch-all.
- Out of scope: database, auth, UI, slug creation/validation (LNK-4).

## Review Focus

- A single-segment static file at the root (`robots.txt`, `favicon.ico`) must still be served by Cloudflare Static Assets once `run_worker_first` becomes `true`, not swallowed as an "unknown slug" — covered by excluding dotted segments from the slug route's regex and a fallback-to-`ASSETS` test in `worker/index.test.ts`.
- A disabled link must return `410` for a crawler UA *and* a person UA — neither gets the card nor the redirect — covered in `redirect.test.ts`.
- Title/description/destination values containing `<`, `&`, `"` must come out escaped in every insertion point (meta `content=`, body `href=`, link text) so a link's own metadata can't break the document — covered in `card-html.test.ts`.
- iMessage's compound UA (`facebookexternalhit/1.1 ... (compatible; ... Twitterbot/1.0)`) must be classified as a crawler, per the brief's explicit callout — covered in `bots.test.ts`.
- The person-path `302` must carry `Cache-Control: no-store`, so a browser or intermediary never caches a stale destination — covered in `redirect.test.ts`.

---

### Task 1: Crawler detection — `worker/lib/bots.ts`

**Files:**
- Create: `worker/lib/bots.ts`
- Test: `worker/lib/bots.test.ts`

**Interfaces:**
- Produces: `isCrawler(userAgent: string | null | undefined): boolean` — used by Task 5 (`redirect.ts`).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { isCrawler } from './bots';

describe('isCrawler', () => {
  it.each([
    'Twitterbot',
    'facebookexternalhit',
    'Facebot',
    'LinkedInBot',
    'Slackbot',
    'Slack-ImgProxy',
    'WhatsApp',
    'TelegramBot',
    'Discordbot',
    'SkypeUriPreview',
    'Applebot',
    'redditbot',
    'Embedly',
    'Iframely',
    'Cardyb',
    'Mastodon',
  ])('treats a UA containing %s as a crawler', (token) => {
    expect(isCrawler(`Mozilla/5.0 ${token}/1.0`)).toBe(true);
  });

  it('treats iMessage\'s compound UA as a crawler', () => {
    expect(
      isCrawler(
        'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php) Twitterbot/1.0',
      ),
    ).toBe(true);
  });

  it('treats an ordinary browser UA as a person', () => {
    expect(
      isCrawler(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      ),
    ).toBe(false);
  });

  it('treats a missing UA as a person', () => {
    expect(isCrawler(undefined)).toBe(false);
    expect(isCrawler(null)).toBe(false);
    expect(isCrawler('')).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run worker/lib/bots.test.ts`
Expected: FAIL with "Cannot find module './bots'" or similar.

- [ ] **Step 3: Implement `isCrawler` in `worker/lib/bots.ts`**

Export one `const CRAWLER_USER_AGENTS: readonly string[]` with the 16 tokens from the test above, one inline comment per entry naming the platform (e.g. `'Cardyb', // Bluesky's link-preview fetcher`; note on the `facebookexternalhit` entry that iMessage sends it alongside `Twitterbot`). Implement `isCrawler` as `userAgent != null && CRAWLER_USER_AGENTS.some((token) => userAgent.includes(token))`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run worker/lib/bots.test.ts`
Expected: PASS, all cases green.

- [ ] **Step 5: Commit**

```bash
git add worker/lib/bots.ts worker/lib/bots.test.ts
git commit -m "LNK-2: add crawler user-agent detection"
```

---

### Task 2: Card HTML renderer — `worker/lib/card-html.ts`

**Files:**
- Create: `worker/lib/card-html.ts`
- Test: `worker/lib/card-html.test.ts`

**Interfaces:**
- Consumes: nothing from other tasks (pure module).
- Produces: `interface CardData { title: string; description: string; imageUrl: string; canonicalUrl: string; destinationUrl: string }` and `renderCardHtml(data: CardData): string` — used by Task 5 (`redirect.ts`).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { renderCardHtml } from './card-html';

const base = {
  title: 'Book time with me',
  description: 'Grab 15 minutes on my calendar.',
  imageUrl: 'https://linqlet.app/c/demo/1.png',
  canonicalUrl: 'https://linqlet.app/demo',
  destinationUrl: 'https://cal.com/demo',
};

describe('renderCardHtml', () => {
  it('emits summary_large_image and the og/twitter tag set', () => {
    const html = renderCardHtml(base);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain(`<meta name="twitter:title" content="${base.title}">`);
    expect(html).toContain(`<meta name="twitter:description" content="${base.description}">`);
    expect(html).toContain(`<meta name="twitter:image" content="${base.imageUrl}">`);
    expect(html).toContain('<meta name="twitter:image:width" content="1200">');
    expect(html).toContain('<meta name="twitter:image:height" content="630">');
    expect(html).toContain(`<meta property="og:title" content="${base.title}">`);
    expect(html).toContain(`<meta property="og:description" content="${base.description}">`);
    expect(html).toContain(`<meta property="og:image" content="${base.imageUrl}">`);
    expect(html).toContain(`<meta property="og:url" content="${base.canonicalUrl}">`);
    expect(html).toContain('<meta property="og:type" content="website">');
  });

  it('links to the destination in the body with no meta refresh', () => {
    const html = renderCardHtml(base);
    expect(html).toContain(`href="${base.destinationUrl}"`);
    expect(html.toLowerCase()).not.toContain('http-equiv="refresh"');
  });

  it('escapes title, description and destination everywhere they are inserted', () => {
    const html = renderCardHtml({
      ...base,
      title: '<script>alert(1)</script>',
      description: 'A & B "quoted"',
      destinationUrl: 'https://example.com/?a=1&b="x"',
    });
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A &amp; B &quot;quoted&quot;');
    expect(html).toContain('https://example.com/?a=1&amp;b=&quot;x&quot;');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run worker/lib/card-html.test.ts`
Expected: FAIL with "Cannot find module './card-html'".

- [ ] **Step 3: Implement `renderCardHtml` in `worker/lib/card-html.ts`**

Write a local (unexported) `escapeHtml(value: string): string` replacing `&`, `<`, `>`, `"`, `'` with their entities (in that order, `&` first). `renderCardHtml` returns a full `<!doctype html>` document: `<meta charset="utf-8">`, a `<title>` of the escaped `title`, the meta tags from the test (escaped values; `imageUrl`/`canonicalUrl` are already-absolute URLs produced by the caller — escape them too since they can contain `&`), and a body with one escaped anchor to `destinationUrl`. Hardcode width `1200` / height `630` as local constants.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run worker/lib/card-html.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add worker/lib/card-html.ts worker/lib/card-html.test.ts
git commit -m "LNK-2: add escaped og/twitter card HTML renderer"
```

---

### Task 3: Link fixture — `worker/lib/links.ts`

**Files:**
- Create: `worker/lib/links.ts`
- Test: `worker/lib/links.test.ts`

**Interfaces:**
- Produces: `interface Link { slug: string; destinationUrl: string; title: string; description: string; coverKey: string; coverVersion: string; status: 'active' | 'disabled' }` and `getLink(slug: string): Promise<Link | null>` — used by Task 5 (`redirect.ts`) and Task 4 (`cover.ts`).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { getLink } from './links';

describe('getLink', () => {
  it('returns the fixture for a known active slug', async () => {
    const link = await getLink('demo');
    expect(link).toMatchObject({ slug: 'demo', status: 'active' });
  });

  it('returns a disabled fixture for a known disabled slug', async () => {
    const link = await getLink('demo-disabled');
    expect(link).toMatchObject({ slug: 'demo-disabled', status: 'disabled' });
  });

  it('returns null for an unknown slug', async () => {
    expect(await getLink('does-not-exist')).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run worker/lib/links.test.ts`
Expected: FAIL with "Cannot find module './links'".

- [ ] **Step 3: Implement `getLink` in `worker/lib/links.ts`**

Define the `Link` interface, a `const FIXTURES: Record<string, Link>` with exactly the two entries the test names (`demo`: active, a real `https://` `destinationUrl`, non-empty `title`/`description`, `coverKey: 'fixtures/demo.png'`, `coverVersion: '1'`; `demo-disabled`: same shape with `status: 'disabled'`), and `getLink = async (slug: string) => FIXTURES[slug] ?? null`. One comment above `FIXTURES` noting LNK-4 replaces this with a D1-backed implementation behind the same signature.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run worker/lib/links.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add worker/lib/links.ts worker/lib/links.test.ts
git commit -m "LNK-2: add fixture-backed getLink(slug)"
```

---

### Task 4: Cover image route — `worker/routes/cover.ts`

**Files:**
- Create: `worker/routes/cover.ts`
- Test: `worker/routes/cover.test.ts`
- Modify: `worker/lib/env.ts` — none needed, `COVERS`/`ASSETS` already declared.

**Interfaces:**
- Consumes: `getLink(slug)` from Task 3 (`worker/lib/links.ts`).
- Produces: `export const cover = new Hono<AppBindings>()` mounted at root by Task 6, registering `GET /c/:slug/*` — reserves the `c` top-level segment per LNK-4's reserved-word list.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { cover } from './cover';

const app = new Hono<AppBindings>().route('/', cover);

function envWithCovers(get: (key: string) => Promise<unknown>) {
  return { COVERS: { get } } as unknown as Env;
}

describe('GET /c/:slug/*', () => {
  it('serves the cover bytes with a long-lived cache header for a known slug', async () => {
    const object = {
      body: new ReadableStream(),
      httpEtag: '"abc"',
      writeHttpMetadata: vi.fn((headers: Headers) => headers.set('content-type', 'image/png')),
    };
    const env = envWithCovers(async () => object);

    const res = await app.request('/c/demo/1.png', {}, env);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(res.headers.get('content-type')).toBe('image/png');
  });

  it('404s when the slug has no fixture', async () => {
    const env = envWithCovers(async () => null);
    const res = await app.request('/c/does-not-exist/1.png', {}, env);
    expect(res.status).toBe(404);
  });

  it('404s when the fixture exists but the R2 object is missing', async () => {
    const env = envWithCovers(async () => null);
    const res = await app.request('/c/demo/1.png', {}, env);
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run worker/routes/cover.test.ts`
Expected: FAIL with "Cannot find module './cover'".

- [ ] **Step 3: Implement the route in `worker/routes/cover.ts`**

`export const cover = new Hono<AppBindings>().get('/c/:slug/*', async (c) => { ... })`: look up `getLink(c.req.param('slug'))`; if `null`, `return c.text('Not found', 404)`; else `await c.env.COVERS.get(link.coverKey)`; if that's `null`, `return c.text('Not found', 404)`; else build a `Headers` via `object.writeHttpMetadata(headers)`, set `Cache-Control: public, max-age=31536000, immutable` and `etag: object.httpEtag`, and `return new Response(object.body, { headers })`. (Disabled links still serve their cover — the card for a disabled link is never rendered, so this path only matters for direct image requests, which don't need to enforce link status.)

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run worker/routes/cover.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add worker/routes/cover.ts worker/routes/cover.test.ts
git commit -m "LNK-2: serve cover images from R2 at /c/:slug/*"
```

---

### Task 5: Redirect route — `worker/routes/redirect.ts`

**Files:**
- Create: `worker/routes/redirect.ts`
- Test: `worker/routes/redirect.test.ts`

**Interfaces:**
- Consumes: `isCrawler` (Task 1), `renderCardHtml`/`CardData` (Task 2), `getLink`/`Link` (Task 3).
- Produces: `export const redirect = new Hono<AppBindings>()` mounted at root by Task 6, registering `GET|HEAD /:slug{[A-Za-z0-9_-]+}`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { AppBindings, Env } from '../lib/env';
import { redirect } from './redirect';

const app = new Hono<AppBindings>().route('/', redirect);
const env = {} as Env;

const TWITTERBOT = 'Mozilla/5.0 Twitterbot/1.0';
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';

describe('GET /:slug', () => {
  it('serves the card to a crawler UA with no redirect', async () => {
    const res = await app.request('/demo', { headers: { 'User-Agent': TWITTERBOT } }, env);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
    const body = await res.text();
    expect(body).toContain('summary_large_image');
  });

  it('302s a person UA straight to the destination with no-store', async () => {
    const res = await app.request(
      '/demo',
      { headers: { 'User-Agent': BROWSER }, redirect: 'manual' },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://cal.com/demo');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('302s a HEAD request from a person the same way', async () => {
    const res = await app.request(
      '/demo',
      { method: 'HEAD', headers: { 'User-Agent': BROWSER }, redirect: 'manual' },
      env,
    );
    expect(res.status).toBe(302);
  });

  it('404s an unknown slug for both a crawler and a person', async () => {
    for (const ua of [TWITTERBOT, BROWSER]) {
      const res = await app.request('/nope', { headers: { 'User-Agent': ua } }, env);
      expect(res.status).toBe(404);
    }
  });

  it('410s a disabled slug for both a crawler and a person', async () => {
    for (const ua of [TWITTERBOT, BROWSER]) {
      const res = await app.request(
        '/demo-disabled',
        { headers: { 'User-Agent': ua }, redirect: 'manual' },
        env,
      );
      expect(res.status).toBe(410);
    }
  });

  it('treats a missing User-Agent as a person', async () => {
    const res = await app.request('/demo', { redirect: 'manual' }, env);
    expect(res.status).toBe(302);
  });
});
```

Use `https://cal.com/demo` as the `demo` fixture's `destinationUrl` to match Task 3 — align the fixture value if it differs.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run worker/routes/redirect.test.ts`
Expected: FAIL with "Cannot find module './redirect'".

- [ ] **Step 3: Implement the route in `worker/routes/redirect.ts`**

`export const redirect = new Hono<AppBindings>().on(['GET', 'HEAD'], '/:slug{[A-Za-z0-9_-]+}', async (c) => { ... })`:
1. `const link = await getLink(c.req.param('slug'))`.
2. `if (!link) return c.text('Not found', 404);`
3. `if (link.status === 'disabled') return c.text('Gone', 410);`
4. Compute `const origin = new URL(c.req.url).origin;`, `const canonicalUrl = \`${origin}/${link.slug}\`;`, `const imageUrl = \`${origin}/c/${link.slug}/${link.coverVersion}.png\`;`.
5. `if (isCrawler(c.req.header('user-agent'))) return c.html(renderCardHtml({ title: link.title, description: link.description, imageUrl, canonicalUrl, destinationUrl: link.destinationUrl }));`
6. Otherwise: `c.header('Cache-Control', 'no-store'); return c.redirect(link.destinationUrl, 302);`

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run worker/routes/redirect.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add worker/routes/redirect.ts worker/routes/redirect.test.ts
git commit -m "LNK-2: add the redirect engine — card for crawlers, 302 for people"
```

---

### Task 6: Wire into the Worker entry and open the root to the Worker

**Files:**
- Modify: `worker/index.ts`
- Modify: `worker/index.test.ts`
- Modify: `wrangler.jsonc`

**Interfaces:**
- Consumes: `cover` (Task 4), `redirect` (Task 5).

- [ ] **Step 1: Write the failing tests**

Add to `worker/index.test.ts` (keep the two existing tests as-is):

```ts
it('falls through to ASSETS for a path the Worker does not own', async () => {
  const fetchAssets = vi.fn(async () => new Response('spa-shell', { status: 200 }));
  const envWithAssets = { APP_ENV: 'test', ASSETS: { fetch: fetchAssets } } as Env;

  const res = await app.request('/robots.txt', {}, envWithAssets);

  expect(fetchAssets).toHaveBeenCalledOnce();
  expect(res.status).toBe(200);
  await expect(res.text()).resolves.toBe('spa-shell');
});

it('still 404s an unknown api route as JSON without touching ASSETS', async () => {
  const fetchAssets = vi.fn();
  const envWithAssets = { APP_ENV: 'test', ASSETS: { fetch: fetchAssets } } as Env;

  const res = await app.request('/api/nope', {}, envWithAssets);

  expect(res.status).toBe(404);
  await expect(res.json()).resolves.toEqual({ error: 'not_found' });
  expect(fetchAssets).not.toHaveBeenCalled();
});
```

(Needs `vi` imported from `vitest` alongside the existing `describe, expect, it`.)

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run worker/index.test.ts`
Expected: FAIL — `/robots.txt` currently 404s as JSON instead of falling through to `ASSETS`.

- [ ] **Step 3: Mount the new routes and branch `notFound` in `worker/index.ts`**

```ts
export const app = new Hono<AppBindings>()
  .route('/api', health)
  .route('/', cover)
  .route('/', redirect);

app.notFound((c) =>
  c.req.path.startsWith('/api/')
    ? c.json({ error: 'not_found' }, 404)
    : c.env.ASSETS.fetch(c.req.raw),
);
```

Import `cover` from `./routes/cover` and `redirect` from `./routes/redirect`. Update the file's existing top comment: it currently says the redirect route "must be mounted here" as a TODO for LNK-2 — reword it past tense now that it's mounted.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run worker/index.test.ts`
Expected: PASS, all four tests green.

- [ ] **Step 5: Flip `run_worker_first` in `wrangler.jsonc`**

Change `"run_worker_first": ["/api/*"]` to `"run_worker_first": true`, and update the adjacent comment: every request now reaches the Worker first, which mounts `/api/*`, the cover route, and the redirect route, and falls through to `ASSETS.fetch` for everything else (the SPA, real static files such as `robots.txt`). This is required for `/:slug` paths to ever reach the Worker at all — without it they resolve as missing static assets and silently fall back to the SPA shell, never invoking the redirect engine.

- [ ] **Step 6: Run the full gate and commit**

Run: `npm run lint && npm run typecheck && npm test && npm run build`
Expected: all pass.

```bash
git add worker/index.ts worker/index.test.ts wrangler.jsonc
git commit -m "LNK-2: mount the redirect engine and open the Worker to every path"
```

---

### Task 7: Manual verification against the issue's Done-when criteria

No new files. Run `npm run dev` in one terminal, then from another:

- [ ] **Step 1:** `curl -A Twitterbot http://localhost:5173/demo` returns `200` with `summary_large_image` and the other og/twitter tags in the body, no `Location` header.
- [ ] **Step 2:** `curl -I http://localhost:5173/demo` returns `302` with `Location: https://cal.com/demo` and `Cache-Control: no-store`.
- [ ] **Step 3:** `curl -I http://localhost:5173/demo-disabled` returns `410`.
- [ ] **Step 4:** `curl -I http://localhost:5173/nope` returns `404`.
- [ ] **Step 5:** `curl -I http://localhost:5173/robots.txt` (or any real file under `public/`) still resolves — confirms the `ASSETS` fallback didn't regress static files.
- [ ] **Step 6:** Note in the PR that deploying to a `workers.dev` URL for LNK-3 needs a one-time decision from Ahmed: `wrangler.jsonc`'s `database_id` is still the LNK-1 placeholder, and `wrangler deploy` may refuse to bind a non-existent D1 database even though this issue never touches D1. Flag it rather than deploying unasked.
