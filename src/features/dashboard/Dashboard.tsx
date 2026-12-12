import { useCallback, useEffect, useRef, useState } from 'react';
import type { BrandDefaults } from '@/features/editor/Editor';
import { ApiError, createLink, disableLink, enableLink, listLinks, type Link } from '@/lib/api';
import { EditLink } from './EditLink';
import {
  clicksLabel,
  coverUrl,
  createdLabel,
  destinationHost,
  shortLabel,
  shortUrl,
} from './format';
import { StatsPanel } from './StatsPanel';

const TOAST_MS = 8000;

/** Platforms cache cards; say so plainly whenever a cover changes. */
const CACHE_NOTE =
  'New shares show the new cover. Cards already posted in X, Slack or iMessage may keep the old image until the platform refreshes its cache.';

interface Toast {
  message: string;
  /** Shown as an "Undo" button. */
  undo?: () => void;
}

function actionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'network':
        return "You're offline or Linqlet is unreachable. Try again.";
      case 'disabled_by_linqlet':
        return 'Linqlet turned this link off for safety, so it can’t be turned back on here.';
      case 'destination_not_allowed':
        return "Linqlet can't wrap that site any more.";
      case 'destination_unsafe':
        return 'Google now flags that page as unsafe, so the link stays off.';
      case 'rate_limited':
        return error.serverMessage ?? "You're going a bit fast. Try again in a few minutes.";
    }
  }
  return fallback;
}

interface DashboardProps {
  brand?: BrandDefaults;
  /** Opens the create flow. */
  onCreate: () => void;
}

/** LNK-10: one clean list of your links. No folders, tags or bulk actions. */
export function Dashboard({ brand, onCreate }: DashboardProps) {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<Link | null>(null);
  const [viewingStats, setViewingStats] = useState<Link | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const fetchLinks = useCallback(
    () =>
      listLinks()
        .then(({ links }) => setLinks(links))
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

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  function showToast(next: Toast) {
    clearTimeout(toastTimer.current);
    setToast(next);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }

  function replace(link: Link) {
    setLinks((current) => current?.map((l) => (l.id === link.id ? link : l)) ?? null);
  }

  async function handleCopy(link: Link) {
    try {
      await navigator.clipboard.writeText(shortUrl(link));
      setCopiedId(link.id);
    } catch {
      showToast({ message: "Couldn't copy. Select the link and copy it yourself." });
    }
  }

  async function handleEnable(link: Link) {
    setBusyId(link.id);
    try {
      replace(await enableLink(link.id));
      showToast({ message: `${shortLabel(link)} is back on.` });
    } catch (error) {
      showToast({ message: actionErrorMessage(error, "Couldn't turn the link back on.") });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDisable(link: Link) {
    setBusyId(link.id);
    try {
      await disableLink(link.id);
      replace({ ...link, status: 'disabled' });
      showToast({
        message: `${shortLabel(link)} is off. People who open it see that it's gone.`,
        undo: () => void handleEnable(link),
      });
    } catch (error) {
      showToast({ message: actionErrorMessage(error, "Couldn't disable the link. Try again.") });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDuplicate(link: Link) {
    setBusyId(link.id);
    try {
      // Same destination, title, description and cover (and so the same
      // saved design); a fresh random slug.
      const copy = await createLink({
        destinationUrl: link.destinationUrl,
        title: link.title || undefined,
        description: link.description || undefined,
        coverKey: link.coverKey ?? undefined,
      });
      setLinks((current) => [copy, ...(current ?? [])]);
      showToast({ message: `Duplicated as ${shortLabel(copy)}.` });
    } catch (error) {
      showToast({ message: actionErrorMessage(error, "Couldn't duplicate the link. Try again.") });
    } finally {
      setBusyId(null);
    }
  }

  function handleSaved(link: Link) {
    replace(link);
    setEditing(null);
    setNotice(CACHE_NOTE);
  }

  if (viewingStats) {
    return <StatsPanel link={viewingStats} onClose={() => setViewingStats(null)} />;
  }

  if (editing) {
    return (
      <EditLink
        // A fresh editor per link.
        key={editing.id}
        link={editing}
        brand={brand}
        onSaved={handleSaved}
        onCancel={() => setEditing(null)}
      />
    );
  }

  if (loadError) {
    return (
      <div className="dashboard">
        <p role="alert">Couldn't load your links.</p>
        <button type="button" className="primary" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  if (!links) return <p className="muted dashboard">Loading your links…</p>;

  if (links.length === 0) {
    return (
      <div className="dashboard empty fade-in">
        <h2>Your links live here</h2>
        <p className="muted">
          Paste a Cal, Notion or Figma link, give it a cover that looks like you made it, and send
          it in a DM.
        </p>
        <button type="button" className="primary" onClick={onCreate}>
          Make your first link
        </button>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <div className="dashboard-head">
        <h2>Links</h2>
        <button type="button" className="primary" onClick={onCreate}>
          New link
        </button>
      </div>

      {notice && (
        <div className="notice fade-in" role="status">
          <p>
            <strong>Saved.</strong> {notice}
          </p>
          <button type="button" className="link" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <ul className="link-list">
        {links.map((link) => {
          const disabled = link.status === 'disabled';
          const busy = busyId === link.id;
          return (
            <li key={link.id} className={disabled ? 'link-row is-disabled' : 'link-row'}>
              {link.coverKey && !disabled ? (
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
                <p className="link-title">{link.title || destinationHost(link.destinationUrl)}</p>
                <p className="muted small">
                  <span className="link-short">{shortLabel(link)}</span>
                  {' → '}
                  {destinationHost(link.destinationUrl)}
                </p>
                <p className="muted small">
                  {disabled ? 'Off · ' : ''}
                  <button
                    type="button"
                    className="link stats-link"
                    onClick={() => setViewingStats(link)}
                    aria-label={`Stats for ${shortLabel(link)}`}
                  >
                    {clicksLabel(link.clicks ?? 0)}
                  </button>
                  {(link.cards ?? 0) > 0 && (link.clicks ?? 0) === 0 && ' · card fetched'}
                  {' · '}Created {createdLabel(link.createdAt)}
                </p>
              </div>

              <div className="link-actions">
                {disabled ? (
                  <button type="button" onClick={() => handleEnable(link)} disabled={busy}>
                    Turn on
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="primary"
                      onClick={() => handleCopy(link)}
                      aria-label={`Copy ${shortLabel(link)}`}
                    >
                      {copiedId === link.id ? 'Copied' : 'Copy'}
                    </button>
                    <a
                      className="button-link"
                      href={link.destinationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open
                    </a>
                    <button type="button" onClick={() => setEditing(link)} disabled={busy}>
                      Edit
                    </button>
                  </>
                )}
                <button type="button" onClick={() => handleDuplicate(link)} disabled={busy}>
                  Duplicate
                </button>
                {!disabled && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => handleDisable(link)}
                    disabled={busy}
                  >
                    Disable
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div className="toast fade-in">
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  const undo = toast.undo!;
                  clearTimeout(toastTimer.current);
                  setToast(null);
                  undo();
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
