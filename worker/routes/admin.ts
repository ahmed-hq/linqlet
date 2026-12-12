import { Hono } from 'hono';
import type { Context } from 'hono';
import { z } from 'zod';
import type { AppBindings } from '../lib/env';
import { isAdminEmail } from '../lib/admin';
import { disableLink, getLinkById } from '../lib/db';
import { disableAccount } from '../lib/safety';

/**
 * LNK-9 kill switch. `/api/admin/*` is gated to the emails in `ADMIN_EMAILS`.
 * Disables take effect on the next request: the redirect engine reads D1
 * directly, so a disabled link 410s right away.
 */
export const admin = new Hono<AppBindings>();

async function requireAdmin(c: Context<AppBindings>, next: () => Promise<void>) {
  const userId = c.get('userId');
  if (!userId) return c.json({ error: 'unauthorized' }, 401);
  const user = await c.env.DB.prepare('SELECT email FROM "user" WHERE id = ?')
    .bind(userId)
    .first<{ email: string }>();
  if (!user || !isAdminEmail(c.env, user.email)) return c.json({ error: 'forbidden' }, 403);
  await next();
}
admin.use('/admin/*', requireAdmin);

const reasonSchema = z.object({ reason: z.string().trim().min(1).max(500) });

interface ReportRow {
  id: string;
  link_id: string | null;
  slug: string;
  reason: string;
  details: string;
  email: string | null;
  status: 'open' | 'resolved';
  created_at: string;
  destination_url: string | null;
  link_status: 'active' | 'disabled' | null;
  owner_id: string | null;
  owner_email: string | null;
}

admin.get('/admin/reports', async (c) => {
  const status = c.req.query('status') === 'resolved' ? 'resolved' : 'open';
  const { results } = await c.env.DB.prepare(
    `SELECT reports.*, links.destination_url, links.status AS link_status,
            links.user_id AS owner_id, "user".email AS owner_email
     FROM reports
     LEFT JOIN links ON links.id = reports.link_id
     LEFT JOIN "user" ON "user".id = links.user_id
     WHERE reports.status = ?
     ORDER BY reports.created_at DESC
     LIMIT 200`,
  )
    .bind(status)
    .all<ReportRow>();
  return c.json({
    reports: results.map((r) => ({
      id: r.id,
      slug: r.slug,
      reason: r.reason,
      details: r.details,
      reporterEmail: r.email,
      status: r.status,
      createdAt: r.created_at,
      link: r.link_id
        ? {
            id: r.link_id,
            destinationUrl: r.destination_url,
            status: r.link_status,
            ownerId: r.owner_id,
            ownerEmail: r.owner_email,
          }
        : null,
    })),
  });
});

admin.post('/admin/reports/:id/resolve', async (c) => {
  const result = await c.env.DB.prepare(`UPDATE reports SET status = 'resolved' WHERE id = ?`)
    .bind(c.req.param('id'))
    .run();
  if (!result.meta.changes) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

admin.post('/admin/links/:id/disable', async (c) => {
  const parsed = reasonSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const link = await getLinkById(c.env, c.req.param('id'));
  if (!link) return c.json({ error: 'not_found' }, 404);

  await disableLink(c.env, link.id, { source: 'admin', reason: parsed.data.reason });
  await c.env.DB.prepare(
    `UPDATE reports SET status = 'resolved' WHERE link_id = ? AND status = 'open'`,
  )
    .bind(link.id)
    .run();
  return c.json({ ok: true });
});

admin.post('/admin/users/:id/disable', async (c) => {
  const parsed = reasonSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!parsed.success) return c.json({ error: 'invalid_input' }, 400);
  const userId = c.req.param('id');
  const user = await c.env.DB.prepare('SELECT id FROM "user" WHERE id = ?').bind(userId).first();
  if (!user) return c.json({ error: 'not_found' }, 404);

  await disableAccount(c.env, userId, 'admin', parsed.data.reason);
  await c.env.DB.prepare(
    `UPDATE reports SET status = 'resolved'
     WHERE status = 'open' AND link_id IN (SELECT id FROM links WHERE user_id = ?)`,
  )
    .bind(userId)
    .run();
  return c.json({ ok: true });
});
