import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calls, json, LINK, mockApi, visit } from '@/test/api';
import { LinkDetail } from './LinkDetail';

const STATS = {
  clicks: 12,
  cards: 3,
  firstClickAt: '2026-12-10T10:00:00Z',
  lastClickAt: '2026-12-12T09:30:00Z',
  lastCardAt: null,
  daily: [{ day: '2026-12-12', count: 12 }],
  countries: [{ country: 'GB', count: 12 }],
  referrers: [{ host: 't.co', count: 12 }],
};

function stats() {
  return json(STATS);
}

describe('LinkDetail', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the cover, the link to copy, and its performance in one place', async () => {
    visit('/app/links/l1');
    mockApi({ 'GET /api/links/l1': () => json(LINK), 'GET /api/links/l1/stats': stats });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<LinkDetail id="l1" />);

    expect(await screen.findByRole('heading', { name: 'Book a call' })).toBeInTheDocument();
    expect(screen.getByAltText(/Your cover/)).toHaveAttribute('src', '/c/book-a-call/1.png');
    expect(screen.getByLabelText('Your link')).toHaveValue(`${window.location.origin}/book-a-call`);
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/app/links/l1/edit',
    );
    expect(await screen.findByText('United Kingdom')).toBeInTheDocument();
    expect(screen.getByText('t.co')).toBeInTheDocument();
    expect(screen.getByText('last click')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/book-a-call`),
    );
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('says the link is ready right after it is created', async () => {
    visit('/app/links/l1?notice=created');
    mockApi({ 'GET /api/links/l1': () => json(LINK), 'GET /api/links/l1/stats': stats });
    render(<LinkDetail id="l1" />);
    expect(await screen.findByText(/Your link is ready/)).toBeInTheDocument();
  });

  it('turns a link off, and undo turns it back on', async () => {
    visit('/app/links/l1');
    const spy = mockApi({
      'GET /api/links/l1': () => json(LINK),
      'GET /api/links/l1/stats': stats,
      'DELETE /api/links/l1': () => json({ ok: true }),
      'POST /api/links/l1/enable': () => json(LINK),
    });
    render(<LinkDetail id="l1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText(/book-a-call is off/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeInTheDocument();
    expect(calls(spy, 'DELETE', '/api/links/l1')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: 'Turn off' })).toBeInTheDocument();
    expect(calls(spy, 'POST', '/api/links/l1/enable')).toHaveLength(1);
  });

  it('explains when Linqlet turned a link off and it cannot be turned back on', async () => {
    visit('/app/links/l1');
    mockApi({
      'GET /api/links/l1': () => json({ ...LINK, status: 'disabled' }),
      'GET /api/links/l1/stats': stats,
      'POST /api/links/l1/enable': () => json({ error: 'disabled_by_linqlet' }, 403),
    });
    render(<LinkDetail id="l1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText(/turned this link off for safety/)).toBeInTheDocument();
  });

  it('duplicates with the same destination, copy and cover, and opens the copy', async () => {
    visit('/app/links/l1');
    const spy = mockApi({
      'GET /api/links/l1': () => json(LINK),
      'GET /api/links/l1/stats': stats,
      'POST /api/links': () => json({ ...LINK, id: 'l2', slug: 'Xy12abc' }, 201),
    });
    render(<LinkDetail id="l1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/links/l2'));
    const [, init] = calls(spy, 'POST', '/api/links')[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      destinationUrl: 'https://cal.com/ahmed',
      title: 'Book a call',
      description: 'Grab 15 minutes',
      coverKey: 'covers/u/aaa',
    });
  });

  it('says so when the link does not exist', async () => {
    visit('/app/links/nope');
    mockApi({ 'GET /api/links/nope': () => json({ error: 'not_found' }, 404) });
    render(<LinkDetail id="nope" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This link doesn’t exist.');
    expect(screen.getByRole('link', { name: 'Back to links' })).toHaveAttribute(
      'href',
      '/app/links',
    );
  });
});
