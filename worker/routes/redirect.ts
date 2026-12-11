import { Hono } from 'hono';
import type { AppBindings } from '../lib/env';
import { isCrawler } from '../lib/bots';
import { renderCardHtml } from '../lib/card-html';
import { getLink } from '../lib/db';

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

    if (isCrawler(c.req.header('user-agent'))) {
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

    c.header('Cache-Control', 'no-store');
    return c.redirect(link.destinationUrl, 302);
  },
);
