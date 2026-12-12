import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Performance } from './Performance';
import type { LinkStats } from '@/lib/api';

const DAILY = Array.from({ length: 30 }, (_, i) => ({
  day: `2026-11-${String(i + 1).padStart(2, '0')}`,
  count: i === 29 ? 4 : 0,
}));

const STATS: LinkStats = {
  clicks: 4,
  cards: 2,
  firstClickAt: '2026-12-10T10:00:00Z',
  lastClickAt: '2026-12-12T09:30:00Z',
  lastCardAt: '2026-12-12T09:00:00Z',
  daily: DAILY,
  countries: [
    { country: 'GB', count: 3 },
    { country: 'unknown', count: 1 },
  ],
  referrers: [
    { host: 't.co', count: 3 },
    { host: 'direct', count: 1 },
  ],
};

function mockStats(stats: LinkStats | null) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(stats ?? { error: 'internal' }), {
      status: stats ? 200 : 500,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

describe('Performance', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows totals, a 30-day bar, countries and referrers', async () => {
    mockStats(STATS);
    render(<Performance linkId="l1" />);

    expect(await screen.findByText('card fetches')).toBeInTheDocument();
    expect(screen.getByText('clicks')).toBeInTheDocument();
    expect(screen.getByText('last click')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '4 clicks in the last 30 days' })).toBeInTheDocument();
    expect(screen.getByText('United Kingdom')).toBeInTheDocument();
    expect(screen.getByText('Unknown')).toBeInTheDocument();
    expect(screen.getByText('t.co')).toBeInTheDocument();
    expect(screen.getByText('Direct or unknown')).toBeInTheDocument();
    expect(screen.getByText(/without cookies or fingerprinting/)).toBeInTheDocument();
  });

  it('says a shared-but-unclicked link was shared somewhere', async () => {
    mockStats({
      ...STATS,
      clicks: 0,
      firstClickAt: null,
      lastClickAt: null,
      countries: [],
      referrers: [],
    });
    render(<Performance linkId="l1" />);
    expect(
      await screen.findByText(/Nobody has clicked yet, but the card was fetched/),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Nothing yet.')).toHaveLength(2);
  });

  it('shows an error when the stats fail to load', async () => {
    mockStats(null);
    render(<Performance linkId="l1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the stats");
  });
});
