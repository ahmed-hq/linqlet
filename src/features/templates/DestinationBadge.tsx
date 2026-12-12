import type { DestinationBadge as DestinationBadgeData, Theme } from './types';

interface DestinationBadgeProps {
  destination: DestinationBadgeData;
  theme: Theme;
}

export function DestinationBadge({ destination, theme }: DestinationBadgeProps) {
  if (!destination.visible) return null;

  const dark = theme === 'dark';

  return (
    <span
      style={{
        display: 'inline-flex',
        // Hug the text: inside a template's flex column the default
        // `align-self: stretch` would turn the pill into a full-width bar.
        alignSelf: 'flex-start',
        maxWidth: '100%',
        alignItems: 'center',
        gap: 6,
        padding: '8px 14px',
        borderRadius: 999,
        fontSize: 20,
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        color: dark ? '#f5f5f5' : '#1a1a1a',
        background: dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
      }}
    >
      {destination.label}
    </span>
  );
}
