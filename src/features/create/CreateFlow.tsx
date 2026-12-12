import { useRef, useState, type FormEvent } from 'react';
import { Editor, type BrandDefaults, type SavedDesign } from '@/features/editor/Editor';
import { ApiError, createLink, saveCoverDesign, unfurl, uploadCover, type Link } from '@/lib/api';
import {
  ALLOWED_HOSTS,
  destinationLabel,
  isAllowedHost,
  isValidSlug,
  normalizeDestination,
  slugify,
} from '@/lib/destination';

const UNFURL_TIMEOUT_MS = 4000;

type Step = 'link' | 'cover' | 'done';

interface Draft {
  url: string;
  slug: string;
  title: string;
  description: string;
}

const EMPTY_DRAFT: Draft = { url: '', slug: '', title: '', description: '' };

function createErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'network':
        return "You're offline or Linqlet is unreachable. Your draft is kept, so try again.";
      case 'slug_taken':
        return 'That link name is taken. Pick another one in step 1.';
      case 'slug_reserved':
        return 'That link name is reserved. Pick another one in step 1.';
      case 'invalid_slug':
        return 'Link names can use letters, numbers, - and _ only.';
      case 'destination_not_allowed':
        return "Linqlet can't wrap that site yet.";
      case 'destination_unsafe':
        return "Google flags that page as unsafe, so Linqlet won't wrap it.";
      case 'rate_limited':
        return error.serverMessage ?? "You're going a bit fast. Try again in a few minutes.";
      case 'payload_too_large':
        return 'The cover is over 5 MB. Try a smaller image.';
      case 'unsupported_media_type':
        return "The cover couldn't be saved as an image. Try again.";
      case 'unauthorized':
        return 'You were signed out. Sign in again; your draft will be lost on reload.';
    }
    return `Couldn't create the link (${error.code}). Try again.`;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

/**
 * LNK-7: paste a link → make a cover → copy your short link. One page with
 * progressive steps; nothing is lost when a step fails (the draft lives in
 * state until the link is created).
 */
