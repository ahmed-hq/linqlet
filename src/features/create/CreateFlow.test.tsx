import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateFlow } from './CreateFlow';
import * as exportCoverModule from '@/features/editor/exportCover';

vi.mock('@/features/editor/cropImage', () => ({
  cropImageToDataUrl: () => 'data:image/png;base64,photo',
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
  description: '',
  coverKey: 'covers/u/x',
  coverVersion: 1,
  status: 'active',
  createdAt: '2026-12-12T00:00:00Z',
};

/** Routes fetch calls by path so the order of unfurl vs. submit doesn't matter. */
function mockApi(handlers: Record<string, () => Response | Promise<Response>>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = String(input).split('?')[0]!;
    const handler = handlers[path];
    if (!handler) throw new Error(`unexpected fetch ${path}`);
    return handler();
  });
}

/** The cover step: pick a photo and accept the crop. */
async function addPhoto() {
  fireEvent.change(await screen.findByLabelText('Cover photo'), {
    target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
}

describe('CreateFlow', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:raw-upload');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(
      new Blob(['png'], { type: 'image/png' }),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('rejects a site that is not on the allow-list inline, before any request', () => {
    const fetchSpy = mockApi({});
    render(<CreateFlow />);
    fireEvent.change(screen.getByLabelText('Where should people land?'), {
      target: { value: 'evil.example.com/login' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to cover' }));
    expect(screen.getByRole('alert')).toHaveTextContent("can't wrap evil.example.com");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('goes from paste to a copyable short link', async () => {
    const fetchSpy = mockApi({
      '/api/unfurl': () =>
        json({ title: 'Ahmed | Cal.com', description: 'Book time', image: null }),
      '/api/covers': () => json({ coverKey: 'covers/u/x' }, 201),
      '/api/covers/x/design': () => json({ ok: true }),
      '/api/links': () => json(LINK, 201),
    });
    render(<CreateFlow />);

    const url = screen.getByLabelText('Where should people land?');
    fireEvent.change(url, { target: { value: 'cal.com/ahmed' } });
    fireEvent.blur(url);
    await waitFor(() => expect(screen.getByLabelText(/^Title/)).toHaveValue('Ahmed | Cal.com'));
    fireEvent.change(screen.getByPlaceholderText('book-a-call'), {
      target: { value: 'book-a-call' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to cover' }));

    // The badge shows where the link goes, on top of the photo.
    await addPhoto();
    expect((await screen.findAllByText('cal.com/ahmed')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));

    const result = await screen.findByLabelText('Your link');
    expect(result).toHaveValue(`${window.location.origin}/book-a-call`);

    const linkCall = fetchSpy.mock.calls.find(([p]) => p === '/api/links');
    expect(JSON.parse(String(linkCall?.[1]?.body))).toEqual({
      destinationUrl: 'https://cal.com/ahmed',
      slug: 'book-a-call',
      title: 'Ahmed | Cal.com',
      description: 'Book time',
      coverKey: 'covers/u/x',
    });

    // The design is saved beside the cover so the dashboard can reopen it (LNK-10).
    const designCall = fetchSpy.mock.calls.find(([p]) => p === '/api/covers/x/design');
    expect(designCall?.[1]?.method).toBe('PUT');
    const design = JSON.parse(String(designCall?.[1]?.body));
    expect(design.templateId).toBe('plain-upload');
    expect(design.fields.imageUrl).toBe('data:image/png;base64,photo');
    expect(design.fields.destination).toEqual({ label: 'cal.com/ahmed', visible: true });
  });

  it('continues without a prefill when unfurl fails', async () => {
    mockApi({ '/api/unfurl': () => json({ error: 'unfurl_failed' }, 502) });
    render(<CreateFlow />);
    fireEvent.change(screen.getByLabelText('Where should people land?'), {
      target: { value: 'cal.com/ahmed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to cover' }));
    expect(await screen.findByLabelText('Cover photo')).toBeInTheDocument();
  });

  it('needs a cover photo before it can create the link', async () => {
    const fetchSpy = mockApi({
      '/api/unfurl': () => json({ title: null, description: null, image: null }),
    });
    render(<CreateFlow />);
    fireEvent.change(screen.getByLabelText('Where should people land?'), {
      target: { value: 'cal.com/ahmed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to cover' }));

    expect(await screen.findByText(/drop a photo here/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create link' })).not.toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([p]) => p === '/api/links')).toBe(false);
  });

  it('keeps the draft and explains a network failure', async () => {
    mockApi({
      '/api/unfurl': () => json({ title: null, description: null, image: null }),
      '/api/covers': () => Promise.reject(new TypeError('Failed to fetch')),
    });
    render(<CreateFlow />);
    fireEvent.change(screen.getByLabelText('Where should people land?'), {
      target: { value: 'cal.com/ahmed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to cover' }));
    await addPhoto();
    fireEvent.click(await screen.findByRole('button', { name: 'Create link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your draft is kept');
    expect(screen.getByRole('button', { name: 'Create link' })).toBeInTheDocument();
  });

  it('sends the user back to step 1 when the link name is taken', async () => {
    mockApi({
      '/api/unfurl': () => json({ title: null, description: null, image: null }),
      '/api/covers': () => json({ coverKey: 'covers/u/x' }, 201),
      '/api/links': () => json({ error: 'slug_taken' }, 409),
    });
    render(<CreateFlow />);
    fireEvent.change(screen.getByLabelText('Where should people land?'), {
      target: { value: 'cal.com/ahmed' },
    });
    fireEvent.change(screen.getByPlaceholderText('book-a-call'), { target: { value: 'taken' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to cover' }));
    await addPhoto();
    fireEvent.click(await screen.findByRole('button', { name: 'Create link' }));

    expect(await screen.findByPlaceholderText('book-a-call')).toHaveValue('taken');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'That link name is taken. Pick another one.',
    );
  });
});
