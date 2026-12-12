import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Product } from './Product';
import type { ProductFields } from './types';

const fields: ProductFields = {
  accentColor: '#f97316',
  theme: 'light',
  destination: { label: 'linqlet.com/app', visible: true },
  screenshotUrl: null,
  productName: 'Linqlet',
  tagline: 'Covers that look like you made them',
};

describe('Product template', () => {
  it('renders the product name, tagline and destination badge', () => {
    render(<Product fields={fields} />);

    expect(screen.getByText('Linqlet')).toBeInTheDocument();
    expect(screen.getByText('Covers that look like you made them')).toBeInTheDocument();
    expect(screen.getByText('linqlet.com/app')).toBeInTheDocument();
  });

  it('renders the uploaded screenshot when one is set', () => {
    render(<Product fields={{ ...fields, screenshotUrl: 'https://example.com/shot.png' }} />);

    expect(screen.getByRole('img', { name: 'Linqlet' })).toHaveAttribute(
      'src',
      'https://example.com/shot.png',
    );
  });
});
