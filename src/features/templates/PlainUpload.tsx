import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH, SAFE_AREA_INSET } from './constants';
import { DestinationBadge } from './DestinationBadge';
import type { PlainUploadFields } from './types';

export function PlainUpload({ fields }: { fields: PlainUploadFields }) {
  const { theme, destination, imageUrl } = fields;
  const dark = theme === 'dark';

  return (
    <div
      data-testid="artboard-frame"
      data-theme={theme}
      style={{
        position: 'relative',
        width: ARTBOARD_WIDTH,
        height: ARTBOARD_HEIGHT,
        overflow: 'hidden',
        background: dark ? '#0a0a0a' : '#f4f4f5',
      }}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt="Uploaded cover"
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 28,
            fontFamily: 'ui-sans-serif, system-ui, sans-serif',
            color: dark ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.4)',
          }}
        >
          Upload an image
        </div>
      )}
      <div style={{ position: 'absolute', left: SAFE_AREA_INSET, bottom: SAFE_AREA_INSET }}>
        <DestinationBadge destination={destination} theme={theme} />
      </div>
    </div>
  );
}
