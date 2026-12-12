export interface CardData {
  title: string;
  description: string;
  imageUrl: string;
  canonicalUrl: string;
  destinationUrl: string;
}

const COVER_WIDTH = 1200;
const COVER_HEIGHT = 630;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderCardHtml(data: CardData): string {
  const title = escapeHtml(data.title);
  const description = escapeHtml(data.description);
  const imageUrl = escapeHtml(data.imageUrl);
  const canonicalUrl = escapeHtml(data.canonicalUrl);
  const destinationUrl = escapeHtml(data.destinationUrl);

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>${title}</title>
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    <meta name="twitter:image" content="${imageUrl}">
    <meta name="twitter:image:width" content="${COVER_WIDTH}">
    <meta name="twitter:image:height" content="${COVER_HEIGHT}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="${imageUrl}">
    <meta property="og:image:width" content="${COVER_WIDTH}">
    <meta property="og:image:height" content="${COVER_HEIGHT}">
    <meta property="og:url" content="${canonicalUrl}">
    <meta property="og:type" content="website">
  </head>
  <body>
    <a href="${destinationUrl}">${destinationUrl}</a>
  </body>
</html>
`;
}
