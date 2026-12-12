import { useCallback, useEffect, useState } from 'react';
import { listLinks, type Link } from '@/lib/api';
import { Link as RouterLink } from '@/lib/Link';
import { navigate, useLocation } from '@/lib/router';
import { clicksLabel, coverUrl, destinationHost, shortLabel, shortUrl } from './format';
import { filterLinks, type SortOrder, type StatusFilter } from './filterLinks';
import { useCopy } from './useCopy';

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'off', label: 'Off' },
];

function readParams(search: URLSearchParams) {
  const status = search.get('status');
  return {
    q: search.get('q') ?? '',
    status: (status === 'active' || status === 'off' ? status : 'all') as StatusFilter,
    sort: (search.get('sort') === 'clicks' ? 'clicks' : 'newest') as SortOrder,
  };
}

/**
 * LNK-16: your links. Search, Active / Off, newest or most clicks, with clicks
 * on every row. A row opens the link's page; Copy is right there too. The
 * search, filter and sort live in the URL, so back and refresh keep them.
 */
export function LinksPage() {
  const { search } = useLocation();
  const params = readParams(search);
  const [links, setLinks] = useState<Link[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const { copiedKey, copy } = useCopy();
  const [copyFailed, setCopyFailed] = useState(false);

  const fetchLinks = useCallback(
    () =>
      listLinks()
        .then(({ links: next }) => setLinks(next))
        .catch(() => setLoadError(true)),
    [],
  );

  useEffect(() => {
    void fetchLinks();
  }, [fetchLinks]);

  function retry() {
    setLoadError(false);
    void fetchLinks();
  }

  function setParam(key: 'q' | 'status' | 'sort', value: string, fallback: string) {
    const next = new URLSearchParams(search);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    const query = next.toString();
    navigate(`/app/links${query ? `?${query}` : ''}`, { replace: true });
  }

  async function handleCopy(link: Link) {
    setCopyFailed(!(await copy(shortUrl(link), link.id)));
  }

  if (loadError) {
    return (
      <div className="page-empty">
        <p role="alert">Couldn't load your links.</p>
        <button type="button" className="primary" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  if (!links) return <p className="muted">Loading your links…</p>;

  if (links.length === 0) {
    return (
      <div className="page-empty fade-in">
        <h1>Your links live here</h1>
        <p className="muted">
          Paste a Cal, Notion or Figma link, give it a cover that looks like you made it, and send
          it in a DM.
        </p>
        <RouterLink className="button-link primary" href="/app/links/new">
          Make your first link
        </RouterLink>
      </div>
    );
  }

  const shown = filterLinks(links, params);

  return (
    <div className="links-page">
      <div className="page-head row-between">
        <h1>Links</h1>
        <RouterLink className="button-link primary" href="/app/links/new">
          New link
        </RouterLink>
      </div>

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search links"
          aria-label="Search links"
          value={params.q}
          onChange={(e) => setParam('q', e.target.value, '')}
        />
        <div className="segmented" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={params.status === f.value}
              onClick={() => setParam('status', f.value, 'all')}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="inline-label">
          <span className="muted small">Sort</span>
          <select value={params.sort} onChange={(e) => setParam('sort', e.target.value, 'newest')}>
            <option value="newest">Newest</option>
            <option value="clicks">Most clicks</option>
          </select>
        </label>
      </div>

      {copyFailed && (
        <p role="alert" className="error">
          Couldn't copy. Open the link and copy it from there.
        </p>
      )}

      {shown.length === 0 ? (
        <p className="muted">No links match.</p>
      ) : (
        <ul className="link-list">
          {shown.map((link) => {
            const off = link.status === 'disabled';
            const href = `/app/links/${encodeURIComponent(link.id)}`;
            return (
              <li key={link.id} className={off ? 'link-row is-disabled' : 'link-row'}>
                {link.coverKey && !off ? (
                  <img
                    className="link-thumb"
                    src={coverUrl(link)}
                    alt=""
                    width={120}
                    height={63}
                    loading="lazy"
                  />
                ) : (
                  <div className="link-thumb placeholder" aria-hidden="true" />
                )}

                <div className="link-info">
                  <RouterLink className="link-title row-link" href={href}>
                    {link.title || destinationHost(link.destinationUrl)}
                  </RouterLink>
                  <p className="muted small">
                    <span className="link-short">{shortLabel(link)}</span>
                    {' → '}
                    {destinationHost(link.destinationUrl)}
                  </p>
                </div>

                <div className="link-meta">
                  {off && <span className="pill">Off</span>}
                  <span className="link-clicks">{clicksLabel(link.clicks ?? 0)}</span>
                  {!off && (
                    <button
                      type="button"
                      onClick={() => handleCopy(link)}
                      aria-label={`Copy ${shortLabel(link)}`}
                    >
                      {copiedKey === link.id ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
