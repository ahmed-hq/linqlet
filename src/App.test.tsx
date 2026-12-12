import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the cover editor', () => {
    render(<App />);

    expect(screen.getByRole('button', { name: 'Export PNG' })).toBeInTheDocument();
  });
});
