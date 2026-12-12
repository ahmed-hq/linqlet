import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PhotoDropzone } from './PhotoDropzone';

const png = new File(['x'], 'me.png', { type: 'image/png' });
const gif = new File(['x'], 'me.gif', { type: 'image/gif' });

describe('PhotoDropzone', () => {
  it('hands over a picked PNG, JPEG or WebP', () => {
    const onFile = vi.fn();
    render(<PhotoDropzone onFile={onFile} />);

    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [png] } });

    expect(onFile).toHaveBeenCalledWith(png);
  });

  it('takes a dropped photo', () => {
    const onFile = vi.fn();
    render(<PhotoDropzone onFile={onFile} />);

    fireEvent.drop(screen.getByText(/drop a photo here/i), { dataTransfer: { files: [png] } });

    expect(onFile).toHaveBeenCalledWith(png);
  });

  it('refuses other file types with a message, picked or dropped', () => {
    const onFile = vi.fn();
    render(<PhotoDropzone onFile={onFile} />);

    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [gif] } });
    expect(screen.getByRole('alert')).toHaveTextContent('PNG, JPEG or WebP');

    fireEvent.drop(screen.getByText(/drop a photo here/i), { dataTransfer: { files: [gif] } });
    expect(onFile).not.toHaveBeenCalled();
  });

  it('clears the message once a valid photo arrives', () => {
    render(<PhotoDropzone onFile={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [gif] } });
    fireEvent.change(screen.getByLabelText('Cover photo'), { target: { files: [png] } });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers a compact "Change photo" button', () => {
    const onFile = vi.fn();
    render(<PhotoDropzone onFile={onFile} compact />);

    expect(screen.getByText('Change photo')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Change photo file'), { target: { files: [png] } });
    expect(onFile).toHaveBeenCalledWith(png);
  });
});
