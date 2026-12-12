import { EXPORT_MAX_BYTES, EXPORT_TARGET_BYTES } from '../templates/constants';

export type RenderFormat = 'png' | 'jpeg';

export interface ExportCoverOptions {
  /** Renders the artboard to a Blob in the given format. Injected so size-budget
   * logic is testable without a real canvas, which jsdom doesn't support. */
  render: (format: RenderFormat, quality?: number) => Promise<Blob>;
  waitForFonts?: () => Promise<void>;
  targetBytes?: number;
  maxBytes?: number;
}

const JPEG_QUALITY_STEPS = [0.85, 0.65, 0.45];

/**
 * Renders the cover and keeps it under the target size: PNG first (crisp for
 * flat/text covers), then JPEG at decreasing quality for photo-heavy ones.
 * Fonts must finish loading before the first render, or the export can
 * capture a fallback-font frame (CLAUDE.md's "no fallback font flash").
 */
export async function exportCover({
  render,
  waitForFonts = () => document.fonts.ready.then(() => undefined),
  targetBytes = EXPORT_TARGET_BYTES,
  maxBytes = EXPORT_MAX_BYTES,
}: ExportCoverOptions): Promise<Blob> {
  await waitForFonts();

  let best = await render('png');
  if (best.size <= targetBytes) return best;

  for (const quality of JPEG_QUALITY_STEPS) {
    const candidate = await render('jpeg', quality);
    if (candidate.size < best.size) best = candidate;
    if (best.size <= targetBytes) return best;
  }

  if (best.size > maxBytes) {
    throw new Error(`Cover export is too large (${best.size} bytes, max ${maxBytes}).`);
  }

  return best;
}
