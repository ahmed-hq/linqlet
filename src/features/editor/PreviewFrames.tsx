import type { ReactNode } from 'react';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH } from '../templates/constants';

const PLATFORMS = ['X post', 'X DM', 'iMessage', 'LinkedIn', 'Slack'] as const;
const FRAME_WIDTH = 280;
const SCALE = FRAME_WIDTH / ARTBOARD_WIDTH;

interface PreviewFramesProps {
  domain: string;
  renderCover: () => ReactNode;
}

/** Approximate, labelled mockups — not real screenshots of each platform. */
export function PreviewFrames({ domain, renderCover }: PreviewFramesProps) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
      {PLATFORMS.map((platform) => (
        <figure key={platform} style={{ margin: 0 }}>
          <figcaption>
            {platform} <span>preview</span>
          </figcaption>
          <div style={{ width: FRAME_WIDTH, height: ARTBOARD_HEIGHT * SCALE, overflow: 'hidden' }}>
            <div
              style={{
                width: ARTBOARD_WIDTH,
                height: ARTBOARD_HEIGHT,
                transform: `scale(${SCALE})`,
                transformOrigin: 'top left',
              }}
            >
              {renderCover()}
            </div>
          </div>
          <span>{domain}</span>
        </figure>
      ))}
    </div>
  );
}
