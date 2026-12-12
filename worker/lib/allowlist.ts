/**
 * Hosts a link's destination may point at. A destination is allowed when its
 * host is one of these or a subdomain of one. Checked by `isAllowedDestination`.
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

export function isAllowedDestination(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  return ALLOWED_HOSTS.some(
    (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
  );
}
