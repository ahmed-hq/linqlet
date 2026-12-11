import { forwardRef, type ReactNode } from 'react';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH } from '../templates/constants';

interface ArtboardProps {
  displayWidth: number;
  children: ReactNode;
}

/**
 * Scales the real 1200x630 artboard down to fit the editor's screen space
 * via CSS transform, so the DOM node export reads from is always full-size
 * and never affected by how small the preview is shown.
 */
export const Artboard = forwardRef<HTMLDivElement, ArtboardProps>(function Artboard(
  { displayWidth, children },
  ref,
) {
  const scale = displayWidth / ARTBOARD_WIDTH;

  return (
    <div
      data-testid="artboard-viewport"
      style={{ width: displayWidth, height: ARTBOARD_HEIGHT * scale, overflow: 'hidden' }}
    >
      <div
        style={{
          width: ARTBOARD_WIDTH,
          height: ARTBOARD_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {/* No transform here: export reads this node at full fidelity,
            unaffected by the display scale applied above it. */}
        <div ref={ref} style={{ width: ARTBOARD_WIDTH, height: ARTBOARD_HEIGHT }}>
          {children}
        </div>
      </div>
    </div>
  );
});
