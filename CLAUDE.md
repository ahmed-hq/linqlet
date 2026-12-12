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

## The rules that define the product

### 1. The redirect rule

One URL, two audiences, decided on the server:

- **A crawler** (Twitterbot, Slackbot, Discordbot, facebookexternalhit, WhatsApp, LinkedInBot,
  Telegram…) gets a small HTML document whose only job is the meta tags. No app shell, no JS, no
  redirect.
- **A person** gets a `302` straight to the destination. Immediately.

**No interstitial.** Never a "you are being redirected…" page, a branded splash, a countdown, or a
client-side `window.location`. A human must never see a Linqlet page on the way through. If you
find yourself rendering UI for the human path, you have broken the product.

Detection is server-side only, on `User-Agent`. Unknown agents are treated as people.

### 2. The X card rules

X is the primary channel and the hardest target. **Twitterbot runs no JavaScript** — anything a
card needs must be in the first HTML response, server-rendered by the Worker.

- `twitter:card` is **`summary_large_image`**. Always. Nothing else gives the big cover.
- Also emit `twitter:title`, `twitter:description`, `twitter:image`, and the `og:*` equivalents
  (`og:title`, `og:description`, `og:image`, `og:url`, `og:type`) for every other platform.
- `twitter:image` / `og:image` must be an **absolute `https://` URL**. No relative paths, no
  protocol-relative `//`, no `http://`.
- Cover images are **1200×630** (1.91:1) and **under 5 MB**. Serve them as PNG or JPEG from
  Workers KV (R2 later) with a long-lived `Cache-Control` and a versioned URL.
- No redirect, no `noindex`, and no auth wall on the crawler response — X will not follow a
  surprise into a card.
- Changing a cover for a URL X has already seen needs a new image URL; X caches aggressively.

LNK-3 is the gate test for all of this: if the card does not render in a real X DM, stop and
rethink before building further.

### 3. The trust rule

**(Decided 2026-12-11.)** Trust is the #1 risk: the sender has to be comfortable sending the
link, and the receiver comfortable clicking it. An unknown domain wrapping a link reads as a
shortener or phishing. These fixes are core product, not extras:

- **Custom domains are the paid tier.** A user points their own subdomain (`go.theirname.com`) at
  Linqlet with one CNAME, via Cloudflare for SaaS custom hostnames. Never `user.linqlet.com` — X
  still renders `linqlet.com` as the domain either way — and never the user's root domain. Free
  plan is `linqlet.com/slug`. Pricing is anchored on custom domains, not feature gates elsewhere.
- **Every cover shows a destination badge by default** (e.g. `cal.com/ahmed`), so the receiver
  sees what they're actually clicking before they click it.
- **Slugs are readable and user-chosen** (`/book-a-call`), falling back to random base62 only when
  the user doesn't set one. Slugs are unique per `(domain, slug)`, not globally — the `links`
  table has a nullable `domain` column for this.
- **Appending `+` to a link shows a plain preview page** with the destination and the creator,
  instead of redirecting. This is the one deliberate exception to the no-interstitial rule in
  §1 — it's opt-in by the person following the link, not something Linqlet shows by default.
- **Strict destination allow-list.** Wrapping arbitrary URLs is how this becomes a phishing or
  shortener-abuse vector; destinations are checked against an allow-list, not accepted freely.

## Stack (settled — do not re-litigate)

Vite + React + TypeScript SPA, **one** Cloudflare Worker serving both the Static Assets SPA and
the Hono API, D1 for data, Workers KV for cover images (R2 later — it needs a payment method on the
Cloudflare account), Better Auth on D1, Motion (motion.dev) for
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
| `npm run dev`       | Vite dev server with the Worker running in real workerd, D1 and KV bound locally. SPA and `/api/*` on one origin. |
| `npm run build`     | `typecheck` then the SPA + Worker production build into `dist/`.                                                  |
| `npm run preview`   | Serve the production build locally.                                                                               |
| `npm run typecheck` | `tsc --build` across all three TS projects.                                                                       |
| `npm run lint`      | ESLint. `npm run lint:fix` to autofix.                                                                            |
| `npm run format`    | Prettier write. `npm run format:check` in CI.                                                                     |
| `npm test`          | Vitest once (spa + worker projects). `npm run test:watch` to watch.                                               |
| `npm run deploy`    | Build, then `wrangler deploy`.                                                                                    |

Previewing a PR: `npm run pr <number>` checks it out, installs, and starts the dev server in the browser. `npm run dev` creates `.dev.vars` from the example if missing and applies local D1 migrations first (`predev`). In the Claude Code desktop app, `.claude/launch.json` lets Claude start it in the Browser pane (ask "preview the app"). Sign-in codes print in the dev server output when `RESEND_API_KEY` is unset.

Before you call anything done: `npm run lint && npm run typecheck && npm test && npm run build`.

D1 migrations:

```sh
npx wrangler d1 migrations create linqlet-db <name>
npx wrangler d1 migrations apply linqlet-db --local   # then --remote
```

