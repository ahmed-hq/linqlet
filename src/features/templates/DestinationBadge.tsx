import type { DestinationBadge as DestinationBadgeData } from './types';

/**
 * A dark pill with light text, so it reads on any photo (there is no theme
 * to pick: a cover is just a photo).
 */
export function DestinationBadge({ destination }: { destination: DestinationBadgeData }) {
  if (!destination.visible) return null;

  return (
    <span
      style={{
        display: 'inline-flex',
        maxWidth: '100%',
        alignItems: 'center',
        gap: 6,
        padding: '8px 14px',
        borderRadius: 999,
        fontSize: 20,
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        color: '#f5f5f5',
        background: 'rgba(0,0,0,0.6)',
      }}
    >
      {destination.label}
    </span>
  );
}
