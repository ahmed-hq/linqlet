import { Hono } from 'hono';
import type { AppBindings } from '../lib/env';
import { authFor } from '../lib/session';
import { disableAccount } from '../lib/safety';
import { isAdminEmail } from '../lib/admin';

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
    isAdmin: Boolean(user && isAdminEmail(c.env, user.email)),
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
  await disableAccount(c.env, userId, 'account', 'Account deleted by its owner');
  return c.json({ ok: true });
});
