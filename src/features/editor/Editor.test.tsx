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
