import { describe, expect, it } from 'vitest';
import { computeCropRect } from './cropMath';

describe('computeCropRect', () => {
  it('crops the full square image when the target aspect matches it', () => {
    const rect = computeCropRect({
      naturalWidth: 400,
      naturalHeight: 400,
      aspect: 1,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });

    expect(rect).toEqual({ sx: 0, sy: 0, sWidth: 400, sHeight: 400 });
  });

  it('constrains by height and centers horizontally for a wide image cropped to square', () => {
    const rect = computeCropRect({
      naturalWidth: 800,
      naturalHeight: 400,
      aspect: 1,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });

    expect(rect).toEqual({ sx: 200, sy: 0, sWidth: 400, sHeight: 400 });
  });

  it('shrinks the crop box as zoom increases', () => {
    const rect = computeCropRect({
      naturalWidth: 800,
      naturalHeight: 400,
      aspect: 1,
      zoom: 2,
      offsetX: 0,
      offsetY: 0,
    });

    expect(rect).toEqual({ sx: 300, sy: 100, sWidth: 200, sHeight: 200 });
  });

  it('pans the crop box toward the offset without leaving the image bounds', () => {
    const rect = computeCropRect({
      naturalWidth: 800,
      naturalHeight: 400,
      aspect: 1,
      zoom: 1,
      offsetX: 1,
      offsetY: 0,
    });

    expect(rect).toEqual({ sx: 400, sy: 0, sWidth: 400, sHeight: 400 });
  });

  it('clamps zoom and offset to sane ranges instead of producing an out-of-bounds crop', () => {
    const rect = computeCropRect({
      naturalWidth: 800,
      naturalHeight: 400,
      aspect: 1,
      zoom: 100,
      offsetX: 5,
      offsetY: -5,
    });

    expect(rect.sx).toBeGreaterThanOrEqual(0);
    expect(rect.sy).toBeGreaterThanOrEqual(0);
    expect(rect.sx + rect.sWidth).toBeLessThanOrEqual(800);
    expect(rect.sy + rect.sHeight).toBeLessThanOrEqual(400);
  });
});
