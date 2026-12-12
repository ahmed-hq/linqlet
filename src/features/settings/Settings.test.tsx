import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calls, json, mockApi } from '@/test/api';
import { Settings } from './Settings';

vi.mock('./avatarImage', () => ({
  toAvatarDataUrl: vi.fn(async () => 'data:image/jpeg;base64,face'),
}));

const USER = { id: 'u1', name: 'Ahmed', email: 'a@example.com', image: null };

describe('Settings', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows name, photo and email, and nothing about a brand kit', () => {
    mockApi({});
    render(<Settings user={USER} onChanged={vi.fn()} />);
    expect(screen.getByLabelText('Name')).toHaveValue('Ahmed');
    expect(screen.getByText('a@example.com')).toBeInTheDocument();
    expect(screen.getByText('Add photo')).toBeInTheDocument();
    expect(screen.queryByText(/brand kit/i)).not.toBeInTheDocument();
  });

  it('saves a new name', async () => {
    const spy = mockApi({ 'POST /api/auth/update-user': () => json({ status: true }) });
    const onChanged = vi.fn();
    render(<Settings user={USER} onChanged={onChanged} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ahmed W' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Name saved.')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
    const [, init] = calls(spy, 'POST', '/api/auth/update-user')[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({ name: 'Ahmed W' });
  });

  it('saves a photo as a small image, and removes it', async () => {
    const spy = mockApi({ 'POST /api/auth/update-user': () => json({ status: true }) });
    const { rerender } = render(<Settings user={USER} onChanged={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Profile photo'), {
      target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] },
    });
    expect(await screen.findByText('Photo saved.')).toBeInTheDocument();
    expect(JSON.parse(String(calls(spy, 'POST', '/api/auth/update-user')[0]![1]?.body))).toEqual({
      image: 'data:image/jpeg;base64,face',
    });

    rerender(
      <Settings user={{ ...USER, image: 'data:image/jpeg;base64,face' }} onChanged={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(calls(spy, 'POST', '/api/auth/update-user')).toHaveLength(2));
    expect(JSON.parse(String(calls(spy, 'POST', '/api/auth/update-user')[1]![1]?.body))).toEqual({
      image: null,
    });
  });

  it('signs out', async () => {
    const spy = mockApi({ 'POST /api/auth/sign-out': () => json({ success: true }) });
    const onChanged = vi.fn();
    render(<Settings user={USER} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls(spy, 'POST', '/api/auth/sign-out')).toHaveLength(1);
  });

  it('deletes the account only after confirming', async () => {
    const spy = mockApi({ 'DELETE /api/account': () => json({ ok: true }) });
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const onChanged = vi.fn();
    render(<Settings user={USER} onChanged={onChanged} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(calls(spy, 'DELETE', '/api/account')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(calls(spy, 'DELETE', '/api/account')).toHaveLength(1);
  });
});
