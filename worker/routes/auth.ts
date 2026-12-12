import { Hono } from 'hono';
import type { AppBindings } from '../lib/env';
import { authFor } from '../lib/session';

export const auth = new Hono<AppBindings>();

// Better Auth owns everything under /api/auth/* (sign-in, callbacks, OTP,
// sign-out, get-session).
auth.on(['GET', 'POST'], '/auth/*', (c) => authFor(c).handler(c.req.raw));

/** The signed-in user (or null) plus which sign-in methods are configured. */
auth.get('/me', async (c) => {
  const userId = c.get('userId');
  const user = userId
    ? await c.env.DB.prepare('SELECT id, name, email, image FROM "user" WHERE id = ?')
        .bind(userId)
        .first<{ id: string; name: string; email: string; image: string | null }>()
    : null;
  return c.json({
    user,
    providers: {
      google: Boolean(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET),
      emailOtp: true,
    },
  });
});

/**
 * Delete account: soft-deletes the user (so their links keep an owner for
 * abuse review), signs them out everywhere, and disables every link they own.
 */
auth.delete('/account', async (c) => {
  const userId = c.get('userId');
  if (!userId) return c.json({ error: 'unauthorized' }, 401);
  const now = new Date().toISOString();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE "user" SET "deletedAt" = ?, "updatedAt" = ? WHERE id = ?').bind(
      now,
      now,
      userId,
    ),
    c.env.DB.prepare('DELETE FROM "session" WHERE "userId" = ?').bind(userId),
    c.env.DB.prepare(
      `UPDATE links SET status = 'disabled', updated_at = ? WHERE user_id = ? AND status = 'active'`,
    ).bind(now, userId),
  ]);
  return c.json({ ok: true });
});
