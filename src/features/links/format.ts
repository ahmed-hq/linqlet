import type { Link } from '@/lib/api';

/** The full short link to copy. A custom domain (paid tier) wins over this origin. */
export function shortUrl(link: Link, origin = window.location.origin): string {
  return link.domain ? `https://${link.domain}/${link.slug}` : `${origin}/${link.slug}`;
}

/** The short link as shown in the list: no scheme, `linqlet.com/book-a-call`. */
export function shortLabel(link: Link, origin = window.location.origin): string {
  return shortUrl(link, origin).replace(/^https?:\/\//, '');
}

/** `https://www.cal.com/ahmed` → `cal.com`. */
export function destinationHost(destinationUrl: string): string {
  try {
    return new URL(destinationUrl).hostname.replace(/^www\./, '');
  } catch {
    return destinationUrl;
  }
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

export function createdLabel(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date);
}

/** The versioned cover URL the Worker serves; a new version is a new URL. */
export function coverUrl(link: Link): string {
  return `/c/${link.slug}/${link.coverVersion}.png`;
}

const DATE_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export function dateTimeLabel(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE_TIME_FORMAT.format(date);
}

export function clicksLabel(clicks: number): string {
  return `${clicks.toLocaleString()} ${clicks === 1 ? 'click' : 'clicks'}`;
}

/** `GB` → `United Kingdom`; `unknown` and anything unrecognised pass through. */
export function countryName(code: string): string {
  if (code === 'unknown') return 'Unknown';
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}
