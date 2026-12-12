import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Link } from '@/lib/api';
import { json, LINK, mockApi, visit } from '@/test/api';
import { filterLinks } from './filterLinks';
import { LinksPage } from './LinksPage';

const LINKS: Link[] = [
  { ...LINK, clicks: 12 },
  {
    ...LINK,
    id: 'l2',
    slug: 'design-review',
    title: 'Design review',
    destinationUrl: 'https://figma.com/file/abc',
    createdAt: '2026-12-13T00:00:00Z',
    clicks: 3,
  },
  {
    ...LINK,
    id: 'l3',
    slug: 'old',
    title: 'Old one',
    status: 'disabled',
    createdAt: '2026-12-01T00:00:00Z',
    clicks: 40,
  },
];

function titles() {
  return screen
    .getAllByRole('listitem')
    .map((li) => within(li).getAllByRole('link')[0]!.textContent);
}

describe('filterLinks', () => {
  it('searches title, name and destination; filters by status; sorts', () => {
    const base = { q: '', status: 'all' as const, sort: 'newest' as const };
    expect(filterLinks(LINKS, base).map((l) => l.id)).toEqual(['l2', 'l1', 'l3']);
    expect(filterLinks(LINKS, { ...base, sort: 'clicks' }).map((l) => l.id)).toEqual([
      'l3',
      'l1',
      'l2',
    ]);
    expect(filterLinks(LINKS, { ...base, status: 'active' }).map((l) => l.id)).toEqual([
      'l2',
      'l1',
    ]);
    expect(filterLinks(LINKS, { ...base, status: 'off' }).map((l) => l.id)).toEqual(['l3']);
    expect(filterLinks(LINKS, { ...base, q: 'FIGMA' }).map((l) => l.id)).toEqual(['l2']);
    expect(filterLinks(LINKS, { ...base, q: 'book-a' }).map((l) => l.id)).toEqual(['l1']);
  });
});

describe('LinksPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows an empty state that leads into making the first link', async () => {
    visit('/app/links');
    mockApi({ '/api/links': () => json({ links: [] }) });
    render(<LinksPage />);
    expect(await screen.findByRole('link', { name: 'Make your first link' })).toHaveAttribute(
      'href',
      '/app/links/new',
    );
  });

  it('lists each link with its cover, title, short link, destination and clicks', async () => {
    visit('/app/links');
    mockApi({ '/api/links': () => json({ links: LINKS }) });
    render(<LinksPage />);

    const row = (await screen.findByRole('link', { name: 'Book a call' })).closest('li')!;
    expect(row).toHaveTextContent(`${window.location.host}/book-a-call`);
    expect(row).toHaveTextContent('cal.com');
    expect(row).toHaveTextContent('12 clicks');
    expect(row.querySelector('img')).toHaveAttribute('src', '/c/book-a-call/1.png');
    expect(within(row).getByRole('link', { name: 'Book a call' })).toHaveAttribute(
      'href',
      '/app/links/l1',
    );
    // Off links say so, and have nothing to copy.
    const off = screen.getByRole('link', { name: 'Old one' }).closest('li')!;
    expect(within(off).getByText('Off')).toBeInTheDocument();
    expect(within(off).queryByRole('button', { name: /^Copy/ })).not.toBeInTheDocument();
  });

  it('keeps search, filter and sort in the URL', async () => {
    visit('/app/links');
    mockApi({ '/api/links': () => json({ links: LINKS }) });
    render(<LinksPage />);
    await screen.findByRole('link', { name: 'Book a call' });
    expect(titles()).toEqual(['Design review', 'Book a call', 'Old one']);

    fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'clicks' } });
    expect(titles()).toEqual(['Old one', 'Book a call', 'Design review']);
    expect(window.location.search).toBe('?sort=clicks');

    fireEvent.click(screen.getByRole('button', { name: 'Active' }));
    expect(titles()).toEqual(['Book a call', 'Design review']);
    expect(screen.getByRole('button', { name: 'Active' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.change(screen.getByLabelText('Search links'), { target: { value: 'figma' } });
    expect(titles()).toEqual(['Design review']);
    expect(window.location.search).toBe('?sort=clicks&status=active&q=figma');

    fireEvent.change(screen.getByLabelText('Search links'), { target: { value: 'nothing' } });
    expect(screen.getByText('No links match.')).toBeInTheDocument();
  });

  it('opens with the search from the URL, e.g. after a refresh', async () => {
    visit('/app/links?status=off');
    mockApi({ '/api/links': () => json({ links: LINKS }) });
    render(<LinksPage />);
    await screen.findByRole('link', { name: 'Old one' });
    expect(titles()).toEqual(['Old one']);
  });

  it('copies the full short link from the row', async () => {
    visit('/app/links');
    mockApi({ '/api/links': () => json({ links: [LINKS[0]] }) });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<LinksPage />);

    fireEvent.click(await screen.findByRole('button', { name: /^Copy / }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/book-a-call`),
    );
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('shows 0 clicks for a link with no totals yet', async () => {
    visit('/app/links');
    mockApi({ '/api/links': () => json({ links: [LINK] }) });
    render(<LinksPage />);
    expect(await screen.findByText('0 clicks')).toBeInTheDocument();
  });

  it('offers a retry when the list fails to load', async () => {
    visit('/app/links');
    mockApi({ '/api/links': () => json({ error: 'internal' }, 500) });
    render(<LinksPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your links.");
  });
});
