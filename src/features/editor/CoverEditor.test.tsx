import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CardPreview } from './CardPreview';
import { CoverPhotoField } from './CoverPhotoField';
import { useCover, type SavedDesign } from './useCover';
import * as cropImageModule from './cropImage';
import * as exportCoverModule from './exportCover';
import * as renderArtboardModule from './renderArtboardToBlob';

vi.mock('./cropImage', () => ({ cropImageToDataUrl: vi.fn() }));
vi.mock('./exportCover', () => ({ exportCover: vi.fn() }));
vi.mock('./renderArtboardToBlob', () => ({ renderArtboardToBlob: vi.fn() }));

const PHOTO = 'data:image/png;base64,photo';
const photoFile = new File(['x'], 'me.png', { type: 'image/png' });

/** The cover as the link pages use it: the control in the form, the artboard in the preview. */
function Harness({
  label = 'cal.com/ahmed',
  initialDesign,
  currentCoverUrl,
}: {
  label?: string;
  initialDesign?: SavedDesign | null;
  currentCoverUrl?: string;
}) {
  const cover = useCover({ destinationLabel: label, initialDesign });
  const [result, setResult] = useState<string>('');
  return (
    <>
      <CoverPhotoField
        cover={cover}
        destinationLabel={label}
        hasOldCover={Boolean(currentCoverUrl) && !cover.fields}
      />
      <CardPreview
        cover={cover}
        title="Book a call"
        description="Grab 15 minutes"
        domain="linqlet.com"
        currentCoverUrl={currentCoverUrl}
      />
      <p>changed: {String(cover.changed)}</p>
      <button
        type="button"
        onClick={() =>
          cover.exportCover().then(
            ({ design }) => setResult(JSON.stringify(design)),
            (error: Error) => setResult(error.message),
          )
        }
      >
        Export
      </button>
      <output>{result}</output>
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => 'blob:raw-upload');
  URL.revokeObjectURL = vi.fn();
  vi.mocked(cropImageModule.cropImageToDataUrl).mockReturnValue(PHOTO);
  vi.mocked(renderArtboardModule.renderArtboardToBlob).mockReturnValue(vi.fn());
  vi.mocked(exportCoverModule.exportCover).mockResolvedValue(new Blob(['png']));
});

function choosePhoto(label = 'Cover photo') {
  fireEvent.change(screen.getByLabelText(label), { target: { files: [photoFile] } });
  fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
}

describe('cover editor', () => {
  it('starts with a photo upload area and an empty preview', () => {
    render(<Harness />);
    expect(screen.getByText(/drop a photo here/i)).toBeInTheDocument();
    expect(screen.getByText('Your cover photo shows here')).toBeInTheDocument();
    expect(screen.queryByText('Template')).not.toBeInTheDocument();
  });

  it('crops a picked photo at 1200x630 and shows it live with the badge, title and description', () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [photoFile] } });
    expect(screen.getByTestId('crop-source-image')).toHaveAttribute('src', 'blob:raw-upload');
    fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));

    expect(cropImageModule.cropImageToDataUrl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ aspect: 1200 / 630, outputWidth: 1200, outputHeight: 630 }),
    );
    expect(screen.getAllByAltText('Your cover')[0]).toHaveAttribute('src', PHOTO);
    expect(screen.getAllByText('cal.com/ahmed').length).toBeGreaterThan(0);
    expect(screen.getByText('Book a call')).toBeInTheDocument();
    expect(screen.getByText('Grab 15 minutes')).toBeInTheDocument();
    expect(screen.getByText('changed: true')).toBeInTheDocument();
  });

  it('goes back to the upload area when the crop is cancelled', () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [photoFile] } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText(/drop a photo here/i)).toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:raw-upload');
  });

  it('"Change photo" redoes the photo', () => {
    render(<Harness />);
    choosePhoto();
    vi.mocked(cropImageModule.cropImageToDataUrl).mockReturnValue('data:image/png;base64,second');
    choosePhoto('Change photo file');
    expect(screen.getAllByAltText('Your cover')[0]).toHaveAttribute(
      'src',
      'data:image/png;base64,second',
    );
  });

  it('shows the badge by default and lets the user hide it', () => {
    render(<Harness />);
    choosePhoto();
    const toggle = screen.getByRole('checkbox', { name: /where the link goes/i });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    // Only the label next to the toggle is left.
    expect(screen.queryAllByText('cal.com/ahmed')).toHaveLength(0);
  });

  it('exports the cover with a photo-only design', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(await screen.findByText('Add a cover photo first.')).toBeInTheDocument();

    choosePhoto();
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await vi.waitFor(() =>
      expect(JSON.parse(screen.getByRole('status').textContent ?? '')).toEqual({
        templateId: 'plain-upload',
        fields: { imageUrl: PHOTO, destination: { label: 'cal.com/ahmed', visible: true } },
      }),
    );
  });

  describe('editing a saved cover', () => {
    it('reopens its photo and badge setting, with the badge text from the current destination', () => {
      render(
        <Harness
          label="cal.com/new"
          initialDesign={{
            templateId: 'plain-upload',
            fields: {
              imageUrl: PHOTO,
              destination: { label: 'cal.com/old', visible: false },
            },
          }}
        />,
      );
      expect(screen.getAllByAltText('Your cover')[0]).toHaveAttribute('src', PHOTO);
      expect(screen.getByRole('checkbox', { name: /where the link goes/i })).not.toBeChecked();
      expect(screen.getByText(/cal\.com\/new/)).toBeInTheDocument();
      // Reopening is not a change: saving a title alone keeps the cover.
      expect(screen.getByText('changed: false')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('checkbox', { name: /where the link goes/i }));
      expect(screen.getByText('changed: true')).toBeInTheDocument();
    });

    it.each([
      ['an old template', { templateId: 'intro', fields: { name: 'Ahmed' } }],
      [
        'a photo design with no usable image',
        { templateId: 'plain-upload', fields: { imageUrl: null } },
      ],
      ['no saved design', null],
    ])('for %s: shows the current cover and asks for a photo to replace it', (_name, design) => {
      render(<Harness initialDesign={design} currentCoverUrl="/c/abc/2.png" />);
      expect(screen.getByAltText('Current cover')).toHaveAttribute('src', '/c/abc/2.png');
      expect(screen.getByText(/choose a photo to replace this cover/i)).toBeInTheDocument();
      expect(screen.getByLabelText('Cover photo')).toBeInTheDocument();
      expect(screen.getByText('changed: false')).toBeInTheDocument();

      choosePhoto();
      expect(screen.queryByAltText('Current cover')).not.toBeInTheDocument();
      expect(screen.getByText('changed: true')).toBeInTheDocument();
    });
  });
});
