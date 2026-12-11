import { domToBlob } from 'modern-screenshot';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH } from '../templates/constants';
import type { RenderFormat } from './exportCover';

/**
 * Builds the `render` function `exportCover` needs, bound to a specific
 * artboard DOM node. The fixed width/height override whatever CSS scaling
 * the on-screen preview applies, so the export is always a crisp 1200x630
 * regardless of how small the editor shows it.
 */
export function renderArtboardToBlob(node: HTMLElement) {
  return async (format: RenderFormat, quality?: number): Promise<Blob> => {
    const blob = await domToBlob(node, {
      width: ARTBOARD_WIDTH,
      height: ARTBOARD_HEIGHT,
      type: format === 'png' ? 'image/png' : 'image/jpeg',
      quality,
    });

    if (!blob) {
      throw new Error('Failed to render the cover artboard to an image.');
    }

    return blob;
  };
}
