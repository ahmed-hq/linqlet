export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

interface CropInput {
  naturalWidth: number;
  naturalHeight: number;
  /** width / height of the desired crop, e.g. 1 for an avatar, 1200/630 for a cover. */
  aspect: number;
  /** 1 = the largest crop that fits the image; higher values crop in tighter. */
  zoom: number;
  /** -1..1, how far the crop box is panned from centered, horizontally/vertically. */
  offsetX: number;
  offsetY: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Pure source-rectangle math for cropping an image to a fixed aspect ratio.
 * Kept separate from the canvas it feeds because jsdom can't rasterize —
 * this is the part of the crop tool that unit tests can actually verify.
 */
export function computeCropRect({
  naturalWidth,
  naturalHeight,
  aspect,
  zoom,
  offsetX,
  offsetY,
}: CropInput): CropRect {
  const imageAspect = naturalWidth / naturalHeight;

  const baseWidth = aspect <= imageAspect ? naturalHeight * aspect : naturalWidth;
  const baseHeight = aspect <= imageAspect ? naturalHeight : naturalWidth / aspect;

  const clampedZoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const boxWidth = baseWidth / clampedZoom;
  const boxHeight = baseHeight / clampedZoom;

  const maxOffsetX = (naturalWidth - boxWidth) / 2;
  const maxOffsetY = (naturalHeight - boxHeight) / 2;

  const centerX = naturalWidth / 2 + clamp(offsetX, -1, 1) * maxOffsetX;
  const centerY = naturalHeight / 2 + clamp(offsetY, -1, 1) * maxOffsetY;

  return {
    sx: centerX - boxWidth / 2,
    sy: centerY - boxHeight / 2,
    sWidth: boxWidth,
    sHeight: boxHeight,
  };
}
