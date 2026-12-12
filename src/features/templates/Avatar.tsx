import type { Theme } from './types';

interface AvatarProps {
  src: string | null;
  name: string;
  size: number;
  theme: Theme;
}

function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function Avatar({ src, name, size, theme }: AvatarProps) {
  const dark = theme === 'dark';
  const style = {
    width: size,
    height: size,
    borderRadius: '50%',
    objectFit: 'cover' as const,
    flexShrink: 0,
  };

  if (src) {
    return <img src={src} alt={name} style={style} />;
  }

  return (
    <div
      role="img"
      aria-label={name}
      style={{
        ...style,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.4,
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        color: dark ? '#f5f5f5' : '#1a1a1a',
        background: dark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)',
      }}
    >
      {initialsFor(name)}
    </div>
  );
}
