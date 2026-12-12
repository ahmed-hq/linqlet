import { useCallback, useEffect, useState } from 'react';
import {
  adminDisableLink,
  adminDisableUser,
  ApiError,
  listReports,
  resolveReport,
  type AdminReport,
} from '@/lib/api';

/**
 * LNK-9 kill switch, admins only: open reports, with one click to turn off
 * the link or the whole account. Disables take effect immediately.
 */
export function Reports() {
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    listReports()
      .then(({ reports: next }) => {
        setReports(next);
        setError(null);
      })
      .catch((err: unknown) =>
        setError(err instanceof ApiError ? `Couldn't load reports (${err.code}).` : 'Error.'),
      );
  }, []);

  useEffect(load, [load]);

  async function act(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    try {
      await action();
      load();
    } catch (err) {
      setError(err instanceof ApiError ? `That didn't work (${err.code}).` : 'Error.');
    } finally {
      setBusy(null);
    }
  }

  if (error)
    return (
      <p role="alert" className="error">
        {error}
      </p>
    );
  if (!reports) return <p className="muted">Loading reports…</p>;

  return (
    <section className="reports stack">
      <h2>Reports</h2>
      {reports.length === 0 && <p className="muted">No open reports.</p>}
      {reports.map((report) => {
        const reason = `Report ${report.id.slice(0, 8)}: ${report.reason}`;
        return (
          <article key={report.id} className="report">
            <p>
              <strong>/{report.slug}</strong> · {report.reason}
              {report.link?.status === 'disabled' && <span className="muted"> (already off)</span>}
            </p>
            {report.link?.destinationUrl && (
              <p className="muted small">Goes to {report.link.destinationUrl}</p>
            )}
            {report.link?.ownerEmail && (
              <p className="muted small">Owner {report.link.ownerEmail}</p>
            )}
            {report.details && <p>{report.details}</p>}
            <div className="row">
              {report.link && report.link.status === 'active' && (
                <button
                  type="button"
                  className="primary"
                  disabled={busy === report.id}
                  onClick={() => act(report.id, () => adminDisableLink(report.link!.id, reason))}
                >
                  Turn off link
                </button>
              )}
              {report.link?.ownerId && (
                <button
                  type="button"
                  className="secondary danger"
                  disabled={busy === report.id}
                  onClick={() => {
                    if (!window.confirm('Turn off this account and all its links?')) return;
                    void act(report.id, () => adminDisableUser(report.link!.ownerId!, reason));
                  }}
                >
                  Turn off account
                </button>
              )}
              <button
                type="button"
                className="link"
                disabled={busy === report.id}
                onClick={() => act(report.id, () => resolveReport(report.id))}
              >
                Dismiss
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
