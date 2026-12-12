import type { Env } from './env';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends transactional email through Resend's HTTP API (plain `fetch`, no SDK).
 * Without `RESEND_API_KEY` it logs the message instead, so local dev and a
 * not-yet-configured deploy still work: read the code from the console or
 * `wrangler tail`.
 */
export async function sendEmail(env: Env, email: Email): Promise<void> {
  if (!env.RESEND_API_KEY) {
    console.warn(`[email] RESEND_API_KEY unset — not sending. To: ${email.to} | ${email.text}`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM ?? 'Linqlet <onboarding@resend.dev>',
      to: [email.to],
      subject: email.subject,
      text: email.text,
    }),
  });
  if (!res.ok) {
    console.error(`[email] Resend ${res.status}: ${await res.text()}`);
  }
}
