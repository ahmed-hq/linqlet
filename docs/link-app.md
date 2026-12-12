# Linqlet (formerly "Link App")

> Make your DMs and booking links look like you made them.

Status: building, Dec 2026. Live at https://linqlet.intercut.workers.dev. The X DM card test
(LNK-3) passed on 2026-12-11. Work is tracked in Todoist as LNK-n under "Linqlet: custom link
cards for outreach".

This file is the product source of truth. `CLAUDE.md` holds the rules that bind the code; when
the two disagree on a product decision, this file and the decisions log (section 8) win.

---

## 1. The concept

A tool that wraps any URL in a custom link card (cover image, title and description). When the link is shared on X, LinkedIn, Slack, iMessage and similar apps, it shows **your** cover instead of the default or ugly preview. Clicking it still goes straight to the original destination.

### Trust is the #1 risk (decided 2026-12-11)

The whole product depends on two people feeling safe: the **sender** has to be comfortable
sending a Linqlet link, and the **receiver** has to be comfortable clicking it. An unknown
domain wrapping someone else's link looks like a shortener at best and phishing at worst.
These fixes are core to the product, not extras:

1. **Custom domains are the paid tier.** The user's own subdomain (e.g. `go.theirname.com`),
   set up with one CNAME, served through **Cloudflare for SaaS custom hostnames** (first 100
   hostnames free). Not `user.linqlet.com`: X shows the registrable domain, so the card would
   still say linqlet.com and trust isn't fixed. Not the user's root domain: nobody gives up their
   main site. The free plan stays on `linqlet.com/slug`. (LNK-15)
2. **Every cover shows a destination badge by default**: a small label like `cal.com/ahmed`, or
   the destination's logo, so the receiver knows where the link goes before clicking. (LNK-6)
3. **Readable, user-chosen slugs** (e.g. `/book-a-call`). The random 7-character base62 slug is
   only the fallback. Slugs are unique per `(domain, slug)`, and the links table gets a nullable
   `domain` column now (null = linqlet.com) so custom domains need no migration rewrite later.
   (LNK-4)
4. **The "+" preview page.** Appending `+` to any link (`linqlet.com/book-a-call+`) shows a plain,
   transparent page with the real destination URL and the creator's name, before redirecting.
   It is opt-in: the normal human path is still an instant 302 with no interstitial. (LNK-9)
5. **A strict destination allow-list**, to protect the domain's reputation on X and LinkedIn.
   One bad link flagged on the shared domain breaks every user's links.

### Core use cases

- **X DM / chat links.** They often show a generic or empty card.
- **Booking links** (Cal.com, Calendly) with a personal cover.
- **Any link you don't own** that has a bad or generic preview (Notion pages, Figma files, Linear docs and so on).

### How it works for the user

1. Paste the destination URL.
2. Upload a cover photo and crop it, then set the title and description.
3. Get a short link.
4. Share it. People see the card, and clicking it redirects to the original link.

---

## 2. What we know (verified)

### How it works technically

- A plain redirect **doesn't work**. Crawlers follow the redirect and read the destination's tags, so you'd get Cal's card, not yours.
- The way that works: detect crawlers by user agent (Twitterbot, LinkedInBot, Slackbot, facebookexternalhit and others). Serve crawlers a page with our card tags, and send people a 302 redirect. Link shorteners use this method for custom previews.
- iMessage presents itself as both `facebookexternalhit` and `Twitterbot`, so the same check covers it.
- Twitterbot doesn't run JavaScript, so the tags must be in the HTML the server sends.
- On X, images under 144×144 fail and images over 5 MB aren't downloaded.

### How X shows link cards

- In Oct 2023, X stripped headlines from cards and showed only the image plus the domain. It later brought headlines back, but long ones are cut off.
- **Implication:** on X the image carries the message. The cover editor matters more than the title and description fields.
- The card shows **our domain**, not cal.com. That affects trust. See "Trust is the #1 risk"
  in section 1: the destination badge puts the real destination on the cover, and custom
  domains put the sender's own domain on the card.

### Competitors

**Direct competitor: Prelinq (prelinq.com).** Same concept: custom OG cards for any URL, including pages you don't own, then a redirect to the original.

