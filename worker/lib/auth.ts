import { betterAuth } from 'better-auth';
import { emailOTP } from 'better-auth/plugins';
import type { Env } from './env';
import { sendEmail } from './email';

/**
 * Better Auth on D1. Built per request because bindings and the public origin
 * are only known per request on Workers. Sign-in methods:
 * - Google OAuth, when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set.
 * - Email one-time code (always on). Codes go out via `sendEmail`.
 *
 * The schema lives in `migrations/0002_auth.sql`. Changing the options below
 * in a way that adds tables or fields means a new migration.
 */
export function createAuth(env: Env, origin: string, waitUntil?: (p: Promise<unknown>) => void) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : undefined;

  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: origin,
    basePath: '/api/auth',
    trustedOrigins: [origin],
    socialProviders: google,
    user: {
      additionalFields: {
        deletedAt: { type: 'date', required: false, input: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          // A soft-deleted account can't sign back in, by any method.
          before: async (session) => {
            const row = await env.DB.prepare('SELECT "deletedAt" FROM "user" WHERE id = ?')
              .bind(session.userId)
              .first<{ deletedAt: string | null }>();
            if (row?.deletedAt) return false;
            return { data: session };
          },
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        async sendVerificationOTP({ email, otp }) {
          // Not awaited (Better Auth's advice, against timing attacks); kept
          // alive past the response with waitUntil.
          const sending = sendEmail(env, {
            to: email,
            subject: `${otp} is your Linqlet code`,
            text: `Your Linqlet sign-in code is ${otp}. It expires in 10 minutes. If you didn't ask for it, ignore this email.`,
          });
          if (waitUntil) waitUntil(sending);
          else await sending;
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** The public origin, forced to https outside localhost (cookies are `Secure`). */
export function publicOrigin(url: string): string {
  const u = new URL(url);
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  return local ? u.origin : u.origin.replace(/^http:/, 'https:');
}
