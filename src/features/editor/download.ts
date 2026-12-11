/**
 * Saves the exported cover locally. Stands in for `POST /api/covers`
 * (LNK-4, auth-gated behind LNK-5) so the export pipeline is end-to-end
 * testable in the browser before that endpoint exists.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
