import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppBindings } from '../lib/env';
import { recordCardFetch, recordClick } from '../lib/analytics';
import { isCrawler } from '../lib/bots';
import { renderCardHtml } from '../lib/card-html';
import { getLink } from '../lib/db';

/**
 * Runs analytics after the response is sent. Never delays or fails the
 * redirect: errors are logged, and with no ExecutionContext (unit tests) the
 * work is simply left to finish on its own.
 */
function afterResponse(c: Context<AppBindings>, work: Promise<unknown>) {
  const safe = work.catch((error) => console.error('[analytics]', error));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    // No ExecutionContext.
  }
}

const SLUG_PATTERN = '/:slug{[A-Za-z0-9_-]+}';

export const redirect = new Hono<AppBindings>().on(
  ['GET', 'HEAD'],
  [SLUG_PATTERN, `${SLUG_PATTERN}/`],
  async (c) => {
    const link = await getLink(c.env, c.req.param('slug'));
    if (!link) return c.text('Not found', 404);
    if (link.status === 'disabled') return c.text('Gone', 410);

    // og:image/twitter:image must always be https:// (CLAUDE.md), regardless
    // of the scheme the request actually arrived on.
    const origin = new URL(c.req.url).origin.replace(/^http:/, 'https:');
    const canonicalUrl = `${origin}/${link.slug}`;
    const imageUrl = `${origin}/c/${link.slug}/${link.coverVersion}.png`;

    // HEAD probes are neither clicks nor card fetches.
    const counts = c.req.method === 'GET';

    if (isCrawler(c.req.header('user-agent'))) {
      if (counts) afterResponse(c, recordCardFetch(c.env, link.id));
      return c.html(
        renderCardHtml({
          title: link.title,
          description: link.description,
          imageUrl,
          canonicalUrl,
          destinationUrl: link.destinationUrl,
        }),
      );
    }

    if (counts) {
      afterResponse(
        c,
        recordClick(c.env, link.id, {
          country: c.req.raw.cf?.country as string | undefined,
          referer: c.req.header('referer'),
        }),
      );
    }

    c.header('Cache-Control', 'no-store');
    return c.redirect(link.destinationUrl, 302);
  },
);
