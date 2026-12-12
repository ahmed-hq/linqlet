import { useEffect, useState } from 'react';
import { getLinkStats, type LinkStats } from '@/lib/api';
import { clicksLabel, countryName, dateTimeLabel } from './format';

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; stats: LinkStats };

/**
 * LNK-11 on the link's own page: did they click? Totals, last click, a 30-day
 * bar, top countries and referrers.
 */
export function Performance({ linkId }: { linkId: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    getLinkStats(linkId)
      .then((stats) => !cancelled && setState({ status: 'ready', stats }))
      .catch(() => !cancelled && setState({ status: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [linkId]);

  return (
    <section className="performance" aria-labelledby="performance-heading">
      <h2 id="performance-heading">Performance</h2>
      {state.status === 'loading' && <p className="muted">Loading…</p>}
      {state.status === 'error' && <p role="alert">Couldn't load the stats. Try again later.</p>}
      {state.status === 'ready' && <StatsBody stats={state.stats} />}
    </section>
  );
}

function StatsBody({ stats }: { stats: LinkStats }) {
  const max = Math.max(1, ...stats.daily.map((d) => d.count));
  return (
    <>
      <div className="stat-tiles">
        <div className="stat-tile">
          <strong>{stats.clicks.toLocaleString()}</strong>
          <span className="muted small">{stats.clicks === 1 ? 'click' : 'clicks'}</span>
        </div>
        <div className="stat-tile">
          <strong>{stats.cards.toLocaleString()}</strong>
          <span className="muted small">{stats.cards === 1 ? 'card fetch' : 'card fetches'}</span>
        </div>
        <div className="stat-tile">
          <strong className="stat-text">
            {stats.lastClickAt ? dateTimeLabel(stats.lastClickAt) : '—'}
          </strong>
          <span className="muted small">last click</span>
        </div>
      </div>

      <p className="muted small">
        {stats.clicks > 0
          ? `First click ${dateTimeLabel(stats.firstClickAt)}.`
          : stats.cards > 0
            ? `Nobody has clicked yet, but the card was fetched ${dateTimeLabel(stats.lastCardAt)}, so it has been shared somewhere.`
            : 'No clicks yet. Send the link in a DM and check back.'}
      </p>

      <section className="panel">
        <h3>Last 30 days</h3>
        <div
          className="bars"
          role="img"
          aria-label={`${clicksLabel(stats.daily.reduce((n, d) => n + d.count, 0))} in the last 30 days`}
        >
          {stats.daily.map((d) => (
            <div
              key={d.day}
              className="bar"
              title={`${d.day}: ${clicksLabel(d.count)}`}
              style={{ height: `${Math.max(d.count > 0 ? 8 : 2, (d.count / max) * 100)}%` }}
            />
          ))}
        </div>
      </section>

      <div className="stat-lists">
        <Breakdown
          title="Countries"
          rows={stats.countries.map((c) => [countryName(c.country), c.count])}
        />
        <Breakdown
          title="Referrers"
          rows={stats.referrers.map((r) => [
            r.host === 'direct' ? 'Direct or unknown' : r.host,
            r.count,
          ])}
        />
      </div>

      <p className="muted small">
        Counted without cookies or fingerprinting, and Linqlet doesn't store IP addresses. Some link
        previews that Linqlet doesn't recognise as bots may be counted as clicks.
      </p>
    </>
  );
}

function Breakdown({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section className="panel">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="muted small">Nothing yet.</p>
      ) : (
        <ul className="breakdown">
          {rows.map(([name, count]) => (
            <li key={name}>
              <span>{name}</span>
              <span className="muted">{count.toLocaleString()}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
