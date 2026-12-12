import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Reports } from './Reports';

const REPORT = {
  id: 'r1-abcdefgh',
  slug: 'bad-link',
  reason: 'phishing',
  details: 'fake login page',
  reporterEmail: null,
  status: 'open',
  createdAt: '2026-12-12T00:00:00.000Z',
  link: {
    id: 'link_1',
    destinationUrl: 'https://notion.site/x',
    status: 'active',
    ownerId: 'user_1',
    ownerEmail: 'owner@example.com',
  },
};

describe('Reports', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists open reports and turns a link off', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const body = String(input) === '/api/admin/reports' ? { reports: [REPORT] } : { ok: true };
      return new Response(JSON.stringify(body));
    });
    render(<Reports />);
    expect(await screen.findByText('/bad-link')).toBeInTheDocument();
    expect(screen.getByText('Owner owner@example.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Turn off link' }));
    await vi.waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/admin/links/link_1/disable',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
  });
});
