import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignIn } from './SignIn';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('SignIn', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends a code, then signs in with it', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ success: true }))
      .mockResolvedValueOnce(json({ token: 't' }));
    const onSignedIn = vi.fn();
    render(<SignIn googleEnabled onSignedIn={onSignedIn} />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Email me a code' }));

    const code = await screen.findByLabelText('Code');
    fireEvent.change(code, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(onSignedIn).toHaveBeenCalled());
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/api/auth/email-otp/send-verification-otp');
    expect(JSON.parse(String(fetchSpy.mock.calls[1]?.[1]?.body))).toEqual({
      email: 'a@example.com',
      otp: '123456',
    });
  });

  it('shows a clear error for a wrong code', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ success: true }))
      .mockResolvedValueOnce(json({ code: 'INVALID_OTP', message: 'Invalid OTP' }, 400));
    render(<SignIn googleEnabled={false} onSignedIn={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Email me a code' }));
    fireEvent.change(await screen.findByLabelText('Code'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent("That code isn't right");
  });
});
