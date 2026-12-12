import { useEffect, useState } from 'react';
import type { SavedDesign } from '@/features/editor/useCover';
import { getCoverDesign, saveCoverDesign, updateLink, uploadCover, type Link } from '@/lib/api';
import { Link as RouterLink } from '@/lib/Link';
import { navigate } from '@/lib/router';
import { shortLabel } from './format';
import { LinkForm, type ExportedCover, type LinkFormValues } from './LinkForm';
import { useLink } from './useLink';

type DesignState =
  { status: 'loading' } | { status: 'ready'; design: SavedDesign | null } | { status: 'error' };

/**
 * Edit a link's cover, title and description. A new cover uploads a new
 * image, which bumps `coverVersion`, so the Worker serves it at a new URL and
 * platforms fetch it fresh. Title-only edits keep the cover as it is.
 */
export function EditLink({ id }: { id: string }) {
  const state = useLink(id);
  if (state.status === 'loading') return <p className="muted">Loading…</p>;
  if (state.status === 'error') return <LinkLoadError notFound={state.notFound} />;
  return <EditLinkForm key={state.link.id} link={state.link} />;
}

function EditLinkForm({ link }: { link: Link }) {
  const [design, setDesign] = useState<DesignState>(() =>
    link.coverKey ? { status: 'loading' } : { status: 'ready', design: null },
  );
  const detailHref = `/app/links/${encodeURIComponent(link.id)}`;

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

  async function handleSubmit(values: LinkFormValues, exported: ExportedCover | null) {
    let coverKey: string | undefined;
    if (exported) {
      coverKey = (await uploadCover(exported.cover)).coverKey;
      await saveCoverDesign(coverKey, exported.design).catch(() => {});
    }
    await updateLink(link.id, {
      title: values.title,
      description: values.description,
      ...(coverKey ? { coverKey } : {}),
    });
    navigate(`${detailHref}?notice=${coverKey ? 'cover-saved' : 'saved'}`);
  }

  if (design.status === 'loading') return <p className="muted">Loading your cover…</p>;

  return (
    <LinkForm
      heading={
        <div className="page-head">
          <RouterLink className="back-link muted small" href={detailHref}>
            ← {shortLabel(link)}
          </RouterLink>
          <h1>Edit link</h1>
          {design.status === 'error' && (
            <p className="muted small">Couldn't load your saved photo.</p>
          )}
        </div>
      }
      link={link}
      initialDesign={design.status === 'ready' ? design.design : null}
      submitLabel="Save changes"
      busyLabel="Saving…"
      onSubmit={handleSubmit}
      secondaryAction={
        <RouterLink className="button-link" href={detailHref}>
          Cancel
        </RouterLink>
      }
    />
  );
}

export function LinkLoadError({ notFound }: { notFound: boolean }) {
  return (
    <div className="page-empty">
      <p role="alert">{notFound ? 'This link doesn’t exist.' : 'Couldn’t load this link.'}</p>
      <RouterLink className="button-link" href="/app/links">
        Back to links
      </RouterLink>
    </div>
  );
}
