import { ArtboardFrame } from './ArtboardFrame';
import { Avatar } from './Avatar';
import { DestinationBadge } from './DestinationBadge';
import type { IntroFields } from './types';

export function Intro({ fields }: { fields: IntroFields }) {
  const { accentColor, theme, destination, avatarUrl, name, offer } = fields;
  const dark = theme === 'dark';

  return (
    <ArtboardFrame accentColor={accentColor} theme={theme} logo={fields.logo}>
      <Avatar src={avatarUrl} name={name} size={160} theme={theme} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 56,
            fontWeight: 700,
            color: dark ? '#fafafa' : '#111111',
          }}
        >
          {name}
        </h1>
        <p style={{ margin: 0, fontSize: 28, color: accentColor }}>{offer}</p>
        <DestinationBadge destination={destination} theme={theme} />
      </div>
    </ArtboardFrame>
  );
}
