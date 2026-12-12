import { createLink, saveCoverDesign, uploadCover } from '@/lib/api';
import { Link as RouterLink } from '@/lib/Link';
import { navigate } from '@/lib/router';
import { LinkForm, type ExportedCover, type LinkFormValues } from './LinkForm';

interface CreateLinkProps {
  /** Onboarding: the user has no links yet, so this is their first. */
  first?: boolean;
}

/**
 * LNK-16: one page to make a link. Onboarding is this same page: making your
 * first link is the setup, there are no forms before it.
 */
export function CreateLink({ first = false }: CreateLinkProps) {
  async function handleSubmit(values: LinkFormValues, exported: ExportedCover | null) {
    if (!exported) throw new Error('Add a cover photo. It is what people see in the DM.');
    const { coverKey } = await uploadCover(exported.cover);
    // So editing the link can reopen this photo. Best effort: a link without a
    // saved design still works, it just asks for a photo when edited.
    await saveCoverDesign(coverKey, exported.design).catch(() => {});
    const link = await createLink({
      destinationUrl: values.destination.href,
      slug: values.slug || undefined,
      title: values.title || undefined,
      description: values.description || undefined,
      coverKey,
    });
    navigate(`/app/links/${encodeURIComponent(link.id)}?notice=created`);
  }

  return (
    <LinkForm
      heading={
        first ? (
          <div className="page-head">
            <h1>Make your first link</h1>
            <p className="muted">
              Paste a Cal, Notion or Figma link, add a photo, and send it in a DM. It shows your
              cover, and a click goes straight to your link.
            </p>
          </div>
        ) : (
          <div className="page-head">
            <h1>New link</h1>
          </div>
        )
      }
      submitLabel="Create link"
      busyLabel="Creating…"
      onSubmit={handleSubmit}
      secondaryAction={
        first ? undefined : (
          <RouterLink className="button-link" href="/app/links">
            Cancel
          </RouterLink>
        )
      }
    />
  );
}
