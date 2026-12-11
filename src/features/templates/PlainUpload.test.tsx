import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlainUpload } from './PlainUpload';
import type { PlainUploadFields } from './types';

const fields: PlainUploadFields = {
  accentColor: '#4f46e5',
  theme: 'light',
  destination: { label: 'figma.com/file/ahmed', visible: true },
  imageUrl: null,
};

describe('PlainUpload template', () => {
  it('shows an empty-state placeholder when no image is uploaded yet', () => {
    render(<PlainUpload fields={fields} />);

    expect(screen.getByText('Upload an image')).toBeInTheDocument();
  });

  it('renders the uploaded image full-bleed and the destination badge on top', () => {
    render(<PlainUpload fields={{ ...fields, imageUrl: 'https://example.com/photo.png' }} />);

    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/photo.png');
    expect(screen.getByText('figma.com/file/ahmed')).toBeInTheDocument();
  });
});
