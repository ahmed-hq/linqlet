import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CardPreview } from '@/features/editor/CardPreview';
import { CoverPhotoField } from '@/features/editor/CoverPhotoField';
import { useCover, type SavedDesign } from '@/features/editor/useCover';
import { ApiError, unfurl, type Link } from '@/lib/api';
import {
  ALLOWED_HOSTS,
  destinationLabel,
  isAllowedHost,
  isValidSlug,
  normalizeDestination,
  slugify,
} from '@/lib/destination';
import { coverUrl, shortLabel } from './format';
import { isSlugError, saveErrorMessage } from './messages';

const UNFURL_TIMEOUT_MS = 4000;
const BADGE_PLACEHOLDER = 'cal.com/yourname';

export interface LinkFormValues {
  destination: URL;
  slug: string;
  title: string;
  description: string;
}

export interface ExportedCover {
  cover: Blob;
  design: SavedDesign;
}

interface LinkFormProps {
  heading: ReactNode;
  /** Editing this link: its destination and name stay fixed. */
  link?: Link;
  /** The saved design behind `link`'s cover, to reopen its photo. */
  initialDesign?: SavedDesign | null;
  submitLabel: string;
  busyLabel: string;
  /**
   * Gets the cover only when there is a new one: always on create, and on edit
   * only when the photo or badge changed. Throws to show an error.
   */
  onSubmit: (values: LinkFormValues, cover: ExportedCover | null) => Promise<void>;
  /** Shown beside the submit button, e.g. a Cancel link. */
  secondaryAction?: ReactNode;
}

/**
 * One page for a link (LNK-16): the form on the left, the live card on the
 * right. Destination, link name, cover photo, title and description; nothing
 * else to fill in.
 */
export function LinkForm({
  heading,
  link,
  initialDesign,
  submitLabel,
  busyLabel,
  onSubmit,
  secondaryAction,
}: LinkFormProps) {
  const editing = Boolean(link);
  const ids = useId();
  const [url, setUrl] = useState(link?.destinationUrl ?? '');
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState(link?.title ?? '');
  const [description, setDescription] = useState(link?.description ?? '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [unfurling, setUnfurling] = useState(false);
  const [busy, setBusy] = useState(false);
  const unfurledFor = useRef<string | null>(null);

  const destination = normalizeDestination(url);
  const badge =
    destination && isAllowedHost(destination.hostname)
      ? destinationLabel(destination)
      : BADGE_PLACEHOLDER;
  const cover = useCover({ destinationLabel: badge, initialDesign });
  const domain = link?.domain ?? window.location.host;
  const hasOldCover = Boolean(link?.coverKey) && !cover.fields;
  const slugInvalid = slug !== '' && !isValidSlug(slug);

  async function prefill(target: URL) {
    if (editing || unfurledFor.current === target.href) return;
    unfurledFor.current = target.href;
    setUnfurling(true);
    try {
      const meta = await unfurl(target.href, AbortSignal.timeout(UNFURL_TIMEOUT_MS));
      setTitle((t) => t || meta.title || '');
      setDescription((d) => d || meta.description || '');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'destination_not_allowed') {
        setUrlError(`Linqlet can't wrap ${target.hostname} yet.`);
      }
      // Timeouts and fetch failures: carry on without a prefill.
    } finally {
      setUnfurling(false);
    }
  }

  function checkUrl(): URL | null {
    if (!destination) {
      setUrlError('Paste a full link, like cal.com/yourname.');
      return null;
    }
    if (!isAllowedHost(destination.hostname)) {
      setUrlError(`Linqlet can't wrap ${destination.hostname} yet.`);
      return null;
    }
    setUrlError(null);
    return destination;
  }

  function handleUrlBlur() {
    const target = url.trim() ? checkUrl() : null;
    if (target) void prefill(target);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const target = editing ? destination : checkUrl();
    if (!target || slugInvalid) return;
    if (!editing && !cover.fields) {
      setFormError('Add a cover photo. It is what people see in the DM.');
      return;
    }
    setBusy(true);
    try {
      const exported =
        cover.fields && (!editing || cover.changed) ? await cover.exportCover() : null;
      await onSubmit(
        { destination: target, slug, title: title.trim(), description: description.trim() },
        exported,
      );
    } catch (error) {
      if (isSlugError(error)) setSlugError(saveErrorMessage(error));
      else setFormError(saveErrorMessage(error));
      setBusy(false);
    }
  }

  return (
    <div className="link-form fade-in">
      <form className="link-form-fields stack" onSubmit={handleSubmit} noValidate>
        {heading}

        {editing && link ? (
          <div className="readonly-field">
            <span className="field-label">Link</span>
            <span>
              <strong>{shortLabel(link)}</strong>
              <span className="muted">
                {' '}
                → {destination ? destinationLabel(destination, 60) : url}
              </span>
            </span>
          </div>
        ) : (
          <>
            <label>
              Where should people land?
              <input
                type="text"
                inputMode="url"
                autoFocus
                placeholder="cal.com/yourname"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onBlur={handleUrlBlur}
                aria-invalid={urlError ? true : undefined}
                aria-describedby={urlError ? `${ids}-url-error` : undefined}
              />
            </label>
            {urlError && (
              <div id={`${ids}-url-error`} role="alert" className="error">
                <p>{urlError}</p>
                <p className="muted small">Supported for now: {ALLOWED_HOSTS.join(', ')}.</p>
              </div>
            )}

            <label>
              Link name <span className="muted">(optional)</span>
              <div className="slug-input">
                <span className="muted">{domain}/</span>
                <input
                  type="text"
                  placeholder="book-a-call"
                  value={slug}
                  onChange={(e) => {
                    setSlugError(null);
                    setSlug(e.target.value.replace(/\s+/g, '-'));
                  }}
                  onBlur={() => slug && setSlug(slugify(slug))}
                  aria-invalid={slugInvalid || slugError ? true : undefined}
                />
              </div>
              <span className="muted small">
                Readable names get more clicks. Leave empty for a random one.
              </span>
            </label>
            {(slugInvalid || slugError) && (
              <p role="alert" className="error">
                {slugError ?? 'Use letters, numbers, - and _ only.'}
              </p>
            )}
          </>
        )}

        <div className="field">
          <span className="field-label">Cover photo</span>
          <CoverPhotoField cover={cover} destinationLabel={badge} hasOldCover={hasOldCover} />
        </div>

        <label>
          Title <span className="muted">{unfurling ? '(filling in…)' : ''}</span>
          <input
            type="text"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Description
          <textarea
            rows={2}
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <span className="muted small">
            X shows only your cover. Title and description show in Slack, iMessage and LinkedIn.
          </span>
        </label>

        <div className="form-actions">
          <button type="submit" className="primary" disabled={busy || slugInvalid}>
            {busy ? busyLabel : submitLabel}
          </button>
          {secondaryAction}
        </div>
        {formError && (
          <p role="alert" className="error">
            {formError}
          </p>
        )}
      </form>

      <aside className="link-form-preview">
        <CardPreview
          cover={cover}
          title={title}
          description={description}
          domain={domain}
          currentCoverUrl={link?.coverKey ? coverUrl(link) : undefined}
        />
      </aside>
    </div>
  );
}
