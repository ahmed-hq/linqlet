import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dashboard } from './Dashboard';
import * as exportCoverModule from '@/features/editor/exportCover';

vi.mock('@/features/editor/cropImage', () => ({
  cropImageToDataUrl: () => 'data:image/png;base64,new-photo',
}));
vi.mock('@/features/editor/exportCover', () => ({ exportCover: vi.fn() }));
vi.mock('@/features/editor/renderArtboardToBlob', () => ({ renderArtboardToBlob: vi.fn() }));

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const LINK = {
  id: 'l1',
  slug: 'book-a-call',
  domain: null,
  destinationUrl: 'https://cal.com/ahmed',
  title: 'Book a call',
  description: 'Grab 15 minutes',
  coverKey: 'covers/u/aaa',
  coverVersion: 1,
  status: 'active' as const,
  createdAt: '2026-12-12T00:00:00Z',
};

type Handler = (init?: RequestInit) => Response | Promise<Response>;

/** Routes by `METHOD path`, falling back to `path` alone. */
function mockApi(handlers: Record<string, Handler>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input).split('?')[0]!;
    const method = init?.method ?? 'GET';
    const handler = handlers[`${method} ${path}`] ?? handlers[path];
    if (!handler) throw new Error(`unexpected fetch ${method} ${path}`);
    return handler(init);
  });
}

function calls(spy: ReturnType<typeof mockApi>, method: string, path: string) {
  return spy.mock.calls.filter(([p, init]) => p === path && (init?.method ?? 'GET') === method);
}

