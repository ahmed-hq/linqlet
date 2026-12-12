import { Hono } from 'hono';
import { z } from 'zod';
import type { AppBindings } from '../lib/env';
import { getLink } from '../lib/db';
import { adminEmails } from '../lib/admin';
import { sendEmail } from '../lib/email';
import { hitRateLimit, rateLimitedBody } from '../lib/safety';
import { waitUntilOf } from '../lib/session';
import {
  REPORT_REASONS,
  renderReportForm,
  renderReportNotFound,
  renderReportThanks,
  type ReportReason,
} from '../lib/report-html';

/** LNK-9: the public `/report/:slug` page. Reports land in D1 for admins. */
export const report = new Hono<AppBindings>();

const reportSchema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(1000).default(''),
  email: z
    .union([z.literal(''), z.string().trim().email().max(200)])
    .optional()
    .transform((value) => value || null),
});

report.get('/report/:slug', async (c) => {
  const slug = c.req.param('slug');
  const link = await getLink(c.env, slug);
  if (!link) return c.html(renderReportNotFound(), 404);
  return c.html(renderReportForm({ slug, destinationUrl: link.destinationUrl }));
});

report.post('/report/:slug', async (c) => {
  const slug = c.req.param('slug');
  const link = await getLink(c.env, slug);
  if (!link) return c.html(renderReportNotFound(), 404);

  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';
  const limit = await hitRateLimit(c.env, 'report', ip);
  if (!limit.ok) {
    c.header('Retry-After', String(limit.retryAfterSeconds));
    const { message } = rateLimitedBody(limit.retryAfterSeconds);
    return c.html(
      renderReportForm({ slug, destinationUrl: link.destinationUrl, error: message }),
      429,
    );
  }

  const form = await c.req.parseBody().catch(() => ({}));
  const parsed = reportSchema.safeParse(form);
  if (!parsed.success) {
    return c.html(
      renderReportForm({
        slug,
        destinationUrl: link.destinationUrl,
        error: 'Pick a reason, and check the email address if you added one.',
      }),
      400,
    );
  }

  const { reason, details, email } = parsed.data;
  await c.env.DB.prepare(
    `INSERT INTO reports (id, link_id, slug, reason, details, email, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
  )
    .bind(crypto.randomUUID(), link.id, slug, reason, details, email, new Date().toISOString())
    .run();

  // Heads-up to admins; best effort, after the response.
  const notify = Promise.all(
    adminEmails(c.env).map((to) =>
      sendEmail(c.env, {
        to,
        subject: `Linqlet report: /${slug} (${reason})`,
        text: `New report for /${slug} → ${link.destinationUrl}\nReason: ${REPORT_REASONS[reason]}\n${details ? `Details: ${details}\n` : ''}Review it in Linqlet under Reports.`,
      }),
    ),
  ).catch((error) => console.error('[report] notify failed', error));
  const waitUntil = waitUntilOf(c);
  if (waitUntil) waitUntil(notify);

  return c.html(renderReportThanks(), 201);
});
