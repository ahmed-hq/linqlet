import { ArtboardFrame } from './ArtboardFrame';
import { DestinationBadge } from './DestinationBadge';
import type { ProductFields } from './types';

export function Product({ fields }: { fields: ProductFields }) {
  const { accentColor, theme, destination, screenshotUrl, productName, tagline } = fields;
  const dark = theme === 'dark';

  return (
    <ArtboardFrame accentColor={accentColor} theme={theme} logo={fields.logo}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 40, flex: 1 }}>
        <div
          style={{
            width: 360,
            height: 'calc(100% - 32px)',
            borderRadius: 16,
            overflow: 'hidden',
            background: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
            flexShrink: 0,
          }}
        >
          {screenshotUrl && (
            <img
              src={screenshotUrl}
              alt={productName}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h1
            style={{
              margin: 0,
              fontSize: 52,
              fontWeight: 700,
              color: dark ? '#fafafa' : '#111111',
            }}
          >
            {productName}
          </h1>
          <p style={{ margin: 0, fontSize: 26, color: accentColor }}>{tagline}</p>
        </div>
      </div>
      <DestinationBadge destination={destination} theme={theme} />
    </ArtboardFrame>
  );
}
