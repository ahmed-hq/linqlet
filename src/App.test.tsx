import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { json, LINK, mockApi, visit } from '@/test/api';

const USER = { id: 'u1', name: 'Ahmed', email: 'a@example.com', image: null };
const ME = { user: USER, providers: { google: true, emailOtp: true } };
const SIGNED_OUT = { user: null, providers: { google: false, emailOtp: true } };

describe('App', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows sign-in in place when signed out, with Google only when configured', async () => {
    visit('/app/links/l1');
    mockApi({ '/api/me': () => json(SIGNED_OUT) });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Email me a code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
    // The URL stays, so signing in lands where you meant to go.
    expect(window.location.pathname).toBe('/app/links/l1');
  });

  it('sends / to the app', async () => {
    visit('/');
    mockApi({ '/api/me': () => json(SIGNED_OUT) });
    render(<App />);
    await screen.findByRole('button', { name: 'Email me a code' });
    expect(window.location.pathname).toBe('/app');
  });

  it('onboards a new user straight into making their first link', async () => {
    visit('/app');
    mockApi({ '/api/me': () => json(ME), '/api/links': () => json({ links: [] }) });
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Make your first link' }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/links/new');
  });

  it('lands a returning user on their links, with Links and Settings in the nav', async () => {
    visit('/app');
    mockApi({ '/api/me': () => json(ME), '/api/links': () => json({ links: [LINK] }) });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Links' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/links');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Links' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument();
    expect(screen.queryByText(/brand kit/i)).not.toBeInTheDocument();
  });

  it('navigates between screens with real URLs', async () => {
    visit('/app/links');
    mockApi({ '/api/me': () => json(ME), '/api/links': () => json({ links: [LINK] }) });
    render(<App />);
    await screen.findByRole('heading', { name: 'Links' });

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/settings');

    fireEvent.click(screen.getByRole('link', { name: 'New link' }));
    expect(await screen.findByRole('heading', { name: 'New link' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/links/new');
  });

  it('shows Reports only to admins', async () => {
    visit('/app/reports');
    mockApi({
      '/api/me': () => json({ ...ME, isAdmin: true }),
      '/api/admin/reports': () => json({ reports: [] }),
    });
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('has a not-found page for unknown app URLs, and for Reports when not an admin', async () => {
    visit('/app/reports');
    mockApi({ '/api/me': () => json(ME) });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('opens a link page straight from its URL', async () => {
    visit('/app/links/l1');
    mockApi({
      '/api/me': () => json(ME),
      '/api/links/l1': () => json(LINK),
      '/api/links/l1/stats': () =>
        json({
          clicks: 0,
          cards: 0,
          firstClickAt: null,
          lastClickAt: null,
          lastCardAt: null,
          daily: [],
          countries: [],
          referrers: [],
        }),
    });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Book a call' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/No clicks yet/)).toBeInTheDocument());
  });
});