- Setup: paste a URL, it auto-detects the title, description and image, then you write your own copy (AI suggestions on paid plans).
- **Image sources (seen in the builder, Dec 10):** paste a URL, upload, Giphy search (suggests a query from your title), and a **GIF generator**:
  - _From Text:_ 14 animated text styles (Kinetic, Glitch, Aurora, Confetti, Stat Counter…), title and accent colors, fps, duration, 3 sizes
  - _From Image:_ ~19 motion presets (Prism Reveal, Cinematic Focus, Studio Tilt…) with intensity, direction and focus point
  - _Multi:_ slideshow of images (Crossfade / Marvel Flip)
  - _From Video:_ video → GIF
  - _AI:_ prompt → image (~$0.02 per image)
  - GIFs are auto-compressed to fit the plan's upload limit (1 MB on free)
- **No static design templates, no brand kit, no logo or avatar layouts.** The editor is about animation effects, not branded cover design.
- Live preview in 11 platform styles (Generic, X, LinkedIn, Discord, Facebook, Reddit, Bluesky, WhatsApp, iMessage, Slack, Telegram).
- The preview card shows "PRELINQ.COM" as the domain. Custom domains are marked "SOON" on Business.
- Dashboard is minimal (link count, renewals left). Account has broken-link alerts, a weekly analytics digest, and Discord notifications on paid plans.
- Growth engine is SEO: compare pages (vs Bitly, Rebrandly, Dub), OG checker, free tools, blog, platform and use-case pages, referrals.
- Footer: "Powered by Code43". Possibly an agency side product.
- Free links show a short Prelinq notice page with a Continue button. Paid links redirect directly.
- Editing after sharing keeps the same URL (paid). They warn that platform caches may show the old card.
- Platforms claimed: LinkedIn, Discord, Facebook, Reddit, Bluesky, Threads, Slack, iMessage, WhatsApp, Telegram, Notion, Teams. They say X may suppress cards for some accounts or links. **X DMs aren't mentioned.**
- Audience: marketers, content creators, affiliates, newsletter writers, social media managers.
- Traction claimed: "620+ previews live", "360+ creators". Small.

**Prelinq pricing (active-link subscription):**

|                     | Starter $0          | Pro $8/mo                    | Business $24/mo        |
| ------------------- | ------------------- | ---------------------------- | ---------------------- |
| Active links        | 5                   | 50                           | Unlimited              |
| Link expiry         | 14 days             | Never                        | Never                  |
| Renewals            | 2/month             | Unlimited                    | Unlimited              |
| Redirect            | Notice page (pilot) | Direct                       | Direct                 |
| Analytics           | 7 days              | 30 days                      | 90 days + charts + CSV |
| Edit after creation | No                  | Yes                          | Yes                    |
| Image upload        | 1 MB                | 5 MB                         | 20 MB                  |
| Extras              | QR, OG auto-fill    | QR, duplicate, custom expiry | QR, duplicate          |

**Other competitors:**

| Type                | Examples                                                  | What they do                                    | Gap                                                         |
| ------------------- | --------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------- |
| Link shorteners     | Dub, Linkly, Short.io, Bitly, Replug                      | Wrap any link, with custom OG as a side feature | Cover editing is an afterthought inside a dashboard         |
| OG image generators | Bannerbear, OpenGraph Studio, UX Pilot OG Lab, Cloudinary | Design-first cover editors                      | They only export an image. You need your own site to use it |

**The gap (revised twice):** Prelinq already wraps any link **and** has an editor, built around animated GIF effects. "We have an editor" is not a wedge. What's still open:

1. **Taste and branding, not effects.** Their output looks generic and techy. Nobody offers personal or brand covers: your face, name, logo and offer, laid out well, in one click. (For now a cover is just your own photo; templates come back later, see the decisions log.)
2. **The outreach use case.** Prelinq targets marketers and affiliates broadcasting links. Nobody owns 1:1 sharing: X DMs, cold outreach, Cal links, proposals. Prelinq doesn't mention X DMs at all.
3. **Custom domain from day one.** Prelinq hasn't shipped it. In 1:1 outreach, "prelinq.com" on your card looks like a third-party tool, while your own domain looks like you.