export function CreateFlow({ brand }: { brand?: BrandDefaults } = {}) {
  const [step, setStep] = useState<Step>('link');
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [unfurling, setUnfurling] = useState(false);
  const [created, setCreated] = useState<Link | null>(null);
  const [copied, setCopied] = useState(false);
  const [slugError, setSlugError] = useState<string | null>(null);
  const unfurledFor = useRef<string | null>(null);

  const destination = normalizeDestination(draft.url);
  const origin = window.location.origin;
  const shortUrl = created ? `${origin}/${created.slug}` : '';

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  async function prefill(url: URL) {
    if (unfurledFor.current === url.href) return;
    unfurledFor.current = url.href;
    setUnfurling(true);
    try {
      const meta = await unfurl(url.href, AbortSignal.timeout(UNFURL_TIMEOUT_MS));
      setDraft((d) => ({
        ...d,
        title: d.title || meta.title || '',
        description: d.description || meta.description || '',
      }));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'destination_not_allowed') {
        setUrlError(`Linqlet can't wrap ${url.hostname} yet.`);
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
    const url = draft.url.trim() ? checkUrl() : null;
    if (url) void prefill(url);
  }

  function handleContinue(event: FormEvent) {
    event.preventDefault();
    const url = checkUrl();
    if (!url) return;
    if (draft.slug && !isValidSlug(draft.slug)) return;
    void prefill(url);
    setStep('cover');
  }

  async function handleSubmitCover(cover: Blob, design: SavedDesign) {
    if (!destination) throw new Error('Add a link in step 1 first.');
    try {
      const { coverKey } = await uploadCover(cover);
      // So the dashboard can reopen this cover in the editor (LNK-10). Best
      // effort: a link without a saved design still works, it just edits
      // from fresh defaults.
      await saveCoverDesign(coverKey, design).catch(() => {});
      const link = await createLink({
        destinationUrl: destination.href,
        slug: draft.slug || undefined,
        title: draft.title.trim() || undefined,
        description: draft.description.trim() || undefined,
        coverKey,
      });
      setCreated(link);
      setCopied(false);
      setStep('done');
    } catch (error) {
      if (error instanceof ApiError && /^slug_|invalid_slug/.test(error.code)) {
        setSlugError(createErrorMessage(error).replace(' in step 1', ''));
        setStep('link');
      }
      throw new Error(createErrorMessage(error), { cause: error });
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(shortUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleStartOver() {
    setDraft(EMPTY_DRAFT);
    setCreated(null);
    setUrlError(null);
    unfurledFor.current = null;
    setStep('link');
  }

  const slugInvalid = draft.slug !== '' && !isValidSlug(draft.slug);

  return (
    <div className="create">
      <section className="step" aria-labelledby="step-link">
        <h2 id="step-link">
          <span className="step-num">1</span> Paste your link
        </h2>
        {step === 'link' ? (
          <form onSubmit={handleContinue} className="stack">
            <label>
              Where should people land?
              <input
                type="text"
                inputMode="url"
                autoFocus
                placeholder="cal.com/yourname"
                value={draft.url}
                onChange={(e) => update('url', e.target.value)}
                onBlur={handleUrlBlur}
                aria-invalid={urlError ? true : undefined}
                aria-describedby={urlError ? 'url-error' : undefined}
              />
            </label>
            {urlError && (
              <div id="url-error" role="alert" className="error">
                <p>{urlError}</p>
                <p className="muted small">Supported for now: {ALLOWED_HOSTS.join(', ')}.</p>
              </div>
            )}

            <label>
              Link name <span className="muted">(optional)</span>
              <div className="slug-input">
                <span className="muted">{window.location.host}/</span>
                <input
                  type="text"
                  placeholder="book-a-call"
                  value={draft.slug}
                  onChange={(e) => {
                    setSlugError(null);
                    update('slug', e.target.value.replace(/\s+/g, '-'));
                  }}
                  onBlur={() => draft.slug && update('slug', slugify(draft.slug))}
                  aria-invalid={slugInvalid || undefined}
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

            <label>
              Title <span className="muted">{unfurling ? '(filling in…)' : ''}</span>
              <input
                type="text"
                maxLength={200}
                value={draft.title}
                onChange={(e) => update('title', e.target.value)}
              />
            </label>
            <label>
              Description
              <textarea
                rows={2}
                maxLength={1000}
                value={draft.description}
                onChange={(e) => update('description', e.target.value)}
              />
              <span className="muted small">
                X shows only your cover. Title and description show in Slack, iMessage and LinkedIn.
              </span>
            </label>

            <button type="submit" className="primary" disabled={!draft.url.trim() || slugInvalid}>
              Continue to cover
            </button>
          </form>
        ) : (
          <div className="summary">
            <span>
              {destination ? destinationLabel(destination, 60) : draft.url}
              {draft.slug && <span className="muted"> → /{draft.slug}</span>}
            </span>
            {step === 'cover' && (
              <button type="button" className="link" onClick={() => setStep('link')}>
                Edit
              </button>
            )}
          </div>
        )}
      </section>

      {step !== 'link' && (
        <section className="step fade-in" aria-labelledby="step-cover">
          <h2 id="step-cover">
            <span className="step-num">2</span> Make your cover
          </h2>
          {step === 'cover' && destination && (
            <Editor
              key={destination.href}
              destinationLabel={destinationLabel(destination)}
              domain={window.location.host}
              onSubmit={handleSubmitCover}
              submitLabel="Create link"
              brand={brand}
            />
          )}
          {step === 'done' && <p className="muted">Cover saved.</p>}
        </section>
      )}

      {step === 'done' && created && (
        <section className="step fade-in" aria-labelledby="step-done">
          <h2 id="step-done">
            <span className="step-num">3</span> Your link is ready
          </h2>
          <div className="result">
            <input
              readOnly
              value={shortUrl}
              aria-label="Your link"
              onFocus={(e) => e.target.select()}
            />
            <button type="button" className="primary" onClick={handleCopy}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="muted small">
            Paste it into an X DM, Slack or iMessage: they show your cover, and a click goes
            straight to {destinationLabel(new URL(created.destinationUrl), 60)}.
          </p>
          <img
            className="cover-preview"
            src={`/c/${created.slug}/${created.coverVersion}.png`}
            alt="Your cover, as platforms will show it"
            width={600}
            height={315}
          />
          <button type="button" className="secondary" onClick={handleStartOver}>
            Make another link
          </button>
        </section>
      )}
    </div>
  );
}
