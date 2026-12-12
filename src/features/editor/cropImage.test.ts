import { afterEach, describe, expect, it, vi } from 'vitest';
import { cropImageToDataUrl } from './cropImage';

function fakeImage(naturalWidth: number, naturalHeight: number): HTMLImageElement {
  const image = document.createElement('img');
  Object.defineProperty(image, 'naturalWidth', { value: naturalWidth });
  Object.defineProperty(image, 'naturalHeight', { value: naturalHeight });
  return image;
}

describe('cropImageToDataUrl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws the computed crop rect scaled into the requested output size', () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,xyz');

    const image = fakeImage(800, 400);

    const result = cropImageToDataUrl(image, {
      aspect: 1,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      outputWidth: 200,
      outputHeight: 200,
    });

    expect(drawImage).toHaveBeenCalledWith(image, 200, 0, 400, 400, 0, 0, 200, 200);
    expect(result).toBe('data:image/png;base64,xyz');
  });

  it('throws when the canvas has no 2D context available', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const image = fakeImage(800, 400);

    expect(() =>
      cropImageToDataUrl(image, {
        aspect: 1,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        outputWidth: 200,
        outputHeight: 200,
      }),
    ).toThrow(/2D context/i);
  });
});
