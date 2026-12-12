import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BookACall } from './BookACall';
import type { BookACallFields } from './types';

const fields: BookACallFields = {
  accentColor: '#16a34a',
  theme: 'light',
  destination: { label: 'cal.com/ahmed', visible: true },
  avatarUrl: null,
  name: 'Ahmed Walid',
  duration: '30 min',
  context: 'Strategy call with Ahmed',
};

describe('BookACall template', () => {
  it('renders the booking headline, duration/context line and destination badge', () => {
    render(<BookACall fields={fields} />);

    expect(screen.getByText('Book a call')).toBeInTheDocument();
    expect(screen.getByText('30 min · Strategy call with Ahmed')).toBeInTheDocument();
    expect(screen.getByText('cal.com/ahmed')).toBeInTheDocument();
  });
});
