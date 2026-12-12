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
