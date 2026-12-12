import { ArtboardFrame } from './ArtboardFrame';
import { Avatar } from './Avatar';
import { DestinationBadge } from './DestinationBadge';
import type { ProposalFields } from './types';

export function Proposal({ fields }: { fields: ProposalFields }) {
  const { accentColor, theme, destination, avatarUrl, title, subtitle, name } = fields;
  const dark = theme === 'dark';

  return (
    <ArtboardFrame accentColor={accentColor} theme={theme} logo={fields.logo}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 52,
            fontWeight: 700,
            color: dark ? '#fafafa' : '#111111',
          }}
        >
          {title}
        </h1>
        <p style={{ margin: 0, fontSize: 26, color: accentColor }}>{subtitle}</p>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <Avatar src={avatarUrl} name={name} size={56} theme={theme} />
        <span
          style={{
            fontSize: 22,
            color: dark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.75)',
          }}
        >
          {name}
        </span>
        <DestinationBadge destination={destination} theme={theme} />
      </div>
    </ArtboardFrame>
  );
}
