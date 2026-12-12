import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PreviewFrames } from './PreviewFrames';

describe('PreviewFrames', () => {
  it('renders one labelled, approximate preview per supported platform', () => {
    render(<PreviewFrames domain="linqlet.com" renderCover={() => <p>the cover</p>} />);

    for (const platform of ['X post', 'X DM', 'iMessage', 'LinkedIn', 'Slack']) {
      expect(screen.getByText(platform)).toBeInTheDocument();
    }
    expect(screen.getAllByText('preview')).toHaveLength(5);
    expect(screen.getAllByText('the cover')).toHaveLength(5);
    expect(screen.getAllByText('linqlet.com')).toHaveLength(5);
  });
});
