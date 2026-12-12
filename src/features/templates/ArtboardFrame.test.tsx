import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ArtboardFrame } from './ArtboardFrame';

describe('ArtboardFrame', () => {
  it('renders at the fixed 1200x630 X card size', () => {
    render(
      <ArtboardFrame accentColor="#4f46e5" theme="light">
        <p>content</p>
      </ArtboardFrame>,
    );

    const frame = screen.getByTestId('artboard-frame');
    expect(frame).toHaveStyle({ width: '1200px', height: '630px' });
  });

  it('passes the theme through as a data attribute', () => {
    render(
      <ArtboardFrame accentColor="#4f46e5" theme="dark">
        <p>content</p>
      </ArtboardFrame>,
    );

    expect(screen.getByTestId('artboard-frame')).toHaveAttribute('data-theme', 'dark');
  });

  it('renders its children', () => {
    render(
      <ArtboardFrame accentColor="#4f46e5" theme="light">
        <p>hello there</p>
      </ArtboardFrame>,
    );

    expect(screen.getByText('hello there')).toBeInTheDocument();
  });
});
