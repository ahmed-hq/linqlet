import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Proposal } from './Proposal';
import type { ProposalFields } from './types';

const fields: ProposalFields = {
  accentColor: '#0ea5e9',
  theme: 'light',
  destination: { label: 'notion.so/ahmed', visible: true },
  avatarUrl: null,
  title: 'Q2 Growth Proposal',
  subtitle: 'For the marketing team',
  name: 'Ahmed Walid',
};

describe('Proposal template', () => {
  it('renders the title, subtitle, small avatar, name and destination badge', () => {
    render(<Proposal fields={fields} />);

    expect(screen.getByText('Q2 Growth Proposal')).toBeInTheDocument();
    expect(screen.getByText('For the marketing team')).toBeInTheDocument();
    expect(screen.getByText('Ahmed Walid')).toBeInTheDocument();
    expect(screen.getByText('notion.so/ahmed')).toBeInTheDocument();
  });
});
