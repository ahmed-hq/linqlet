import { ArtboardFrame } from './ArtboardFrame';
import { Avatar } from './Avatar';
import { DestinationBadge } from './DestinationBadge';
import type { BookACallFields } from './types';

export function BookACall({ fields }: { fields: BookACallFields }) {
  const { accentColor, theme, destination, avatarUrl, name, duration, context } = fields;
  const dark = theme === 'dark';

  return (
    <ArtboardFrame accentColor={accentColor} theme={theme} logo={fields.logo}>
      <Avatar src={avatarUrl} name={name} size={140} theme={theme} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 56,
            fontWeight: 700,
            color: dark ? '#fafafa' : '#111111',
          }}
        >
          Book a call
        </h1>
        <p style={{ margin: 0, fontSize: 26, color: accentColor }}>
          {duration} · {context}
        </p>
        <DestinationBadge destination={destination} theme={theme} />
      </div>
    </ArtboardFrame>
  );
}
