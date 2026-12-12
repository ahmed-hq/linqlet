import type { ReactNode } from 'react';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH, SAFE_AREA_INSET } from './constants';
import type { Theme } from './types';

interface ArtboardFrameProps {
  accentColor: string;
  theme: Theme;
  children: ReactNode;
}

/**
 * The fixed 1200x630 canvas every template renders into, plus the shared
 * background/safe-area chrome so each template only has to lay out its own
 * content. `data-theme` and the fixed pixel size are read by export and
 * by tests — keep both even if the visuals around them change.
 */
export function ArtboardFrame({ accentColor, theme, children }: ArtboardFrameProps) {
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
        background: dark ? '#0a0a0a' : '#ffffff',
        fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
      }}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(circle at 85% 20%, ${accentColor}33, transparent 55%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: SAFE_AREA_INSET,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        {children}
      </div>
    </div>
  );
}
