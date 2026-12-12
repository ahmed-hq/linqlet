import { computeCropRect } from './cropMath';

interface CropImageOptions {
  aspect: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  outputWidth: number;
  outputHeight: number;
}

/**
 * Canvas is the only part of cropping jsdom can't run, so it's isolated
 * here behind `computeCropRect` (the testable math) — tests mock just this
 * drawImage/toDataURL boundary.
 */
export function cropImageToDataUrl(image: HTMLImageElement, options: CropImageOptions): string {
  const rect = computeCropRect({
    naturalWidth: image.naturalWidth,
    naturalHeight: image.naturalHeight,
    aspect: options.aspect,
    zoom: options.zoom,
    offsetX: options.offsetX,
    offsetY: options.offsetY,
  });

  const canvas = document.createElement('canvas');
  canvas.width = options.outputWidth;
  canvas.height = options.outputHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  ctx.drawImage(
    image,
    rect.sx,
    rect.sy,
    rect.sWidth,
    rect.sHeight,
    0,
    0,
    options.outputWidth,
    options.outputHeight,
  );

  return canvas.toDataURL('image/png');
}
