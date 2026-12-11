import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Intro } from './Intro';
import type { IntroFields } from './types';

const fields: IntroFields = {
  accentColor: '#4f46e5',
  theme: 'light',
  destination: { label: 'cal.com/ahmed', visible: true },
  avatarUrl: null,
  name: 'Ahmed Walid',
  offer: 'I help teams ship faster',
};

describe('Intro template', () => {
  it('renders the name, offer and destination badge', () => {
    render(<Intro fields={fields} />);

    expect(screen.getByText('Ahmed Walid')).toBeInTheDocument();
    expect(screen.getByText('I help teams ship faster')).toBeInTheDocument();
    expect(screen.getByText('cal.com/ahmed')).toBeInTheDocument();
  });

  it('hides the destination badge when the user turns it off', () => {
    render(
      <Intro fields={{ ...fields, destination: { ...fields.destination, visible: false } }} />,
    );

    expect(screen.queryByText('cal.com/ahmed')).not.toBeInTheDocument();
  });
});
