import type { Env } from './env';

/** Emails in the comma-separated `ADMIN_EMAILS` var, lowercased. */
export function adminEmails(env: Env): string[] {
  return (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(env: Env, email: string): boolean {
  return adminEmails(env).includes(email.toLowerCase());
}
