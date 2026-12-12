import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { exportCover } from './exportCover';
import { renderArtboardToBlob } from './renderArtboardToBlob';
import type { PlainUploadFields } from '../templates/types';

/**
 * What the editor saves alongside a cover so it can be reopened later
 * (LNK-10). Covers made before LNK-17 may name another template; only
 * `plain-upload` designs reopen.
 */
export interface SavedDesign {
  templateId: string;
  fields: Record<string, unknown>;
}

const PHOTO_DESIGN_ID = 'plain-upload';

/** The photo and badge setting out of a saved design, or nothing if it isn't one we can reopen. */
function restoreDesign(
  design: SavedDesign | null | undefined,
): { imageUrl: string; badgeVisible: boolean } | null {
  if (design?.templateId !== PHOTO_DESIGN_ID) return null;
  const { imageUrl, destination } = design.fields;
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith('data:image/')) return null;
  const visible = (destination as { visible?: unknown } | undefined)?.visible;
  return { imageUrl, badgeVisible: visible !== false };
}

export interface CoverOptions {
  /** The destination badge text (CLAUDE.md §3), e.g. `cal.com/ahmed`. Not editable: it can't lie. */
  destinationLabel: string;
  /** Reopens a saved cover (LNK-10): its photo and badge setting replace the empty state. */
  initialDesign?: SavedDesign | null;
}

export interface Cover {
  /** What the cover renders, or null until a photo is chosen. */
  fields: PlainUploadFields | null;
  /** A picked file waiting to be cropped. */
  rawSrc: string | null;
  badgeVisible: boolean;
  /** True once the photo or badge differs from what was reopened (always true for a new cover with a photo). */
  changed: boolean;
  setBadgeVisible: (visible: boolean) => void;
  pickFile: (file: File) => void;
  cancelCrop: () => void;
  acceptCrop: (dataUrl: string) => void;
  /** Attach to the full-size artboard node; export reads from it. */
  artboardRef: RefObject<HTMLDivElement | null>;
  /** Renders the 1200×630 cover (under 5 MB) with the design that made it. */
  exportCover: () => Promise<{ cover: Blob; design: SavedDesign }>;
}

/**
 * The cover's state, separate from where it is shown: the create and edit
 * pages put the photo control in the form and the artboard in the preview.
 */
export function useCover({ destinationLabel, initialDesign }: CoverOptions): Cover {
  const [restored] = useState(() => restoreDesign(initialDesign));
  const [imageUrl, setImageUrl] = useState<string | null>(restored?.imageUrl ?? null);
  const [badgeVisible, setBadgeVisible] = useState(restored?.badgeVisible ?? true);
  const [rawSrc, setRawSrc] = useState<string | null>(null);
  const artboardRef = useRef<HTMLDivElement | null>(null);

  const fields: PlainUploadFields | null = imageUrl
    ? { imageUrl, destination: { label: destinationLabel, visible: badgeVisible } }
    : null;

  const cancelCrop = useCallback(() => {
    setRawSrc((src) => {
      if (src) URL.revokeObjectURL(src);
      return null;
    });
  }, []);

  // Don't leak an object URL when the page closes mid-crop.
  const pending = useRef<string | null>(null);
  useEffect(() => {
    pending.current = rawSrc;
  }, [rawSrc]);
  useEffect(
    () => () => {
      if (pending.current) URL.revokeObjectURL(pending.current);
    },
    [],
  );

  return {
    fields,
    rawSrc,
    badgeVisible,
    changed:
      imageUrl !== null &&
      (imageUrl !== restored?.imageUrl || badgeVisible !== restored.badgeVisible),
    setBadgeVisible,
    pickFile: (file) => setRawSrc(URL.createObjectURL(file)),
    cancelCrop,
    acceptCrop: (dataUrl) => {
      cancelCrop();
      setImageUrl(dataUrl);
    },
    artboardRef,
    async exportCover() {
      if (!fields || !artboardRef.current) throw new Error('Add a cover photo first.');
      const cover = await exportCover({ render: renderArtboardToBlob(artboardRef.current) });
      return {
        cover,
        design: {
          templateId: PHOTO_DESIGN_ID,
          fields: { imageUrl: fields.imageUrl, destination: fields.destination },
        },
      };
    },
  };
}
