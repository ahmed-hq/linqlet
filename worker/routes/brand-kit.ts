import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import type { AppBindings } from '../lib/env';
import { getBrandKit, saveBrandKit, type BrandKit } from '../lib/brand-kit';
import { getCover, isOwnCoverKey, putCover } from '../lib/covers';

/**
 * LNK-8 brand kit API. Images are uploaded through `POST /api/covers` first;
 * the kit stores the returned keys. `GET /api/brand-kit/image/:kind` serves
 * them back to the signed-in owner for the editor.
 */
export const brandKit = new Hono<AppBindings>();

const requireUserId = async (c: Context<AppBindings>, next: () => Promise<void>) => {
  if (!c.get('userId')) return c.json({ error: 'unauthorized' }, 401);
  await next();
};
brandKit.use('/brand-kit', requireUserId);
brandKit.use('/brand-kit/*', requireUserId);

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const brandKitSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    handle: z
      .string()
      .trim()
      .transform((value) => value.replace(/^@/, ''))
      .pipe(z.string().regex(/^[A-Za-z0-9_]{0,15}$/))
      .nullish()
      .transform((value) => value || null),
    headline: nullableText(120),
    avatarKey: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
    logoKey: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    theme: z.enum(['light', 'dark']),
    /** Copy the sign-in profile photo (e.g. Google) into the kit as the avatar. */
    avatarFromProfile: z.boolean().optional(),
  })
  .strict();

const PROFILE_IMAGE_HOSTS = ['googleusercontent.com'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function imageUrl(kind: 'avatar' | 'logo', key: string | null): string | null {
  // The key's uuid doubles as a cache-buster: a new upload is a new URL.
  return key ? `/api/brand-kit/image/${kind}?v=${key.split('/').pop()}` : null;
}

function serialize(kit: BrandKit) {
  return {
    ...kit,
    avatarUrl: imageUrl('avatar', kit.avatarKey),
    logoUrl: imageUrl('logo', kit.logoKey),
  };
}

async function profileOf(c: Context<AppBindings>) {
  return c.env.DB.prepare('SELECT name, image FROM "user" WHERE id = ?')
    .bind(c.get('userId')!)
    .first<{ name: string; image: string | null }>();
}

/**
 * Copies the sign-in profile photo into KV so covers don't hot-link Google
 * (cross-origin images can't be exported from the browser canvas). Only
 * fetches from known profile-photo hosts.
 */
async function importProfileImage(c: Context<AppBindings>): Promise<string | null> {
  const profile = await profileOf(c);
  if (!profile?.image) return null;
  let url: URL;
  try {
    url = new URL(profile.image);
  } catch {
    return null;
  }
  const allowed = PROFILE_IMAGE_HOSTS.some(
    (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
  );
  if (url.protocol !== 'https:' || !allowed) return null;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const contentType = res.headers.get('content-type')?.split(';')[0] ?? '';
    if (!res.ok || !contentType.startsWith('image/')) return null;
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_IMAGE_BYTES) return null;
    const key = `covers/${c.get('userId')}/${crypto.randomUUID()}`;
    await putCover(c.env, key, body, contentType);
    return key;
  } catch {
    return null;
  }
}

brandKit.get('/brand-kit', async (c) => {
  const kit = await getBrandKit(c.env, c.get('userId')!);
  const profile = await profileOf(c);
  return c.json({
    kit: kit ? serialize(kit) : null,
    // What the first-run setup prefills from (the Google profile, when there is one).
    profile: { name: profile?.name ?? '', image: profile?.image ?? null },
  });
});

brandKit.put('/brand-kit', async (c) => {
  const parsed = brandKitSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const { avatarFromProfile, ...data } = parsed.data;
  const userId = c.get('userId')!;

  for (const key of [data.avatarKey, data.logoKey]) {
    if (key !== null && !isOwnCoverKey(userId, key)) {
      return c.json({ error: 'invalid_image_key' }, 400);
    }
  }

  let avatarKey = data.avatarKey;
  if (!avatarKey && avatarFromProfile) avatarKey = await importProfileImage(c);

  const kit = await saveBrandKit(c.env, userId, { ...data, avatarKey });
  return c.json({ kit: serialize(kit) });
});

brandKit.get('/brand-kit/image/:kind{avatar|logo}', async (c) => {
  const kit = await getBrandKit(c.env, c.get('userId')!);
  const key = c.req.param('kind') === 'avatar' ? kit?.avatarKey : kit?.logoKey;
  if (!key) return c.json({ error: 'not_found' }, 404);
  const image = await getCover(c.env, key);
  if (!image) return c.json({ error: 'not_found' }, 404);
  return new Response(image.body, {
    headers: {
      'content-type': image.contentType,
      // Private: tied to the session. The `?v=` in the URL changes per upload.
      'Cache-Control': 'private, max-age=86400',
    },
  });
});
