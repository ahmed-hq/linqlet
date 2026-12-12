import { useRef, useState } from 'react';
import { Artboard } from './Artboard';
import { downloadBlob } from './download';
import { exportCover } from './exportCover';
import { ImageCropper } from './ImageCropper';
import { PhotoDropzone } from './PhotoDropzone';
import { PreviewFrames } from './PreviewFrames';
import { renderArtboardToBlob } from './renderArtboardToBlob';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH } from '../templates/constants';
import { PlainUpload } from '../templates/PlainUpload';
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

const ARTBOARD_DISPLAY_WIDTH = 480;
const DEFAULT_DOMAIN = 'linqlet.com';

export interface EditorProps {
  /** The destination badge text (CLAUDE.md §3), e.g. `cal.com/ahmed`. Not editable: it can't lie. */
  destinationLabel?: string;
  /** The domain shown under the platform previews. */
  domain?: string;
  /**
   * Receives the exported cover instead of downloading it — the create flow
   * uploads it, along with the design that made it, so the cover can be
   * edited later. Throwing shows the message under the button.
   */
  onSubmit?: (cover: Blob, design: SavedDesign) => Promise<void>;
  submitLabel?: string;
  /** The button label while `onSubmit` runs. */
  busyLabel?: string;
  /** Reopens a saved cover (LNK-10): its photo and badge setting replace the empty state. */
  initialDesign?: SavedDesign | null;
  /**
   * An existing cover with no photo to reopen (made with an old template). It is
   * shown until the user picks a photo to replace it.
   */
  currentCoverUrl?: string;
}

export function Editor({
  destinationLabel = 'yourdomain.com/destination',
  domain = DEFAULT_DOMAIN,
  onSubmit,
  submitLabel = 'Export PNG',
  busyLabel = 'Creating…',
  initialDesign,
  currentCoverUrl,
}: EditorProps = {}) {
  const [restored] = useState(() => restoreDesign(initialDesign));
  const [imageUrl, setImageUrl] = useState<string | null>(restored?.imageUrl ?? null);
  const [badgeVisible, setBadgeVisible] = useState(restored?.badgeVisible ?? true);
  const [rawSrc, setRawSrc] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const artboardRef = useRef<HTMLDivElement>(null);

  const fields: PlainUploadFields | null = imageUrl
    ? { imageUrl, destination: { label: destinationLabel, visible: badgeVisible } }
    : null;

  function pickFile(file: File) {
    setRawSrc(URL.createObjectURL(file));
  }

  function closeCropper() {
    if (rawSrc) URL.revokeObjectURL(rawSrc);
    setRawSrc(null);
  }

  async function handleExport() {
    if (!artboardRef.current || !fields) return;
    setIsExporting(true);
    setExportError(null);
    try {
      const blob = await exportCover({ render: renderArtboardToBlob(artboardRef.current) });
      if (onSubmit) {
        await onSubmit(blob, {
          templateId: PHOTO_DESIGN_ID,
          fields: { imageUrl: fields.imageUrl, destination: fields.destination },
        });
      } else downloadBlob(blob, 'cover.png');
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  }

  if (rawSrc) {
    return (
      <div className="editor">
        <ImageCropper
          src={rawSrc}
          aspect={ARTBOARD_WIDTH / ARTBOARD_HEIGHT}
          outputWidth={ARTBOARD_WIDTH}
          outputHeight={ARTBOARD_HEIGHT}
          onCropped={(dataUrl) => {
            closeCropper();
            setImageUrl(dataUrl);
          }}
          onCancel={closeCropper}
        />
      </div>
    );
  }

  if (!fields) {
    return (
      <div className="editor">
        {currentCoverUrl && (
          <figure className="current-cover">
            <img src={currentCoverUrl} alt="Current cover" width={ARTBOARD_DISPLAY_WIDTH} />
            <figcaption className="muted small">Choose a photo to replace this cover.</figcaption>
          </figure>
        )}
        <PhotoDropzone onFile={pickFile} />
      </div>
    );
  }

  return (
    <div className="editor">
      <div className="editor-canvas">
        <Artboard displayWidth={ARTBOARD_DISPLAY_WIDTH} ref={artboardRef}>
          <PlainUpload fields={fields} />
        </Artboard>
        <div className="editor-actions">
          <PhotoDropzone compact onFile={pickFile} />
          <label className="check">
            <input
              type="checkbox"
              checked={badgeVisible}
              onChange={(event) => setBadgeVisible(event.target.checked)}
            />
            Show where the link goes ({destinationLabel})
          </label>
        </div>
        <button type="button" className="primary" onClick={handleExport} disabled={isExporting}>
          {isExporting && onSubmit ? busyLabel : submitLabel}
        </button>
        {exportError && (
          <p role="alert" className="error">
            {exportError}
          </p>
        )}
      </div>

      <PreviewFrames domain={domain} renderCover={() => <PlainUpload fields={fields} />} />
    </div>
  );
}