**Lessons from Prelinq's model:**

- They charge by **active links**. Expiry plus limited renewals on the free tier forces upgrades. It's a smart lever: the links you share are the ones you need to keep working.
- The **notice page on free links** works as both an upsell and an abuse filter (scammers want direct redirects).
- $8/mo is the anchor price for this category.
- Small traction (~360 creators) means either an early market or a small one. Both are possible.

---

## 3. Unknowns (must answer)

1. ~~**Do X DMs actually render our card?**~~ **Yes.** LNK-3 passed on 2026-12-11: the `/demo` card rendered in a real X DM.
2. Do LinkedIn, Slack, WhatsApp and iMessage all render it reliably?
3. Will people trust a link on our domain more than the original cal.com link? This is now the #1 risk; see the trust fixes in section 1.
4. Who pays, and how much? (see section 6)
5. ~~Name and domain.~~ Name: **Linqlet**. Free links live on `linqlet.com/slug`.

---

## 4. Risks and mitigations

| Risk                  | Why it matters                                                                                                                                                              | Mitigation                                                                                                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Abuse / phishing**  | Showing crawlers one thing and people another is the classic phishing pattern. One bad actor can get our domain flagged on X or LinkedIn, and then every user's links break | Allow-list of destinations at launch (cal.com, calendly, x.com, notion, linear, figma). Check every destination with Google Web Risk / Safe Browsing (Bitly does this). Require an account, rate-limit, add a report button |
| **Domain reputation** | Shared-domain risk                                                                                                                                                          | Strict allow-list on the shared domain. Custom domains (paid) isolate each paying user's reputation                                                                                                                         |
| **Platform changes**  | X has changed card behavior before                                                                                                                                          | Keep the crawler list and rendering logic easy to update. Test regularly                                                                                                                                                    |
| **Preview caching**   | Platforms cache cards, so edits don't show                                                                                                                                  | Version the slug or the image URL on every edit                                                                                                                                                                             |
| **Trust (#1 risk)**   | An unknown domain wrapping a link looks like a shortener or phishing. Senders won't send it and receivers won't click it                                                    | Custom subdomain as the paid tier, destination badge on every cover, readable slugs, the "+" preview page, strict allow-list. See section 1                                                                                 |

Solving abuse is table stakes, not the value. Users won't pay because links are safe. They'll leave if links stop working.

---

## 5. MVP scope

- Paste URL → upload a cover photo (required) → title and description → pick a readable slug (random fallback) → link
- Instant redirect, no interstitial page (the opt-in "+" preview page is the only exception)
- Destination badge on every cover by default
- No templates, filters or text on covers in the MVP: a cover is a photo you crop (LNK-17)
- Works reliably on X (posts **and** DMs)
- Allow-listed destinations only
- Clean and fast, no bloated dashboard

Not in the MVP: analytics, teams, an API. Custom domains are the paid tier (LNK-15), shipped at
launch with payments; the data model is ready for them from LNK-4.

### Tech direction

- **Cloudflare Workers** (edge, fast redirects, cheap) + D1 for links. Cover storage: see `CLAUDE.md` for the current binding.
- Custom domains via **Cloudflare for SaaS custom hostnames** (first 100 free). The Worker resolves a link by `(Host, slug)`.
- The cover step is client-side: crop a photo, export a 1200×630 PNG.

---

## 6. Business model

**Decided 2026-12-11: the paid tier is anchored on custom domains.** Your own subdomain is the
reason to pay, because it is what makes the sender comfortable sending and the receiver
comfortable clicking.

|                   | Free               | Paid                                                    |
| ----------------- | ------------------ | ------------------------------------------------------- |
| Link domain       | `linqlet.com/slug` | Your subdomain, e.g. `go.yourname.com/slug` (one CNAME) |
| Readable slugs    | Yes                | Yes                                                     |
| Destination badge | Yes                | Yes                                                     |
| "+" preview page  | Yes                | Yes                                                     |
| Allow-list        | Strict             | Strict (custom domains isolate your reputation)         |

Price, link limits and anything else on the paid tier are still open. The trust basics (badge,
readable slugs, "+" preview) stay free: they protect the shared domain.

**Reference model:** Prelinq's active-link subscription (Free 5 links with 14-day expiry → $8 for 50 links → $24 unlimited). Copying it as-is makes us a clone. Pricing should follow the wedge: charge for the **editor** (templates when they return, premium covers), not only for link count.

Options to weigh:

- ~~**Free + Pro:**~~ **Chosen, anchored on custom domains** (see above). Still open: what else Pro adds (link count, analytics, premium templates).
- **One-time / lifetime deal:** fits indie hackers and creators.
- **Lead-gen lab tool for Ahmdlab:** free forever, and it brings design clients in.

Questions:

- Who is the first paying user? (indie founder? freelancer? sales/outreach person?)
- Why would they pay us instead of Prelinq ($8) or Dub's free plan?
- Is ~360 creators on Prelinq a sign of an early market or a small one?
- What price point?

---

## 7. Validation plan

1. Build v1 (the real product, not a throwaway).
2. Deploy and test on the component design X account: post + DM.
3. Test on LinkedIn, Slack, WhatsApp and iMessage.
4. If X DMs work → continue. If not → rethink the core use case.

---

## 8. Decisions log

- **2026-12-10:** Project started. Working name "Link App".
- **2026-12-10:** Wedge = cover editor + wrapping any link. Not competing as a shortener.
- **2026-12-10:** Found Prelinq, a direct competitor with the same concept. Wedge narrowed to the cover editor. Their active-link pricing noted as a reference.
- **2026-12-10:** Browsed the Prelinq builder while signed in. It already has a GIF/animation editor, Giphy and AI images. The editor alone isn't a wedge. Candidate wedges: taste/branding, the 1:1 outreach use case, custom domain.
- **2026-12-10:** Launch with an allow-list of destinations to limit abuse.
- **2026-12-10:** Skip the throwaway prototype. The real v1 is the test.
- **2026-12-10:** Hosting on Cloudflare.
- **2026-12-10:** Named **Linqlet**.
- **2026-12-11:** LNK-3 passed: the card renders in a real X DM.
- **2026-12-11:** Trust is the #1 risk. Fixes, all core: custom subdomain via Cloudflare for SaaS as the paid tier (not `user.linqlet.com`, not root domains; LNK-15), destination badge on every cover (LNK-6), readable user-chosen slugs unique per `(domain, slug)` with a nullable `domain` column from day one (LNK-4), the "+" preview page (LNK-9), strict allow-list. Free plan = `linqlet.com/slug`.
- **2026-12-12:** LNK-8 brand kit is built as the seller profile (name, X handle, one-line headline, photo, logo, accent, light/dark), keyed by user, so future offer cards can read from it. LNK-9 safety: Google Web Risk on create/edit plus a daily re-check, per-user rate limits, a public `/report/:slug` page and an `ADMIN_EMAILS` kill switch. The "+" preview page is not part of this PR.
- **2026-12-12:** LNK-17: templates are too complex for now and the brand kit is removed completely (not hidden; the `brand_kits` table is dropped). A cover is just a photo you upload and crop, with the destination badge on top (on by default, can be hidden, text not editable). A cover is required to create a link. Old template covers show their current image and are replaced by a photo when edited. The only personal info kept is the account itself (name, photo, email), handled in LNK-16's Settings. Templates and samples return later as their own feature. This supersedes the LNK-8 entry above. Out of scope: new templates, filters, text on covers, using the destination's own og:image.

---

## Sources

- X headline removal: TechCrunch, Oct 2023. Headlines brought back with truncation: Android Central
- Crawlers follow redirects to read the destination's tags: Cutt.ly encyclopedia
- User-agent method for custom previews: Phil Hawksworth (dev.to)
- Custom previews in shorteners: Dub, Linkly, Short.io, Replug docs
- Prelinq: prelinq.com (homepage + pricing screenshot, Dec 2026)
- Bitly + Google Web Risk: Google Cloud case study
- X card image limits and no JS: link.boo guide
