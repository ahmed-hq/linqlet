import type { ReactNode } from 'react';
import type { User } from '@/lib/api';
import { Avatar } from '@/lib/Avatar';
import { Link } from '@/lib/Link';
import { useLocation } from '@/lib/router';

interface AppShellProps {
  user: User;
  isAdmin: boolean;
  children: ReactNode;
}

/** LNK-16: one bar on every signed-in screen: Links, Settings, and Reports for admins. */
export function AppShell({ user, isAdmin, children }: AppShellProps) {
  const { pathname } = useLocation();
  const items = [
    { href: '/app/links', label: 'Links' },
    { href: '/app/settings', label: 'Settings' },
    ...(isAdmin ? [{ href: '/app/reports', label: 'Reports' }] : []),
  ];

  return (
    <div className="app">
      <header className="topbar">
        <nav className="nav" aria-label="Main">
          <Link className="brand" href="/app/links">
            Linqlet
          </Link>
          {items.map((item) => (
            <Link
              key={item.href}
              className="nav-item"
              href={item.href}
              aria-current={
                pathname === item.href || pathname.startsWith(`${item.href}/`) ? 'page' : undefined
              }
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="topbar-end">
          {pathname !== '/app/links/new' && (
            <Link className="button-link primary" href="/app/links/new">
              New link
            </Link>
          )}
          <Link className="avatar-link" href="/app/settings" aria-label={`Account: ${user.email}`}>
            <Avatar user={user} />
          </Link>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
