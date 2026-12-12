import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PlainUpload } from './PlainUpload';
import type { PlainUploadFields } from './types';

const fields: PlainUploadFields = {
  destination: { label: 'figma.com/file/ahmed', visible: true },
  imageUrl: 'https://example.com/photo.png',
};

describe('PlainUpload', () => {
  it('renders the photo full-bleed and the destination badge on top', () => {
    render(<PlainUpload fields={fields} />);

    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/photo.png');
    expect(screen.getByText('figma.com/file/ahmed')).toBeInTheDocument();
  });

  it('leaves the badge off when the user hid it', () => {
    render(
      <PlainUpload
        fields={{ ...fields, destination: { ...fields.destination, visible: false } }}
      />,
    );

    expect(screen.queryByText('figma.com/file/ahmed')).not.toBeInTheDocument();
  });
});