## Auth (LNK-5)

Better Auth on D1, mounted at `/api/auth/*` (`worker/routes/auth.ts`, `worker/lib/auth.ts`).
`loadUser` (`worker/lib/session.ts`) sets `userId` from the session cookie on every `/api/*`
request; routes that need a user 401 without it. `GET /api/me` returns the user and which sign-in
methods are configured. `DELETE /api/account` soft-deletes the user (`user.deletedAt`), drops their
sessions and disables their links; a soft-deleted user can't sign back in.

Secrets (`npx wrangler secret put NAME`; locally, put them in `.dev.vars`, see `.dev.vars.example`):

| Name                                        | Required | What                                                                                                                   |
| ------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                        | yes      | Signs sessions. `openssl rand -base64 32`.                                                                             |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | no       | Google OAuth. Redirect URI: `https://<host>/api/auth/callback/google`. The Google button hides when unset.             |
| `RESEND_API_KEY`                            | no       | Sends sign-in codes. Unset: the code is logged instead (`wrangler tail` / Workers logs).                               |
| `EMAIL_FROM` (var)                          | no       | Sender, e.g. `Linqlet <login@yourdomain.com>`. Default `onboarding@resend.dev` only delivers to your own Resend email. |
| `WEB_RISK_API_KEY`                          | no       | Google Web Risk key (LNK-9). Unset: destinations aren't checked against Web Risk (allow-list still applies).           |
| `ADMIN_EMAILS` (var or secret)              | no       | Comma-separated emails that can use `/api/admin/*` and see Reports in the app.                                         |

The auth tables are `migrations/0002_auth.sql`, generated from the options in `worker/lib/auth.ts`.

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
- The destination allow-list exists twice: `worker/lib/allowlist.ts` (the source of truth) and a
  copy in `src/lib/destination.ts` for instant feedback in the create flow. Change both.

## App structure (LNK-16)

Every signed-in screen has a real URL under `/app` (the landing page will own `/`, and `/app/*` can't
collide with a short link's `/:slug`; `app` is a reserved slug and `worker/routes/app-shell.ts` serves
the SPA at bare `/app`). Routing is `src/lib/router.ts` + `src/lib/Link.tsx`, a few dozen lines on the
History API, no dependency. Routes are listed in `src/App.tsx`:

- `/app` → `/app/links/new?welcome=1` when you have no links (onboarding is making your first link,
  no setup forms), else `/app/links`.
- `/app/links` (search, Active / Off, sort; all in the query string), `/app/links/new`,
  `/app/links/:id` (cover, copy, edit, turn off, performance), `/app/links/:id/edit`,
  `/app/settings` (name, photo, email, sign out, delete account), `/app/reports` (admins).
- Signed out, any `/app/*` URL shows sign-in in place, so you land where you meant to go.
- A link page is one form (`src/features/links/LinkForm.tsx`): fields on the left (destination, link
  name, cover photo, title, description), the live card on the right.
- A profile photo is a 128px JPEG data URL saved with Better Auth's `update-user` on the user row; no
  storage of its own.

## Covers (LNK-17)

A cover is a photo you upload: pick a PNG/JPEG/WebP (click or drag & drop) → `ImageCropper` at 1.91:1
→ preview with the destination badge on top → `exportCover` (1200×630, under 5 MB). There are no
templates and no brand kit; the only personal info we keep is the account itself (name, photo, email).
Templates come back later as their own feature.

- `src/features/editor/useCover.ts` holds the cover's state and export; `CoverPhotoField` is its
  control in the form and `CardPreview` shows it live (and holds the artboard export reads). Its saved design is
  `{ templateId: 'plain-upload', fields: { imageUrl, destination: { label, visible } } }`, stored
  beside the cover (`PUT /api/covers/:id/design`) so editing a link reopens its photo. The badge
  text always comes from the destination and is not editable (trust rule); the user can only hide it.
- A cover is required: `POST /api/links` 400s without a `coverKey` (there is no fallback image, so a
  link without one would serve a broken card).
- Old links made with a template (or before designs were saved) have no photo to reopen: the editor
  shows their current cover and asks for a photo to replace it. Editing only the title or
  description keeps the cover as it is (no new upload, so no new image URL).
- Brand images uploaded before LNK-17 stay in KV unreferenced; `migrations/0005` drops `brand_kits`.

## Safety (LNK-9)

- `worker/lib/safety.ts`: Google Web Risk check on create and on destination change (24h D1 cache
  in `url_verdicts`, fails open when the key is unset or Google is down: the allow-list still
  applies), per-user fixed-window rate limits in D1 (`rate_limits`, 429 with a friendly `message`),
  the daily cron re-check (`triggers.crons` in `wrangler.jsonc`), and `disable_log`.
- Every disable goes through `disableLink` / `disableAccount` so it is logged with a source and reason.
- `/report/:slug` is a plain server-rendered form (`worker/routes/report.ts`); reports land in `reports`.
- `/api/admin/*` (`worker/routes/admin.ts`) is gated by `ADMIN_EMAILS`.
