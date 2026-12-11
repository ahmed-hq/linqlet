import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { cropImageToDataUrl } from './cropImage';
import { MAX_ZOOM, MIN_ZOOM } from './cropMath';

interface ImageCropperProps {
  src: string;
  aspect: number;
  outputWidth: number;
  outputHeight: number;
  onCropped: (dataUrl: string) => void;
  onCancel: () => void;
}

/** Drag-to-pan, slider-to-zoom crop tool. Canvas work lives in `cropImageToDataUrl`. */
export function ImageCropper({
  src,
  aspect,
  outputWidth,
  outputHeight,
  onCropped,
  onCancel,
}: ImageCropperProps) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragOrigin = useRef<{ x: number; y: number; offset: { x: number; y: number } } | null>(
    null,
  );

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    dragOrigin.current = { x: event.clientX, y: event.clientY, offset };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const origin = dragOrigin.current;
    if (!origin) return;
    setOffset({
      x: Math.min(1, Math.max(-1, origin.offset.x + (origin.x - event.clientX) / 200)),
      y: Math.min(1, Math.max(-1, origin.offset.y + (origin.y - event.clientY) / 200)),
    });
  }

  function handlePointerUp() {
    dragOrigin.current = null;
  }

  function handleUsePhoto() {
    const image = imageRef.current;
    if (!image) return;
    const dataUrl = cropImageToDataUrl(image, {
      aspect,
      zoom,
      offsetX: offset.x,
      offsetY: offset.y,
      outputWidth,
      outputHeight,
    });
    onCropped(dataUrl);
  }

  return (
    <div>
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        style={{
          width: 320,
          aspectRatio: aspect,
          overflow: 'hidden',
          touchAction: 'none',
          cursor: 'grab',
        }}
      >
        <img
          ref={imageRef}
          data-testid="crop-source-image"
          src={src}
          alt=""
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: `scale(${zoom}) translate(${-offset.x * 50}%, ${-offset.y * 50}%)`,
          }}
        />
      </div>
      <label>
        Zoom
        <input
          type="range"
          aria-label="Zoom"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.1}
          value={zoom}
          onChange={(event) => setZoom(Number(event.target.value))}
        />
      </label>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
      <button type="button" onClick={handleUsePhoto}>
        Use photo
      </button>
    </div>
  );
}