describe('Dashboard', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:raw-upload');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(
      new Blob(['png'], { type: 'image/png' }),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows an empty state that leads into the create flow', async () => {
    mockApi({ '/api/links': () => json({ links: [] }) });
    const onCreate = vi.fn();
    render(<Dashboard onCreate={onCreate} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make your first link' }));
    expect(onCreate).toHaveBeenCalled();
  });

  it('lists each link with its cover, title, short link, destination host and date', async () => {
    mockApi({ '/api/links': () => json({ links: [LINK] }) });
    render(<Dashboard onCreate={() => {}} />);

    const row = (await screen.findByText('Book a call')).closest('li')!;
    expect(within(row).getByText(`${window.location.host}/book-a-call`)).toBeInTheDocument();
    expect(row).toHaveTextContent('cal.com');
    expect(row).toHaveTextContent(/Created .*2026/);
    expect(row.querySelector('img')).toHaveAttribute('src', '/c/book-a-call/1.png');
    expect(within(row).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      'https://cal.com/ahmed',
    );
  });

  it('copies the full short link', async () => {
    mockApi({ '/api/links': () => json({ links: [LINK] }) });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<Dashboard onCreate={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: /^Copy / }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/book-a-call`),
    );
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('disables a link with an undo toast, and undo turns it back on', async () => {
    const spy = mockApi({
      '/api/links': () => json({ links: [LINK] }),
      'DELETE /api/links/l1': () => json({ ok: true }),
      'POST /api/links/l1/enable': () => json(LINK),
    });
    render(<Dashboard onCreate={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Disable' }));
    expect(await screen.findByText(/is off/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeInTheDocument();
    expect(calls(spy, 'DELETE', '/api/links/l1')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: 'Disable' })).toBeInTheDocument();
    expect(calls(spy, 'POST', '/api/links/l1/enable')).toHaveLength(1);
  });

  it('explains when Linqlet disabled a link and it cannot be turned back on', async () => {
    mockApi({
      '/api/links': () => json({ links: [{ ...LINK, status: 'disabled' }] }),
      'POST /api/links/l1/enable': () => json({ error: 'disabled_by_linqlet' }, 403),
    });
    render(<Dashboard onCreate={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    expect(await screen.findByText(/turned this link off for safety/)).toBeInTheDocument();
  });

  it('duplicates a link with the same destination, copy and cover', async () => {
    const copy = { ...LINK, id: 'l2', slug: 'Xy12abc' };
    const spy = mockApi({
      'GET /api/links': () => json({ links: [LINK] }),
      'POST /api/links': () => json(copy, 201),
    });
    render(<Dashboard onCreate={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }));
    expect(await screen.findByText(/Duplicated as .*Xy12abc/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    const [, init] = calls(spy, 'POST', '/api/links')[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      destinationUrl: 'https://cal.com/ahmed',
      title: 'Book a call',
      description: 'Grab 15 minutes',
      coverKey: 'covers/u/aaa',
    });
  });

  it('edits a cover from its saved photo, saves a new cover, and warns about platform caches', async () => {
    const updated = { ...LINK, coverKey: 'covers/u/bbb', coverVersion: 2, title: 'Book an audit' };
    const spy = mockApi({
      'GET /api/links': () => json({ links: [LINK] }),
      'GET /api/covers/aaa/design': () =>
        json({
          templateId: 'plain-upload',
          fields: {
            imageUrl: 'data:image/png;base64,old-photo',
            destination: { label: 'cal.com/ahmed', visible: true },
          },
        }),
      'POST /api/covers': () => json({ coverKey: 'covers/u/bbb' }, 201),
      'PUT /api/covers/bbb/design': () => json({ ok: true }),
      'PATCH /api/links/l1': () => json(updated),
    });
    render(<Dashboard onCreate={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    // Reopened with the saved photo.
    expect((await screen.findAllByAltText('Your cover'))[0]).toHaveAttribute(
      'src',
      'data:image/png;base64,old-photo',
    );
    expect(screen.getByLabelText('Title')).toHaveValue('Book a call');

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Book an audit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText(/may keep the old image/)).toBeInTheDocument();
    const [, init] = calls(spy, 'PATCH', '/api/links/l1')[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      coverKey: 'covers/u/bbb',
      title: 'Book an audit',
      description: 'Grab 15 minutes',
    });
    // The list now points at the new, versioned cover URL.
    expect(screen.getByText('Book an audit').closest('li')!.querySelector('img')).toHaveAttribute(
      'src',
      '/c/book-a-call/2.png',
    );
    const [, designInit] = calls(spy, 'PUT', '/api/covers/bbb/design')[0]!;
    expect(JSON.parse(String(designInit?.body)).templateId).toBe('plain-upload');
  });

  it.each([
    ['a cover made from an old template', { templateId: 'intro', fields: { name: 'Ahmed' } }],
    ['a cover made before designs were saved', null],
  ])('%s: shows the current cover and lets the user replace it with a photo', async (_n, saved) => {
    const updated = { ...LINK, coverKey: 'covers/u/bbb', coverVersion: 2 };
    const spy = mockApi({
      'GET /api/links': () => json({ links: [LINK] }),
      'GET /api/covers/aaa/design': () => (saved ? json(saved) : json({ error: 'not_found' }, 404)),
      'POST /api/covers': () => json({ coverKey: 'covers/u/bbb' }, 201),
      'PUT /api/covers/bbb/design': () => json({ ok: true }),
      'PATCH /api/links/l1': () => json(updated),
    });
    render(<Dashboard onCreate={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(await screen.findByAltText('Current cover')).toHaveAttribute(
      'src',
      '/c/book-a-call/1.png',
    );
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Cover photo'), {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(calls(spy, 'PATCH', '/api/links/l1')).toHaveLength(1));
    const [, designInit] = calls(spy, 'PUT', '/api/covers/bbb/design')[0]!;
    expect(JSON.parse(String(designInit?.body))).toMatchObject({
      templateId: 'plain-upload',
      fields: { imageUrl: 'data:image/png;base64,new-photo' },
    });
  });

  it('shows each link’s clicks, and opens the stats detail from the count', async () => {
    mockApi({
      'GET /api/links': () =>
        json({ links: [{ ...LINK, clicks: 12, cards: 3, lastClickAt: null }] }),
      'GET /api/links/l1/stats': () =>
        json({
          clicks: 12,
          cards: 3,
          firstClickAt: '2026-12-10T10:00:00Z',
          lastClickAt: '2026-12-12T09:30:00Z',
          lastCardAt: null,
          daily: [{ day: '2026-12-12', count: 12 }],
          countries: [{ country: 'GB', count: 12 }],
          referrers: [{ host: 't.co', count: 12 }],
        }),
    });
    render(<Dashboard onCreate={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: /^Stats for / }));
    expect(await screen.findByText('United Kingdom')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to links' }));
    expect(await screen.findByText('12 clicks')).toBeInTheDocument();
  });

  it('shows 0 clicks for a link with no totals yet, and notes a card fetch', async () => {
    mockApi({
      'GET /api/links': () =>
        json({
          links: [
            { ...LINK, clicks: 0, cards: 0 },
            { ...LINK, id: 'l2', slug: 'shared', clicks: 0, cards: 2 },
            { ...LINK, id: 'l3', slug: 'fresh' },
          ],
        }),
    });
    render(<Dashboard onCreate={() => {}} />);
    await screen.findAllByRole('button', { name: /^Stats for / });
    expect(screen.getAllByText('0 clicks')).toHaveLength(3);
    expect(screen.getAllByText(/card fetched/)).toHaveLength(1);
  });
});
