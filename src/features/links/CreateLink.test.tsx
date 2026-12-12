import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calls, json, LINK, mockApi, visit } from '@/test/api';
import { CreateLink } from './CreateLink';
import * as exportCoverModule from '@/features/editor/exportCover';

vi.mock('@/features/editor/cropImage', () => ({
  cropImageToDataUrl: () => 'data:image/png;base64,photo',
}));
vi.mock('@/features/editor/exportCover', () => ({ exportCover: vi.fn() }));
vi.mock('@/features/editor/renderArtboardToBlob', () => ({ renderArtboardToBlob: vi.fn() }));

const NO_PREFILL = () => json({ title: null, description: null, image: null });

function addPhoto() {
  fireEvent.change(screen.getByLabelText('Cover photo'), {
    target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
}

function pasteUrl(value: string) {
  const input = screen.getByLabelText('Where should people land?');
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe('CreateLink', () => {
  beforeEach(() => {
    visit('/app/links/new');
    URL.createObjectURL = vi.fn(() => 'blob:raw-upload');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(
      new Blob(['png'], { type: 'image/png' }),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('is one page: every field and the live preview are there from the start', () => {
    mockApi({});
    render(<CreateLink />);
    expect(screen.getByRole('heading', { name: 'New link' })).toBeInTheDocument();
    expect(screen.getByLabelText('Where should people land?')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('book-a-call')).toBeInTheDocument();
    expect(screen.getByLabelText('Cover photo')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Description/)).toBeInTheDocument();
    expect(screen.getByLabelText('Card preview')).toBeInTheDocument();
  });

  it('welcomes a first-time user to their first link', () => {
    mockApi({});
    render(<CreateLink first />);
    expect(screen.getByRole('heading', { name: 'Make your first link' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('rejects a site that is not on the allow-list inline, before any request', () => {
    const fetchSpy = mockApi({});
    render(<CreateLink />);
    pasteUrl('evil.example.com/login');
    expect(screen.getByRole('alert')).toHaveTextContent("can't wrap evil.example.com");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('goes from paste to a created link, and opens its page', async () => {
    const fetchSpy = mockApi({
      '/api/unfurl': () =>
        json({ title: 'Ahmed | Cal.com', description: 'Book time', image: null }),
      'POST /api/covers': () => json({ coverKey: 'covers/u/x' }, 201),
      'PUT /api/covers/x/design': () => json({ ok: true }),
      'POST /api/links': () => json(LINK, 201),
    });
    render(<CreateLink />);

    pasteUrl('cal.com/ahmed');
    await waitFor(() => expect(screen.getByLabelText(/^Title/)).toHaveValue('Ahmed | Cal.com'));
    // The live preview shows the prefilled title.
    expect(screen.getByText('Ahmed | Cal.com', { selector: 'strong' })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('book-a-call'), {
      target: { value: 'Book a call' },
    });
    fireEvent.blur(screen.getByPlaceholderText('book-a-call'));
    expect(screen.getByPlaceholderText('book-a-call')).toHaveValue('book-a-call');

    addPhoto();
    // The badge shows where the link goes, on top of the photo.
    expect(screen.getAllByText('cal.com/ahmed').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));

    await waitFor(() => expect(window.location.pathname).toBe('/app/links/l1'));
    expect(window.location.search).toBe('?notice=created');

    const [, init] = calls(fetchSpy, 'POST', '/api/links')[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      destinationUrl: 'https://cal.com/ahmed',
      slug: 'book-a-call',
      title: 'Ahmed | Cal.com',
      description: 'Book time',
      coverKey: 'covers/u/x',
    });
    const [, designInit] = calls(fetchSpy, 'PUT', '/api/covers/x/design')[0]!;
    const design = JSON.parse(String(designInit?.body));
    expect(design.templateId).toBe('plain-upload');
    expect(design.fields.destination).toEqual({ label: 'cal.com/ahmed', visible: true });
  });

  it('needs a cover photo before it creates the link', async () => {
    const fetchSpy = mockApi({ '/api/unfurl': NO_PREFILL });
    render(<CreateLink />);
    pasteUrl('cal.com/ahmed');
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Add a cover photo');
    expect(calls(fetchSpy, 'POST', '/api/links')).toHaveLength(0);
  });

  it('keeps everything and explains a network failure', async () => {
    mockApi({
      '/api/unfurl': NO_PREFILL,
      'POST /api/covers': () => Promise.reject(new TypeError('Failed to fetch')),
    });
    render(<CreateLink />);
    pasteUrl('cal.com/ahmed');
    addPhoto();
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Nothing is lost');
    expect(screen.getByLabelText('Where should people land?')).toHaveValue('cal.com/ahmed');
    expect(screen.getByRole('button', { name: 'Create link' })).toBeEnabled();
  });

  it('shows a taken link name under the name field', async () => {
    mockApi({
      '/api/unfurl': NO_PREFILL,
      'POST /api/covers': () => json({ coverKey: 'covers/u/x' }, 201),
      'PUT /api/covers/x/design': () => json({ ok: true }),
      'POST /api/links': () => json({ error: 'slug_taken' }, 409),
    });
    render(<CreateLink />);
    pasteUrl('cal.com/ahmed');
    fireEvent.change(screen.getByPlaceholderText('book-a-call'), { target: { value: 'taken' } });
    addPhoto();
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That link name is taken. Pick another one.',
    );
    expect(screen.getByPlaceholderText('book-a-call')).toHaveAttribute('aria-invalid', 'true');
    expect(window.location.pathname).toBe('/app/links/new');
  });
});
