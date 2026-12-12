import type { Env } from './env';

export interface Cover {
  body: ReadableStream;
  contentType: string;
}

interface CoverMetadata {
  contentType: string;
}

/**
 * Cover byte storage, isolated so the KV-vs-R2 choice lives in one place.
 * KV has no built-in content-type/etag like R2 objects do, so content type
 * rides along as KV metadata and callers fall back to `image/png`.
 */
export async function getCover(env: Env, key: string): Promise<Cover | null> {
  const { value, metadata } = await env.COVERS.getWithMetadata<CoverMetadata>(key, 'stream');
  if (!value) return null;
  return { body: value, contentType: metadata?.contentType ?? 'image/png' };
}

export async function putCover(
  env: Env,
  key: string,
  body: ArrayBuffer,
  contentType: string,
): Promise<void> {
  await env.COVERS.put(key, body, { metadata: { contentType } satisfies CoverMetadata });
}

/**
 * True only for keys this user's own `POST /api/covers` could have produced.
 * Without this check a caller could point a link (or their brand kit) at any
 * KV key, another user's upload or anything else, which then gets served.
 */
export function isOwnCoverKey(userId: string, key: string): boolean {
  return /^covers\/[^/]+\/[0-9a-f-]{36}$/.test(key) && key.startsWith(`covers/${userId}/`);
}

/**
 * The editable design behind a cover (template id + fields JSON, LNK-10), so
 * "edit" can reopen the editor with what the user saved. Keyed by the cover
 * it produced: a duplicated link shares its cover key, so it shares the
 * design too, and an edit uploads a new cover with a new design.
 *
 * Stored in KV, not D1: fields hold cropped images as data URLs, which can
 * run past D1's per-value limit. The Worker treats it as opaque JSON.
 */
export function designKey(coverKey: string): string {
  return `designs/${coverKey.slice('covers/'.length)}`;
}

export async function getDesign(env: Env, coverKey: string): Promise<string | null> {
  return env.COVERS.get(designKey(coverKey), 'text');
}

export async function putDesign(env: Env, coverKey: string, json: string): Promise<void> {
  await env.COVERS.put(designKey(coverKey), json);
}
