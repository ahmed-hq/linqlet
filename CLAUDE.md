# Linqlet

## What this is

Custom link cards for 1:1 sharing. You wrap any link (Cal, X chat, Notion, Figma…) in a cover
that looks like you made it. Crawlers get the card, people get an instant redirect. The link you
paste into a DM stops looking like a raw URL and starts looking like it came from you.

**Positioning:** Make your DMs and booking links look like you made them.

**Wedge vs Prelinq:** taste + personal/brand covers (not GIF effects), the 1:1 outreach use case
(X DMs, cold outreach, booking links), custom domains early.

The full concept, competitor teardown, pricing and decisions log live in
[`docs/link-app.md`](./docs/link-app.md). Read it before making a product call; if it doesn't
answer the question, ask Ahmed rather than guessing.

## Trust is the #1 risk (decided 2026-12-11)

The sender must be comfortable sending a Linqlet link, and the receiver comfortable clicking it.
An unknown domain wrapping a link looks like a shortener or phishing. These are core to the
product, not extras — don't trade them away for convenience:

- **Custom domains are the paid tier (LNK-15).** The user's own subdomain (`go.theirname.com`)
  via one CNAME, served with Cloudflare for SaaS custom hostnames. Not `user.linqlet.com` (X
  still shows linqlet.com) and not root domains. Free plan = `linqlet.com/slug`. Resolve links by
  `(Host, slug)`, never by slug alone.
- **Destination badge on every cover by default (LNK-6):** a small `cal.com/ahmed` label or the
  destination's logo, so the receiver knows where it goes before clicking.
- **Readable, user-chosen slugs (LNK-4)** like `/book-a-call`; the random 7-char base62 slug is
  only the fallback. Uniqueness is on `(domain, slug)`. The links table has a **nullable
  `domain` column from the first migration** (null = linqlet.com) so LNK-15 needs no migration
  rewrite.
- **The "+" preview page (LNK-9):** `linqlet.com/book-a-call+` shows a plain, transparent page
  with the real destination URL and the creator's name, then lets them continue. It is opt-in
  and is the **only** human-facing page on the redirect path (see the redirect rule).
- **Strict destination allow-list.** One flagged link on the shared domain breaks every user's
  links on X and LinkedIn. Don't loosen it to make a feature easier.

## The two rules that define the product

### 1. The redirect rule

One URL, two audiences, decided on the server:

- **A crawler** (Twitterbot, Slackbot, Discordbot, facebookexternalhit, WhatsApp, LinkedInBot,
  Telegram…) gets a small HTML document whose only job is the meta tags. No app shell, no JS, no
  redirect.
- **A person** gets a `302` straight to the destination. Immediately.

**No interstitial.** Never a "you are being redirected…" page, a branded splash, a countdown, or a
client-side `window.location`. A human must never see a Linqlet page on the way through. If you
find yourself rendering UI for the human path, you have broken the product.

The one exception is the opt-in **"+" preview page**: only when the URL ends in `+`, the person
gets a plain page showing the real destination and the creator. Without the `+`, it's a 302.

Detection is server-side only, on `User-Agent`. Unknown agents are treated as people.

### 2. The X card rules

X is the primary channel and the hardest target. **Twitterbot runs no JavaScript** — anything a
card needs must be in the first HTML response, server-rendered by the Worker.

- `twitter:card` is **`summary_large_image`**. Always. Nothing else gives the big cover.
- Also emit `twitter:title`, `twitter:description`, `twitter:image`, and the `og:*` equivalents
  (`og:title`, `og:description`, `og:image`, `og:url`, `og:type`) for every other platform.
- `twitter:image` / `og:image` must be an **absolute `https://` URL**. No relative paths, no
  protocol-relative `//`, no `http://`.
- Cover images are **1200×630** (1.91:1) and **under 5 MB**. Serve them as PNG or JPEG from R2
  with a long-lived `Cache-Control` and a content-hashed key.
- No redirect, no `noindex`, and no auth wall on the crawler response — X will not follow a
  surprise into a card.
- Changing a cover for a URL X has already seen needs a new image URL; X caches aggressively.

