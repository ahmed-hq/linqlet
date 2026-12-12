import { useState } from 'react';
import { createLink, disableLink, enableLink, type Link } from '@/lib/api';
import { Link as RouterLink } from '@/lib/Link';
import { navigate, useLocation } from '@/lib/router';
import { LinkLoadError } from './EditLink';
import { coverUrl, createdLabel, destinationHost, shortLabel, shortUrl } from './format';
import { actionErrorMessage, CACHE_NOTE } from './messages';
import { Performance } from './Performance';
import { useCopy } from './useCopy';
import { useLink } from './useLink';

interface Status {
  message: string;
  undo?: () => void;
}

const NOTICES: Record<string, string> = {
  created:
    'Your link is ready. Paste it into an X DM, Slack or iMessage: they show your cover, and a click goes straight to your page.',
  saved: 'Saved.',
  'cover-saved': `Saved. ${CACHE_NOTE}`,
  duplicated: 'Duplicated. This copy has its own link name and its own clicks.',
};

/**
 * LNK-16: everything about one link in one place: its cover, copy, edit, turn
 * off, and how it performs.
 */
export function LinkDetail({ id }: { id: string }) {
  const state = useLink(id);
  if (state.status === 'loading') return <p className="muted">Loading…</p>;
  if (state.status === 'error') return <LinkLoadError notFound={state.notFound} />;
  return <LinkDetailBody link={state.link} onChange={state.setLink} />;
}

function LinkDetailBody({ link, onChange }: { link: Link; onChange: (link: Link) => void }) {
  const { search } = useLocation();
  const notice = NOTICES[search.get('notice') ?? ''];
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const { copied, copy } = useCopy();
  const disabled = link.status === 'disabled';
  const href = `/app/links/${encodeURIComponent(link.id)}`;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus(null);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () =>
    run(async () => {
      try {
        onChange(await enableLink(link.id));
        setStatus({ message: `${shortLabel(link)} is back on.` });
      } catch (error) {
        setStatus({ message: actionErrorMessage(error, "Couldn't turn the link back on.") });
      }
    });

  const turnOff = () =>
    run(async () => {
      try {
        await disableLink(link.id);
        onChange({ ...link, status: 'disabled' });
        setStatus({
          message: `${shortLabel(link)} is off. People who open it see that it's gone.`,
          undo: () => void turnOn(),
        });
      } catch (error) {
        setStatus({ message: actionErrorMessage(error, "Couldn't turn the link off. Try again.") });
      }
    });

  const duplicate = () =>
    run(async () => {
      try {
        // Same destination, title, description and cover (and so the same saved
        // design); a fresh random link name.
        const copyOf = await createLink({
          destinationUrl: link.destinationUrl,
          title: link.title || undefined,
          description: link.description || undefined,
          coverKey: link.coverKey ?? undefined,
        });
        navigate(`/app/links/${encodeURIComponent(copyOf.id)}?notice=duplicated`);
      } catch (error) {
        setStatus({
          message: actionErrorMessage(error, "Couldn't duplicate the link. Try again."),
        });
      }
    });

  async function handleCopy() {
    if (!(await copy(shortUrl(link)))) {
      setStatus({ message: "Couldn't copy. Select the link and copy it yourself." });
    }
  }

  return (
    <div className="link-detail fade-in">
      <RouterLink className="back-link muted small" href="/app/links">
        ← Links
      </RouterLink>

      {notice && !disabled && (
        <div className="notice" role="status">
          <p>{notice}</p>
          <RouterLink className="button-link" href={href} replace>
            Dismiss
          </RouterLink>
        </div>
      )}

      <div className="link-detail-head">
        <div className="link-detail-title">
          <h1>{link.title || destinationHost(link.destinationUrl)}</h1>
          <p className="muted small">
            {disabled && <span className="pill">Off</span>} Goes to{' '}
            <a href={link.destinationUrl} target="_blank" rel="noopener noreferrer">
              {destinationHost(link.destinationUrl)}
            </a>{' '}
            · Created {createdLabel(link.createdAt)}
          </p>
        </div>
      </div>

      <div className="link-detail-grid">
        <div className="stack">
          {link.coverKey && !disabled ? (
            <img
              className="cover-preview"
              src={coverUrl(link)}
              alt="Your cover, as platforms show it"
              width={600}
              height={315}
            />
          ) : (
            <div className="cover-preview placeholder muted small">
              {disabled ? 'This link is off, so its card is hidden.' : 'No cover'}
            </div>
          )}

          <div className="copy-row">
            <input
              readOnly
              value={shortUrl(link)}
              aria-label="Your link"
              onFocus={(e) => e.target.select()}
            />
            <button type="button" className="primary" onClick={handleCopy} disabled={disabled}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="row">
            {disabled ? (
              <button type="button" onClick={turnOn} disabled={busy}>
                Turn on
              </button>
            ) : (
              <>
                <RouterLink className="button-link" href={`${href}/edit`}>
                  Edit
                </RouterLink>
                <button type="button" onClick={duplicate} disabled={busy}>
                  Duplicate
                </button>
                <button type="button" className="danger" onClick={turnOff} disabled={busy}>
                  Turn off
                </button>
              </>
            )}
          </div>

          <div role="status" aria-live="polite">
            {status && (
              <p className="status-line">
                {status.message}{' '}
                {status.undo && (
                  <button type="button" className="link" onClick={status.undo}>
                    Undo
                  </button>
                )}
              </p>
            )}
          </div>
        </div>

        <Performance linkId={link.id} />
      </div>
    </div>
  );
}
