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
