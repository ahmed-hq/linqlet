import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH, SAFE_AREA_INSET } from './constants';
import { DestinationBadge } from './DestinationBadge';
import type { PlainUploadFields } from './types';

/** The whole cover: the photo full-bleed, with the destination badge on top. */
export function PlainUpload({ fields }: { fields: PlainUploadFields }) {
  const { destination, imageUrl } = fields;

  return (
    <div
      data-testid="artboard-frame"
      style={{
        position: 'relative',
        width: ARTBOARD_WIDTH,
        height: ARTBOARD_HEIGHT,
        overflow: 'hidden',
        background: '#0a0a0a',
      }}
    >
      <img
        src={imageUrl}
        alt="Your cover"
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
      <div style={{ position: 'absolute', left: SAFE_AREA_INSET, bottom: SAFE_AREA_INSET }}>
        <DestinationBadge destination={destination} />
      </div>
    </div>
  );
}
