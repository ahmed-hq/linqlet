import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const ME = {
  user: { id: 'u1', name: 'Ahmed', email: 'a@example.com', image: null },
  providers: { google: true, emailOtp: true },
};

function mockApi(routes: Record<string, unknown>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = String(input);
    const body = routes[path] ?? { error: 'not_found' };
    return new Response(JSON.stringify(body), {
      status: routes[path] ? 200 : 404,
      headers: { 'content-type': 'application/json' },
    });
  });
}

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows sign-in when signed out, with Google only when configured', async () => {
    mockApi({ '/api/me': { user: null, providers: { google: false, emailOtp: true } } });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Email me a code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
  });

  it('lands on the links dashboard when signed in, and its empty state leads into create', async () => {
    mockApi({
      '/api/me': ME,
      '/api/links': { links: [] },
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make your first link' }));
    expect(await screen.findByText('Paste your link')).toBeInTheDocument();
    expect(screen.getByText('a@example.com')).toBeInTheDocument();
  });

  it('has no brand kit: nothing to set up, and no menu item for it', async () => {
    mockApi({ '/api/me': ME, '/api/links': { links: [] } });
    render(<App />);
    expect(await screen.findByText('Your links live here')).toBeInTheDocument();
    expect(screen.queryByText(/brand kit/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Brand kit' })).not.toBeInTheDocument();
  });

  it('shows Reports in the menu only for admins', async () => {
    mockApi({
      '/api/me': { ...ME, isAdmin: true },
    });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Reports' })).toBeInTheDocument();
  });
});
