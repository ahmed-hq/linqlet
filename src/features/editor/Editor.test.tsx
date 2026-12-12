import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Editor } from './Editor';
import * as cropImageModule from './cropImage';
import * as exportCoverModule from './exportCover';
import * as renderArtboardModule from './renderArtboardToBlob';
import * as downloadModule from './download';

vi.mock('./cropImage', () => ({ cropImageToDataUrl: vi.fn() }));
vi.mock('./exportCover', () => ({ exportCover: vi.fn() }));
vi.mock('./renderArtboardToBlob', () => ({ renderArtboardToBlob: vi.fn() }));
vi.mock('./download', () => ({ downloadBlob: vi.fn() }));

const PHOTO = 'data:image/png;base64,photo';
const photoFile = new File(['x'], 'me.png', { type: 'image/png' });

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:raw-upload');
  URL.revokeObjectURL = vi.fn();
  vi.mocked(cropImageModule.cropImageToDataUrl).mockReturnValue(PHOTO);
  vi.mocked(renderArtboardModule.renderArtboardToBlob).mockReturnValue(vi.fn());
});

/** Pick a file, then accept the crop. */
function choosePhoto(label = 'Cover photo') {
  fireEvent.change(screen.getByLabelText(label), { target: { files: [photoFile] } });
  fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
}

describe('Editor', () => {
  it('starts with just a big photo upload area: no template picker, no fields', () => {
    render(<Editor />);

    expect(screen.getByText(/drop a photo here/i)).toBeInTheDocument();
    expect(screen.queryByText('Template')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export PNG' })).not.toBeInTheDocument();
  });

  it('crops a picked photo at 1200x630, then shows the cover with the destination badge', () => {
    render(<Editor destinationLabel="cal.com/ahmed" />);

    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [photoFile] } });
    expect(screen.getByTestId('crop-source-image')).toHaveAttribute('src', 'blob:raw-upload');
    fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));

    expect(cropImageModule.cropImageToDataUrl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ aspect: 1200 / 630, outputWidth: 1200, outputHeight: 630 }),
    );
    expect(screen.getAllByAltText('Your cover')[0]).toHaveAttribute('src', PHOTO);
    expect(screen.getAllByText('cal.com/ahmed').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Export PNG' })).toBeEnabled();
  });

  it('goes back to the upload area when the crop is cancelled', () => {
    render(<Editor />);

    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [photoFile] } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByText(/drop a photo here/i)).toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:raw-upload');
  });

  it('"Change photo" redoes the photo', () => {
    render(<Editor />);
    choosePhoto();

    vi.mocked(cropImageModule.cropImageToDataUrl).mockReturnValue('data:image/png;base64,second');
    choosePhoto('Change photo file');

    expect(screen.getAllByAltText('Your cover')[0]).toHaveAttribute(
      'src',
      'data:image/png;base64,second',
    );
  });

  it('shows the badge by default and lets the user hide it', () => {
    render(<Editor destinationLabel="cal.com/ahmed" />);
    choosePhoto();

    const toggle = screen.getByRole('checkbox', { name: /where the link goes/i });
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);

    // Only the label next to the toggle is left.
    expect(screen.queryAllByText('cal.com/ahmed')).toHaveLength(0);
  });

  it('downloads the cover as a PNG when nothing takes the submit', async () => {
    const blob = new Blob(['x']);
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(blob);
    render(<Editor />);
    choosePhoto();

    fireEvent.click(screen.getByRole('button', { name: 'Export PNG' }));

    await vi.waitFor(() =>
      expect(downloadModule.downloadBlob).toHaveBeenCalledWith(blob, 'cover.png'),
    );
  });

  it('submits the cover with a photo-only design, and shows a failure under the button', async () => {
    const blob = new Blob(['png'], { type: 'image/png' });
    vi.mocked(exportCoverModule.exportCover).mockResolvedValue(blob);
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new Error('The cover is over 5 MB.'))
      .mockResolvedValue(undefined);
    render(
      <Editor destinationLabel="cal.com/ahmed" onSubmit={onSubmit} submitLabel="Create link" />,
    );
    choosePhoto();

    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The cover is over 5 MB.');

    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    expect(onSubmit).toHaveBeenLastCalledWith(blob, {
      templateId: 'plain-upload',
      fields: { imageUrl: PHOTO, destination: { label: 'cal.com/ahmed', visible: true } },
    });
  });

  describe('editing a saved cover', () => {
    it('reopens its photo and badge setting, with the badge text from the current destination', () => {
      render(
        <Editor
          destinationLabel="cal.com/new"
          initialDesign={{
            templateId: 'plain-upload',
            fields: {
              imageUrl: PHOTO,
              destination: { label: 'cal.com/old', visible: false },
              theme: 'dark',
              accentColor: '#000',
            },
          }}
        />,
      );

      expect(screen.getAllByAltText('Your cover')[0]).toHaveAttribute('src', PHOTO);
      expect(screen.getByRole('checkbox', { name: /where the link goes/i })).not.toBeChecked();
      expect(screen.getByText(/cal\.com\/new/)).toBeInTheDocument();
    });

    it.each([
      ['an old template', { templateId: 'intro', fields: { name: 'Ahmed' } }],
      [
        'a photo design with no usable image',
        { templateId: 'plain-upload', fields: { imageUrl: null } },
      ],
      ['no saved design', null],
    ])('for %s: shows the current cover and asks for a photo to replace it', (_name, design) => {
      render(<Editor initialDesign={design} currentCoverUrl="/c/abc/2.png" />);

      expect(screen.getByAltText('Current cover')).toHaveAttribute('src', '/c/abc/2.png');
      expect(screen.getByText(/choose a photo to replace this cover/i)).toBeInTheDocument();
      expect(screen.getByLabelText('Cover photo')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Export PNG' })).not.toBeInTheDocument();
    });

    it('replaces an old cover once a photo is chosen', () => {
      render(
        <Editor
          initialDesign={{ templateId: 'intro', fields: {} }}
          currentCoverUrl="/c/abc/2.png"
          submitLabel="Save changes"
        />,
      );
      choosePhoto();

      expect(screen.queryByAltText('Current cover')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    });
  });
});
