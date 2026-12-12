import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { visit } from '@/test/api';
import { Link } from './Link';
import { matchPath, navigate, useLocation } from './router';

function Where() {
  const { pathname, search } = useLocation();
  return (
    <p>
      at {pathname}
      {search.size ? `?${search}` : ''}
    </p>
  );
}

describe('matchPath', () => {
  it('matches exact segments and pulls out params', () => {
    expect(matchPath('/app/links', '/app/links')).toEqual({});
    expect(matchPath('/app/links/:id', '/app/links/a%20b')).toEqual({ id: 'a b' });
    expect(matchPath('/app/links/:id', '/app/links')).toBeNull();
    expect(matchPath('/app/links/:id', '/app/links/a/edit')).toBeNull();
    expect(matchPath('/app/links/new', '/app/links/abc')).toBeNull();
  });
});

describe('navigation', () => {
  it('updates the URL and re-renders, and back works', async () => {
    visit('/app/links');
    render(<Where />);
    expect(screen.getByText('at /app/links')).toBeInTheDocument();

    act(() => navigate('/app/settings'));
    expect(screen.getByText('at /app/settings')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/settings');

    act(() => navigate('/app/links?q=cal', { replace: true }));
    expect(screen.getByText('at /app/links?q=cal')).toBeInTheDocument();

    await act(async () => {
      window.history.back();
      await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
    });
    expect(screen.getByText('at /app/links')).toBeInTheDocument();
  });

  it('Link navigates in-app on a plain click and leaves modified clicks to the browser', () => {
    visit('/app/links');
    render(
      <>
        <Link href="/app/settings">Settings</Link>
        <Where />
      </>,
    );
    const link = screen.getByRole('link', { name: 'Settings' });
    expect(link).toHaveAttribute('href', '/app/settings');

    fireEvent.click(link, { metaKey: true });
    expect(screen.getByText('at /app/links')).toBeInTheDocument();

    fireEvent.click(link);
    expect(screen.getByText('at /app/settings')).toBeInTheDocument();
  });
});
