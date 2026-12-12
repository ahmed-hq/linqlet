import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DestinationBadge } from './DestinationBadge';

describe('DestinationBadge', () => {
  it('shows the destination label when visible', () => {
    render(
      <DestinationBadge destination={{ label: 'cal.com/ahmed', visible: true }} theme="light" />,
    );

    expect(screen.getByText('cal.com/ahmed')).toBeInTheDocument();
  });

  it('renders nothing when the user has hidden it', () => {
    const { container } = render(
      <DestinationBadge destination={{ label: 'cal.com/ahmed', visible: false }} theme="light" />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
