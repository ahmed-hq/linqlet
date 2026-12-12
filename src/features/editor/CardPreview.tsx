import { useLayoutEffect, useRef, useState } from 'react';
import { Artboard } from './Artboard';
import type { Cover } from './useCover';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH } from '../templates/constants';
import { PlainUpload } from '../templates/PlainUpload';
import type { PlainUploadFields } from '../templates/types';

const DEFAULT_WIDTH = 420;
const THUMB_WIDTH = 120;

interface CardPreviewProps {
  cover: Cover;
  title: string;
  description: string;
  /** The domain platforms show under the card, e.g. `linqlet.com`. */
  domain: string;
  /** An existing cover image to show until a photo is chosen. */
  currentCoverUrl?: string;
}

/** Tracks an element's width so the 1200×630 artboard can scale to fit. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * The live card, as the person you send it to will see it. The X card is
 * cover-only; Slack, iMessage and LinkedIn add the title and description.
 * Approximate mockups, not screenshots. The X card holds the full-size
 * artboard the cover is exported from.
 */
export function CardPreview({
  cover,
  title,
  description,
  domain,
  currentCoverUrl,
}: CardPreviewProps) {
  const [measure, width] = useWidth();
  const { fields, artboardRef } = cover;

  return (
    <div className="card-preview" aria-label="Card preview">
      <figure className="preview-frame">
        <figcaption className="muted small">X post or DM</figcaption>
        <div ref={measure} className="preview-x">
          {fields ? (
            <Artboard displayWidth={width} ref={artboardRef}>
              <PlainUpload fields={fields} />
            </Artboard>
          ) : currentCoverUrl ? (
            <img className="preview-image" src={currentCoverUrl} alt="Current cover" />
          ) : (
            <div className="preview-empty muted small">Your cover photo shows here</div>
          )}
          <span className="preview-domain">From {domain}</span>
        </div>
      </figure>

      <figure className="preview-frame">
        <figcaption className="muted small">Slack, iMessage, LinkedIn</figcaption>
        <div className="preview-unfurl">
          <div className="preview-unfurl-text">
            <span className="muted small">{domain}</span>
            <strong className={title ? undefined : 'muted'}>{title || 'Title'}</strong>
            <span className="muted small preview-description">{description || 'Description'}</span>
          </div>
          {fields ? (
            <ScaledCover fields={fields} width={THUMB_WIDTH} />
          ) : currentCoverUrl ? (
            <img className="preview-thumb" src={currentCoverUrl} alt="" />
          ) : (
            <div className="preview-thumb preview-empty" aria-hidden="true" />
          )}
        </div>
      </figure>
    </div>
  );
}

function ScaledCover({ fields, width }: { fields: PlainUploadFields; width: number }) {
  const scale = width / ARTBOARD_WIDTH;
  return (
    <div
      className="preview-thumb"
      style={{ width, height: ARTBOARD_HEIGHT * scale }}
      aria-hidden="true"
    >
      <div
        style={{
          width: ARTBOARD_WIDTH,
          height: ARTBOARD_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <PlainUpload fields={fields} />
      </div>
    </div>
  );
}
