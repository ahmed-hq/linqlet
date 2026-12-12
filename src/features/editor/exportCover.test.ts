import { describe, expect, it, vi } from 'vitest';
import { exportCover } from './exportCover';

function blobOfSize(bytes: number): Blob {
  return new Blob([new Uint8Array(bytes)]);
}

describe('exportCover', () => {
  it('returns the PNG render when it is already under the target size', async () => {
    const render = vi.fn().mockResolvedValue(blobOfSize(500_000));

    const blob = await exportCover({ render, waitForFonts: vi.fn().mockResolvedValue(undefined) });

    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith('png');
    expect(blob.size).toBe(500_000);
  });

  it('falls back to jpeg at decreasing quality until the result is under the target', async () => {
    const render = vi
      .fn()
      .mockResolvedValueOnce(blobOfSize(2_000_000)) // png
      .mockResolvedValueOnce(blobOfSize(1_500_000)) // jpeg q1
      .mockResolvedValueOnce(blobOfSize(700_000)); // jpeg q2

    const blob = await exportCover({ render, waitForFonts: vi.fn().mockResolvedValue(undefined) });

    expect(render).toHaveBeenCalledTimes(3);
    expect(render.mock.calls[0]).toEqual(['png']);
    expect(render.mock.calls[1]?.[0]).toBe('jpeg');
    expect(render.mock.calls[2]?.[0]).toBe('jpeg');
    expect(blob.size).toBe(700_000);
  });

  it('throws if even the smallest encode stays over the hard cap', async () => {
    const render = vi.fn().mockResolvedValue(blobOfSize(6_000_000));

    await expect(
      exportCover({ render, waitForFonts: vi.fn().mockResolvedValue(undefined) }),
    ).rejects.toThrow(/too large/i);
  });

  it('waits for fonts to finish loading before rendering anything', async () => {
    const order: string[] = [];
    const waitForFonts = vi.fn().mockImplementation(async () => {
      order.push('fonts');
    });
    const render = vi.fn().mockImplementation(async () => {
      order.push('render');
      return blobOfSize(100);
    });

    await exportCover({ render, waitForFonts });

    expect(order).toEqual(['fonts', 'render']);
  });
});
