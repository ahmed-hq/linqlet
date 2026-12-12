import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const ME = {
  user: { id: 'u1', name: 'Ahmed', email: 'a@example.com', image: null },
  providers: { google: true, emailOtp: true },
};

const KIT = {
  name: 'Ahmed Walid',
  handle: 'ahmed',
  headline: 'I design landing pages',
  avatarKey: null,
  logoKey: null,
  avatarUrl: null,
  logoUrl: null,
  accentColor: '#16a34a',
  theme: 'light',
  updatedAt: '2026-12-12T00:00:00.000Z',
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
    window.localStorage.clear();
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
      '/api/brand-kit': { kit: KIT, profile: { name: 'Ahmed', image: null } },
      '/api/links': { links: [] },
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make your first link' }));
    expect(await screen.findByText('Paste your link')).toBeInTheDocument();
    expect(screen.getByText('a@example.com')).toBeInTheDocument();
  });

  it('offers brand kit setup on first run, prefilled from the profile, and can skip it', async () => {
    mockApi({
      '/api/me': ME,
      '/api/brand-kit': { kit: null, profile: { name: 'Ahmed G', image: null } },
      '/api/links': { links: [] },
    });
    render(<App />);
    expect(await screen.findByText('Set up your brand kit')).toBeInTheDocument();
    expect(screen.getByLabelText('Your name')).toHaveValue('Ahmed G');

    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText('Your links live here')).toBeInTheDocument();
    expect(window.localStorage.getItem('linqlet.brandKitSkipped')).toBe('1');
  });

  it('shows Reports in the menu only for admins', async () => {
    mockApi({
      '/api/me': { ...ME, isAdmin: true },
      '/api/brand-kit': { kit: KIT, profile: { name: 'Ahmed', image: null } },
    });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Reports' })).toBeInTheDocument();
  });
});
