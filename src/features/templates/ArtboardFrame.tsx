import type { ReactNode } from 'react';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH, SAFE_AREA_INSET } from './constants';
import type { CoverLogo, Theme } from './types';

interface ArtboardFrameProps {
  accentColor: string;
  theme: Theme;
  logo?: CoverLogo | null;
  children: ReactNode;
}

/**
 * The fixed 1200x630 canvas every template renders into, plus the shared
 * background/safe-area chrome so each template only has to lay out its own
 * content. `data-theme` and the fixed pixel size are read by export and
 * by tests — keep both even if the visuals around them change.
 */
export function ArtboardFrame({ accentColor, theme, logo, children }: ArtboardFrameProps) {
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
      {logo?.visible && (
        <img
          src={logo.url}
          alt=""
          data-testid="cover-logo"
          style={{
            position: 'absolute',
            top: SAFE_AREA_INSET,
            right: SAFE_AREA_INSET,
            height: 56,
            maxWidth: 220,
            objectFit: 'contain',
            zIndex: 1,
          }}
        />
      )}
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
