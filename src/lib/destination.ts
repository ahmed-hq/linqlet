/**
 * Copy of `worker/lib/allowlist.ts`'s ALLOWED_HOSTS, for instant inline
 * feedback in the create flow. The Worker stays the source of truth — it
 * re-checks every link — so if they drift, the worker's answer wins and the
 * user just sees the error one step later. Keep them in sync.
 */
export const ALLOWED_HOSTS: readonly string[] = [
  'cal.com',
  'calendly.com',
  'x.com',
  'twitter.com',
  'notion.so',
  'notion.site',
  'linear.app',
  'figma.com',
  'framer.website',
  'github.com',
  'youtube.com',
  'loom.com',
  'docs.google.com',
  'linkedin.com',
];

/** Accepts what people paste (`cal.com/ahmed`, ` https://… `) and returns an https URL, or null. */
export function normalizeDestination(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:' || !url.hostname.includes('.')) return null;
    return url;
  } catch {
    return null;
  }
}

export function isAllowedHost(hostname: string): boolean {
  return ALLOWED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}

/** The destination badge text: `cal.com/ahmed/30min`, no scheme, no `www.`, capped. */
export function destinationLabel(url: URL, max = 40): string {
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  const label = `${host}${path}`;
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/** Same rule as the Worker: letters, digits, `-` and `_`, up to 50. */
export function isValidSlug(slug: string): boolean {
  return /^[A-Za-z0-9_-]{1,50}$/.test(slug);
}

/** Turns free text into a slug candidate: `Book a call!` → `book-a-call`. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}
