import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

function mockMe(body: unknown) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

describe('App', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows sign-in when signed out, with Google only when configured', async () => {
    mockMe({ user: null, providers: { google: false, emailOtp: true } });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Email me a code' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument();
  });

  it('shows the create flow when signed in', async () => {
    mockMe({
      user: { id: 'u1', name: 'Ahmed', email: 'a@example.com', image: null },
      providers: { google: true, emailOtp: true },
    });
    render(<App />);
    expect(await screen.findByText('Paste your link')).toBeInTheDocument();
    expect(screen.getByText('a@example.com')).toBeInTheDocument();
  });
});
