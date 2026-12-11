import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar } from './Avatar';

describe('Avatar', () => {
  it('renders the image when a src is given', () => {
    render(<Avatar src="https://example.com/a.png" name="Ahmed Walid" size={160} theme="light" />);

    expect(screen.getByRole('img', { name: 'Ahmed Walid' })).toHaveAttribute(
      'src',
      'https://example.com/a.png',
    );
  });

  it('falls back to initials from the name when there is no image', () => {
    render(<Avatar src={null} name="Ahmed Walid" size={160} theme="light" />);

    expect(screen.getByText('AW')).toBeInTheDocument();
  });

  it('falls back to a single initial for a one-word name', () => {
    render(<Avatar src={null} name="Madonna" size={160} theme="light" />);

    expect(screen.getByText('M')).toBeInTheDocument();
  });
});
