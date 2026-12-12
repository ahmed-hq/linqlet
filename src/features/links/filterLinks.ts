import type { Link } from '@/lib/api';

export type StatusFilter = 'all' | 'active' | 'off';
export type SortOrder = 'newest' | 'clicks';

/** Search, status filter and sort, applied in the browser: a person's links fit in one response. */
export function filterLinks(
  links: Link[],
  { q, status, sort }: { q: string; status: StatusFilter; sort: SortOrder },
): Link[] {
  const needle = q.trim().toLowerCase();
  const matches = links.filter((link) => {
    if (status === 'active' && link.status !== 'active') return false;
    if (status === 'off' && link.status !== 'disabled') return false;
    if (!needle) return true;
    return [link.title, link.slug, link.destinationUrl, link.description].some((field) =>
      field.toLowerCase().includes(needle),
    );
  });
  return matches.sort((a, b) =>
    sort === 'clicks'
      ? (b.clicks ?? 0) - (a.clicks ?? 0) || b.createdAt.localeCompare(a.createdAt)
      : b.createdAt.localeCompare(a.createdAt),
  );
}
