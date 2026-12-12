import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Editor } from './Editor';
import * as exportCoverModule from './exportCover';
import * as renderArtboardModule from './renderArtboardToBlob';
import * as downloadModule from './download';

vi.mock('./exportCover', () => ({ exportCover: vi.fn() }));
vi.mock('./renderArtboardToBlob', () => ({ renderArtboardToBlob: vi.fn() }));
vi.mock('./download', () => ({ downloadBlob: vi.fn() }));

describe('Editor', () => {
  it('starts on the Intro template with its default name field visible', () => {
    render(<Editor />);

    expect(screen.getByRole('radio', { name: 'Intro' })).toBeChecked();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });

  it('switches the fields panel and artboard when a different template is picked', () => {
    render(<Editor />);

    fireEvent.click(screen.getByRole('radio', { name: 'Product' }));

    expect(screen.getByLabelText('Product name')).toBeInTheDocument();
    expect(screen.getAllByText('Product name').length).toBeGreaterThan(0);
  });

  it('reflects an edited field in the artboard immediately', () => {
    render(<Editor />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ahmed Walid' } });

    expect(screen.getAllByText('Ahmed Walid').length).toBeGreaterThan(0);
  });

  it('keeps edits when switching templates away and back', () => {
    render(<Editor />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ahmed Walid' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Product' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Intro' }));

    expect(screen.getByLabelText('Name')).toHaveValue('Ahmed Walid');
  });

  it('exports the current artboard as a PNG download', async () => {
    const blob = new Blob(['x']);
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(blob);
    vi.mocked(renderArtboardModule.renderArtboardToBlob).mockReturnValue(vi.fn());

    render(<Editor />);

    fireEvent.click(screen.getByRole('button', { name: 'Export PNG' }));

    await vi.waitFor(() => {
      expect(downloadModule.downloadBlob).toHaveBeenCalledWith(
        blob,
        expect.stringMatching(/\.png$/),
      );
    });
  });
});

describe('Editor with a brand kit', () => {
  const brand = {
    name: 'Ahmed Walid',
    headline: 'I design landing pages',
    avatarUrl: null,
    logoUrl: '/api/brand-kit/image/logo?v=1',
    accentColor: '#16a34a',
    theme: 'dark' as const,
  };

  it('prefills every cover from the kit', () => {
    render(<Editor brand={brand} />);
    expect(screen.getByLabelText('Name')).toHaveValue('Ahmed Walid');
    expect(screen.getByLabelText('Offer')).toHaveValue('I design landing pages');
    expect(screen.getByLabelText('Theme')).toHaveValue('dark');
    expect(screen.getAllByTestId('cover-logo').length).toBeGreaterThan(0);
  });

  it('lets a cover hide the logo without touching the kit', () => {
    render(<Editor brand={brand} />);
    fireEvent.click(screen.getByLabelText('Show logo'));
    expect(screen.queryAllByTestId('cover-logo')).toHaveLength(0);
    expect(brand.logoUrl).toBe('/api/brand-kit/image/logo?v=1');
  });

  it('reopens a saved design: its template and fields, defaults for anything missing', async () => {
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(
      new Blob(['png'], { type: 'image/png' }),
    );
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <Editor
        initialDesign={{ templateId: 'book-a-call', fields: { name: 'Ahmed', context: 'Audit' } }}
        onSubmit={onSubmit}
        submitLabel="Save changes"
      />,
    );

    expect(screen.getByRole('radio', { name: 'Book a call' })).toBeChecked();
    expect(screen.getByLabelText('Name')).toHaveValue('Ahmed');
    expect(screen.getByLabelText('Context')).toHaveValue('Audit');
    expect(screen.getByLabelText('Duration')).toHaveValue('30 min');

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const [, design] = onSubmit.mock.calls[0]!;
    expect(design.templateId).toBe('book-a-call');
    expect(design.fields).toMatchObject({ name: 'Ahmed', context: 'Audit', duration: '30 min' });
  });

  it('starts from defaults when the saved template no longer exists', () => {
    render(<Editor initialDesign={{ templateId: 'retired', fields: { name: 'x' } }} />);
    expect(screen.getByRole('radio', { name: 'Intro' })).toBeChecked();
  });
});
