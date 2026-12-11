import { describe, expect, it, vi } from 'vitest';
import { domToBlob } from 'modern-screenshot';
import { renderArtboardToBlob } from './renderArtboardToBlob';

vi.mock('modern-screenshot', () => ({ domToBlob: vi.fn() }));

describe('renderArtboardToBlob', () => {
  it('rasterizes the node at the fixed artboard size and requested format', async () => {
    const blob = new Blob(['x']);
    vi.mocked(domToBlob).mockResolvedValue(blob);
    const node = document.createElement('div');

    const result = await renderArtboardToBlob(node)('jpeg', 0.6);

    expect(domToBlob).toHaveBeenCalledWith(
      node,
      expect.objectContaining({ width: 1200, height: 630, type: 'image/jpeg', quality: 0.6 }),
    );
    expect(result).toBe(blob);
  });

  it('throws a clear error if rasterizing produces no blob', async () => {
    vi.mocked(domToBlob).mockResolvedValue(undefined as unknown as Blob);
    const node = document.createElement('div');

    await expect(renderArtboardToBlob(node)('png')).rejects.toThrow(/render/i);
  });
});
