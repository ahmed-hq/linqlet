import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ImageCropper } from './ImageCropper';
import * as cropImageModule from './cropImage';

vi.mock('./cropImage', () => ({ cropImageToDataUrl: vi.fn() }));

describe('ImageCropper', () => {
  it('crops the loaded image at the current zoom and hands the result back', () => {
    vi.mocked(cropImageModule.cropImageToDataUrl).mockReturnValue('data:image/png;base64,cropped');
    const onCropped = vi.fn();
    const onCancel = vi.fn();

    render(
      <ImageCropper
        src="blob:raw-upload"
        aspect={1}
        outputWidth={320}
        outputHeight={320}
        onCropped={onCropped}
        onCancel={onCancel}
      />,
    );

    const image = screen.getByTestId('crop-source-image');
    Object.defineProperty(image, 'naturalWidth', { value: 800, configurable: true });
    Object.defineProperty(image, 'naturalHeight', { value: 400, configurable: true });
    fireEvent.load(image);

    fireEvent.change(screen.getByLabelText('Zoom'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));

    expect(cropImageModule.cropImageToDataUrl).toHaveBeenCalledWith(
      image,
      expect.objectContaining({ aspect: 1, zoom: 2, outputWidth: 320, outputHeight: 320 }),
    );
    expect(onCropped).toHaveBeenCalledWith('data:image/png;base64,cropped');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('calls onCancel without cropping when the user backs out', () => {
    const onCropped = vi.fn();
    const onCancel = vi.fn();

    render(
      <ImageCropper
        src="blob:raw-upload"
        aspect={1}
        outputWidth={320}
        outputHeight={320}
        onCropped={onCropped}
        onCancel={onCancel}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalled();
    expect(onCropped).not.toHaveBeenCalled();
  });
});
