import { useEffect, useState } from 'react';
import { Editor, type BrandDefaults, type SavedDesign } from '@/features/editor/Editor';
import {
  ApiError,
  getCoverDesign,
  saveCoverDesign,
  updateLink,
  uploadCover,
  type Link,
} from '@/lib/api';
import { destinationLabel } from '@/lib/destination';
import { shortLabel } from './format';

function saveErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'network':
        return "You're offline or Linqlet is unreachable. Your changes are kept, so try again.";
      case 'rate_limited':
        return error.serverMessage ?? "You're going a bit fast. Try again in a few minutes.";
      case 'payload_too_large':
        return 'The cover is over 5 MB. Try a smaller image.';
      case 'unauthorized':
        return 'You were signed out. Sign in again; your changes will be lost on reload.';
      case 'not_found':
        return 'This link no longer exists.';
    }
    return `Couldn't save (${error.code}). Try again.`;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

type DesignState =
  { status: 'loading' } | { status: 'ready'; design: SavedDesign | null } | { status: 'error' };

interface EditLinkProps {
  link: Link;
  brand?: BrandDefaults;
  onSaved: (link: Link) => void;
  onCancel: () => void;
}

/**
 * Reopens a link's cover in the editor with the design it was saved with.
 * Saving uploads a new cover, which bumps `coverVersion`, so the Worker
 * serves it at a new image URL and platforms fetch it fresh.
 */
export function EditLink({ link, brand, onSaved, onCancel }: EditLinkProps) {
  const [design, setDesign] = useState<DesignState>(() =>
    link.coverKey ? { status: 'loading' } : { status: 'ready', design: null },
  );
  const [title, setTitle] = useState(link.title);
  const [description, setDescription] = useState(link.description);

  useEffect(() => {
    if (!link.coverKey) return;
    let cancelled = false;
    getCoverDesign(link.coverKey)
      .then((saved) => !cancelled && setDesign({ status: 'ready', design: saved }))
      .catch(() => !cancelled && setDesign({ status: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [link.coverKey]);

  async function handleSubmit(cover: Blob, next: SavedDesign) {
    try {
      const { coverKey } = await uploadCover(cover);
      await saveCoverDesign(coverKey, next).catch(() => {});
      const updated = await updateLink(link.id, {
        coverKey,
        title: title.trim(),
        description: description.trim(),
      });
      onSaved(updated);
    } catch (error) {
      throw new Error(saveErrorMessage(error), { cause: error });
    }
  }

  let destination = link.destinationUrl;
  try {
    destination = destinationLabel(new URL(link.destinationUrl));
  } catch {
    // Keep the raw URL.
  }

  return (
    <div className="edit-link fade-in">
      <div className="edit-link-head">
        <div>
          <h2>Edit {shortLabel(link)}</h2>
          <p className="muted small">Goes to {destination}</p>
        </div>
        <button type="button" className="link" onClick={onCancel}>
          Back to links
        </button>
      </div>

      <section className="step stack">
        <label>
          Title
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
        </label>
      </section>

      <section className="step">
        {design.status === 'loading' ? (
          <p className="muted">Loading your cover…</p>
        ) : (
          <>
            {design.status === 'ready' && !design.design && link.coverKey && (
              <p className="muted small">
                This cover was made before Linqlet saved designs, so it opens from your brand kit.
              </p>
            )}
            {design.status === 'error' && (
              <p className="muted small">
                Couldn't load the saved design, so this opens from your brand kit.
              </p>
            )}
            <Editor
              destinationLabel={destination}
              domain={link.domain ?? window.location.host}
              brand={brand}
              initialDesign={design.status === 'ready' ? design.design : null}
              onSubmit={handleSubmit}
              submitLabel="Save changes"
              busyLabel="Saving…"
            />
          </>
        )}
      </section>
    </div>
  );
}
