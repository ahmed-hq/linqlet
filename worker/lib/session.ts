import type { Context, MiddlewareHandler } from 'hono';
import type { AppBindings } from './env';
import { createAuth, publicOrigin } from './auth';

/** `ctx.waitUntil` when there is a real execution context (not in `app.request()` tests). */
export function waitUntilOf(c: Context<AppBindings>): ((p: Promise<unknown>) => void) | undefined {
  try {
    const ctx = c.executionCtx;
    return (p) => ctx.waitUntil(p);
  } catch {
    return undefined;
  }
}

export function authFor(c: Context<AppBindings>) {
  return createAuth(c.env, publicOrigin(c.req.url), waitUntilOf(c));
}

/**
 * Sets `userId` from the Better Auth session cookie, when there is a valid
 * session for an account that isn't soft-deleted. Never rejects on its own —
 * routes that need a user check `userId` (see `requireUserId` in links.ts).
 * Skips the D1 lookup entirely when no session cookie is present.
 */
export const loadUser: MiddlewareHandler<AppBindings> = async (c, next) => {
  const cookie = c.req.header('cookie') ?? '';
  if (!c.req.path.startsWith('/api/auth/') && cookie.includes('better-auth.session_token')) {
    const session = await authFor(c).api.getSession({ headers: c.req.raw.headers });
    if (session && !session.user.deletedAt) c.set('userId', session.user.id);
  }
  await next();
};
