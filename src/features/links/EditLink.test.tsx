import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calls, json, LINK, mockApi, visit } from '@/test/api';
import { EditLink } from './EditLink';
import * as exportCoverModule from '@/features/editor/exportCover';

vi.mock('@/features/editor/cropImage', () => ({
  cropImageToDataUrl: () => 'data:image/png;base64,new-photo',
}));
vi.mock('@/features/editor/exportCover', () => ({ exportCover: vi.fn() }));
vi.mock('@/features/editor/renderArtboardToBlob', () => ({ renderArtboardToBlob: vi.fn() }));

const SAVED_DESIGN = {
  templateId: 'plain-upload',
  fields: {
    imageUrl: 'data:image/png;base64,old-photo',
    destination: { label: 'cal.com/ahmed', visible: true },
  },
};

describe('EditLink', () => {
  beforeEach(() => {
    visit('/app/links/l1/edit');
    URL.createObjectURL = vi.fn(() => 'blob:raw-upload');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(
      new Blob(['png'], { type: 'image/png' }),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('reopens the saved photo; a title-only edit keeps the cover as it is', async () => {
    const spy = mockApi({
      'GET /api/links/l1': () => json(LINK),
      'GET /api/covers/aaa/design': () => json(SAVED_DESIGN),
      'PATCH /api/links/l1': () => json({ ...LINK, title: 'Book an audit' }),
    });
    render(<EditLink id="l1" />);

    expect((await screen.findAllByAltText('Your cover'))[0]).toHaveAttribute(
      'src',
      'data:image/png;base64,old-photo',
    );
    // Destination and link name are fixed.
    expect(screen.queryByLabelText('Where should people land?')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveValue('Book a call');

    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Book an audit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(window.location.search).toBe('?notice=saved'));
    expect(window.location.pathname).toBe('/app/links/l1');
    expect(calls(spy, 'POST', '/api/covers')).toHaveLength(0);
    const [, init] = calls(spy, 'PATCH', '/api/links/l1')[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      title: 'Book an audit',
      description: 'Grab 15 minutes',
    });
  });

  it('a new photo uploads a new cover and says platforms may cache the old one', async () => {
    const spy = mockApi({
      'GET /api/links/l1': () => json(LINK),
      'GET /api/covers/aaa/design': () => json(SAVED_DESIGN),
      'POST /api/covers': () => json({ coverKey: 'covers/u/bbb' }, 201),
      'PUT /api/covers/bbb/design': () => json({ ok: true }),
      'PATCH /api/links/l1': () => json({ ...LINK, coverKey: 'covers/u/bbb', coverVersion: 2 }),
    });
    render(<EditLink id="l1" />);

    fireEvent.change(await screen.findByLabelText('Change photo file'), {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(window.location.search).toBe('?notice=cover-saved'));
    const [, init] = calls(spy, 'PATCH', '/api/links/l1')[0]!;
    expect(JSON.parse(String(init?.body))).toMatchObject({ coverKey: 'covers/u/bbb' });
    const [, designInit] = calls(spy, 'PUT', '/api/covers/bbb/design')[0]!;
    expect(JSON.parse(String(designInit?.body)).fields.imageUrl).toBe(
      'data:image/png;base64,new-photo',
    );
  });

  it.each([
    ['a cover made from an old template', () => json({ templateId: 'intro', fields: {} })],
    ['a cover made before designs were saved', () => json({ error: 'not_found' }, 404)],
  ])('%s: shows the current cover, and the title can still be saved', async (_n, design) => {
    const spy = mockApi({
      'GET /api/links/l1': () => json(LINK),
      'GET /api/covers/aaa/design': design,
      'PATCH /api/links/l1': () => json(LINK),
    });
    render(<EditLink id="l1" />);

    expect(await screen.findByAltText('Current cover')).toHaveAttribute(
      'src',
      '/c/book-a-call/1.png',
    );
    expect(screen.getByText(/choose a photo to replace this cover/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls(spy, 'PATCH', '/api/links/l1')).toHaveLength(1));
    expect(calls(spy, 'POST', '/api/covers')).toHaveLength(0);
  });

  it('says so when the link does not exist', async () => {
    mockApi({ 'GET /api/links/nope': () => json({ error: 'not_found' }, 404) });
    render(<EditLink id="nope" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('This link doesn’t exist.');
  });
});
