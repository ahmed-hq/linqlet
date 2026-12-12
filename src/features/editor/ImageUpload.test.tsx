import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ImageUpload } from './ImageUpload';

vi.mock('./ImageCropper', () => ({
  ImageCropper: ({
    onCropped,
    onCancel,
  }: {
    onCropped: (url: string) => void;
    onCancel: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => onCropped('data:image/png;base64,cropped')}>
        stub-crop
      </button>
      <button type="button" onClick={onCancel}>
        stub-cancel
      </button>
    </div>
  ),
}));

beforeEach(() => {
  URL.createObjectURL = vi.fn().mockReturnValue('blob:fake');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ImageUpload', () => {
  it('opens the cropper after a file is chosen, and reports the cropped result', () => {
    const onChange = vi.fn();
    render(
      <ImageUpload
        label="Avatar"
        value={null}
        aspect={1}
        outputWidth={320}
        outputHeight={320}
        onChange={onChange}
      />,
    );

    const file = new File(['bytes'], 'photo.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Avatar'), { target: { files: [file] } });

    expect(screen.getByRole('button', { name: 'stub-crop' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'stub-crop' }));

    expect(onChange).toHaveBeenCalledWith('data:image/png;base64,cropped');
    expect(screen.queryByRole('button', { name: 'stub-crop' })).not.toBeInTheDocument();
  });

  it('closes the cropper without changing the value when cancelled', () => {
    const onChange = vi.fn();
    render(
      <ImageUpload
        label="Avatar"
        value={null}
        aspect={1}
        outputWidth={320}
        outputHeight={320}
        onChange={onChange}
      />,
    );

    const file = new File(['bytes'], 'photo.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Avatar'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'stub-cancel' }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'stub-cancel' })).not.toBeInTheDocument();
  });

  it('lets the user remove an already-set image', () => {
    const onChange = vi.fn();
    render(
      <ImageUpload
        label="Avatar"
        value="data:image/png;base64,existing"
        aspect={1}
        outputWidth={320}
        outputHeight={320}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(onChange).toHaveBeenCalledWith(null);
  });
});
