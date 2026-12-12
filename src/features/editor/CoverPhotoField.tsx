import { ImageCropper } from './ImageCropper';
import { PhotoDropzone } from './PhotoDropzone';
import type { Cover } from './useCover';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH } from '../templates/constants';

interface CoverPhotoFieldProps {
  cover: Cover;
  destinationLabel: string;
  /** The link already has a cover with no photo to reopen (an old template cover). */
  hasOldCover?: boolean;
}

/**
 * The cover's form control: pick a photo, crop it, then change it or hide the
 * destination badge. What it looks like is shown by `CardPreview`.
 */
export function CoverPhotoField({ cover, destinationLabel, hasOldCover }: CoverPhotoFieldProps) {
  if (cover.rawSrc) {
    return (
      <div className="cover-field">
        <ImageCropper
          src={cover.rawSrc}
          aspect={ARTBOARD_WIDTH / ARTBOARD_HEIGHT}
          outputWidth={ARTBOARD_WIDTH}
          outputHeight={ARTBOARD_HEIGHT}
          onCropped={cover.acceptCrop}
          onCancel={cover.cancelCrop}
        />
      </div>
    );
  }

  if (!cover.fields) {
    return (
      <div className="cover-field">
        {hasOldCover && <p className="muted small">Choose a photo to replace this cover.</p>}
        <PhotoDropzone onFile={cover.pickFile} />
      </div>
    );
  }

  return (
    <div className="cover-field cover-field-row">
      <PhotoDropzone compact onFile={cover.pickFile} />
      <label className="check">
        <input
          type="checkbox"
          checked={cover.badgeVisible}
          onChange={(event) => cover.setBadgeVisible(event.target.checked)}
        />
        Show where the link goes ({destinationLabel})
      </label>
    </div>
  );
}
