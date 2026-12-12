import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrandKitForm } from './BrandKitForm';

function mockSave(status = 200, body: unknown = undefined) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
    const sent = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const reply = body ?? { kit: { ...sent, avatarUrl: null, logoUrl: null, updatedAt: 'now' } };
    return new Response(JSON.stringify(reply), { status });
  });
}

describe('BrandKitForm', () => {
  afterEach(() => vi.restoreAllMocks());

  it('prefills from the Google profile and saves with the profile photo', async () => {
    const fetchSpy = mockSave();
    const onSaved = vi.fn();
    render(
      <BrandKitForm
        firstRun
        data={{
          kit: null,
          profile: { name: 'Ahmed', image: 'https://lh3.googleusercontent.com/a' },
        }}
        onSaved={onSaved}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Your name')).toHaveValue('Ahmed');
    expect(screen.getByText('Using your Google photo.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/What you do/), {
      target: { value: 'I design landing pages' },
    });
    fireEvent.change(screen.getByLabelText(/X handle/), { target: { value: '@ahmed_hq' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save brand kit' }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('/api/brand-kit');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      name: 'Ahmed',
      headline: 'I design landing pages',
      handle: '@ahmed_hq',
      avatarFromProfile: true,
      theme: 'light',
    });
  });

  it('flags an invalid X handle', () => {
    render(
      <BrandKitForm
        data={{ kit: null, profile: { name: 'A', image: null } }}
        onSaved={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText(/X handle/), { target: { value: 'not valid!' } });
    expect(screen.getByRole('alert')).toHaveTextContent('letters, numbers and _');
    expect(screen.getByRole('button', { name: 'Save brand kit' })).toBeDisabled();
  });

  it('shows the server message when saving fails', async () => {
    mockSave(429, {
      error: 'rate_limited',
      message: "You're going a bit fast. Try again in 5 minutes.",
    });
    render(
      <BrandKitForm
        data={{ kit: null, profile: { name: 'A', image: null } }}
        onSaved={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save brand kit' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 5 minutes');
  });
});