LNK-3 is the gate test for all of this: if the card does not render in a real X DM, stop and
rethink before building further.

## Stack (settled — do not re-litigate)

Vite + React + TypeScript SPA, **one** Cloudflare Worker serving both the Static Assets SPA and
the Hono API, D1 for data, R2 for cover images, Better Auth on D1, Motion (motion.dev) for
interaction, `@neaticons/react` for icons.

## Folder ownership

| Path              | Owns                                                                                |
| ----------------- | ----------------------------------------------------------------------------------- |
| `src/features/*`  | UI, one folder per feature. A feature's components, hooks and state stay inside it. |
| `src/lib/*`       | Shared browser code: API client, formatting, hooks used by 2+ features.             |
| `worker/index.ts` | The Worker entry. Route mounting only — no business logic.                          |
| `worker/routes/*` | One file per route group. HTTP in, HTTP out.                                        |
| `worker/lib/*`    | Worker-side logic: bindings type, DB queries, crawler detection, rendering.         |
| `migrations/*`    | D1 migrations, applied in order. Never edit an applied migration.                   |
| `public/*`        | Files served verbatim at the root.                                                  |

Rules:

- Features do not import from each other. If two features need the same thing, it moves to
  `src/lib/`.
- `src/` and `worker/` never import from each other. They are separate TypeScript projects
  (`tsconfig.app.json`, `tsconfig.worker.json`) and separate runtimes. Share a type by
  duplicating it or putting it in a file both can read — do not reach across.
- Every binding in `wrangler.jsonc` must also be declared in `worker/lib/env.ts`. That interface
  is the only source of truth TypeScript has.

## Commands

| Command             | What it does                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `npm run dev`       | Vite dev server with the Worker running in real workerd, D1 and R2 bound locally. SPA and `/api/*` on one origin. |
| `npm run build`     | `typecheck` then the SPA + Worker production build into `dist/`.                                                  |
| `npm run preview`   | Serve the production build locally.                                                                               |
| `npm run typecheck` | `tsc --build` across all three TS projects.                                                                       |
| `npm run lint`      | ESLint. `npm run lint:fix` to autofix.                                                                            |
| `npm run format`    | Prettier write. `npm run format:check` in CI.                                                                     |
| `npm test`          | Vitest once (spa + worker projects). `npm run test:watch` to watch.                                               |
| `npm run deploy`    | Build, then `wrangler deploy`.                                                                                    |

Before you call anything done: `npm run lint && npm run typecheck && npm test && npm run build`.

D1 migrations:

```sh
npx wrangler d1 migrations create linqlet-db <name>
npx wrangler d1 migrations apply linqlet-db --local   # then --remote
```

## How to work here

- **Do not add a dependency without saying why.** In the PR description, name the package, what it
  replaces, and why hand-writing it is worse. A Worker's bundle is on the latency path of every
  redirect. Prefer the platform (`fetch`, `URL`, `crypto`, D1's own API) over a library.
- Tests go next to the code: `Thing.test.tsx` beside `Thing.tsx`, `routes/foo.test.ts` beside
  `routes/foo.ts`. SPA tests run in jsdom; Worker tests call `app.request()` directly.
- Worker tests do not have real bindings. If a test needs real D1 or R2, swap the `worker` Vitest
  project for `@cloudflare/vitest-pool-workers` and say so in the PR.
- The API returns JSON on every path, errors included (`{ error: "code" }`). Never an HTML error
  page from `/api/*`.
- Issues are `LNK-n` in Todoist. One issue, one branch, one PR. Each issue's description is the
  brief; if reality contradicts it, say so in the PR instead of quietly widening scope.

## Known sharp edges

- `@cloudflare/vite-plugin` is pinned to **v1** on purpose. v2 stopped reading Wrangler config
  files and requires a new `cloudflare.config.ts`, which the `wrangler` CLI itself does not read
  yet — so v2 would mean two config files disagreeing about the same bindings. Revisit when
  wrangler reads `cloudflare.config.ts`.
- `wrangler.jsonc` ships a placeholder `database_id`. Replace it with the real id from
  `wrangler d1 create linqlet-db` before the first remote deploy (LNK-13).
