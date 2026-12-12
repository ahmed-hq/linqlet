import { useCallback, useEffect, useState } from 'react';
import { Reports } from '@/features/admin/Reports';
import { SignIn } from '@/features/auth/SignIn';
import { CreateLink } from '@/features/links/CreateLink';
import { EditLink } from '@/features/links/EditLink';
import { LinkDetail } from '@/features/links/LinkDetail';
import { LinksPage } from '@/features/links/LinksPage';
import { Settings } from '@/features/settings/Settings';
import { AppShell } from '@/features/shell/AppShell';
import { getMe, listLinks, type Me } from '@/lib/api';
import { Link } from '@/lib/Link';
import { matchPath, navigate, useLocation } from '@/lib/router';

/** Replaces the current URL on mount: for paths that only decide where to go. */
function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

/**
 * `/app`: where signing in lands. Onboarding is making your first link (value
 * first, no setup forms), so with no links yet it opens the create page.
 */
function AppHome() {
  useEffect(() => {
    let cancelled = false;
    listLinks()
      .then(({ links }) => {
        if (!cancelled)
          navigate(links.length === 0 ? '/app/links/new?welcome=1' : '/app/links', {
            replace: true,
          });
      })
      .catch(() => !cancelled && navigate('/app/links', { replace: true }));
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}

/**
 * Every screen has a real URL (LNK-16), under `/app` so the landing page can
 * own `/` later and no route collides with a short link's `/:slug`:
 *
 *   /app                  → first link (no links yet) or /app/links
 *   /app/links            list: search, Active / Off, sort
 *   /app/links/new        create (onboarding with ?welcome=1)
 *   /app/links/:id        one link: cover, copy, edit, turn off, performance
 *   /app/links/:id/edit   edit
 *   /app/settings         account
 *   /app/reports          admins only
 *
 * Signed out, any of them shows sign-in in place, so you land where you
 * meant to go once you're in.
 */
export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [loadError, setLoadError] = useState(false);
  const { pathname, search } = useLocation();

  const refresh = useCallback(() => {
    getMe()
      .then((next) => {
        setLoadError(false);
        setMe(next);
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(refresh, [refresh]);

  if (loadError) {
    return (
      <main className="signin">
        <p role="alert">Couldn't reach Linqlet.</p>
        <button type="button" className="primary" onClick={refresh}>
          Try again
        </button>
      </main>
    );
  }
  if (!me) return null;

  if (pathname !== '/app' && !pathname.startsWith('/app/')) return <Redirect to="/app" />;

  if (!me.user) {
    return (
      <SignIn
        googleEnabled={me.providers.google}
        onSignedIn={refresh}
        returnTo={`${pathname}${search.size ? `?${search}` : ''}`}
      />
    );
  }

  function handleAccountChanged() {
    refresh();
  }

  let page;
  let params: Record<string, string> | null;
  if (pathname === '/app' || pathname === '/app/') page = <AppHome />;
  else if (matchPath('/app/links', pathname)) page = <LinksPage />;
  else if (matchPath('/app/links/new', pathname))
    page = <CreateLink key={search.get('welcome') ?? ''} first={search.get('welcome') === '1'} />;
  else if ((params = matchPath('/app/links/:id/edit', pathname)))
    page = <EditLink key={params.id} id={params.id!} />;
  else if ((params = matchPath('/app/links/:id', pathname)))
    page = <LinkDetail key={params.id} id={params.id!} />;
  else if (matchPath('/app/settings', pathname))
    page = <Settings user={me.user} onChanged={handleAccountChanged} />;
  else if (matchPath('/app/reports', pathname) && me.isAdmin) page = <Reports />;
  else
    page = (
      <div className="page-empty">
        <h1>Page not found</h1>
        <Link className="button-link" href="/app/links">
          Back to links
        </Link>
      </div>
    );

  return (
    <AppShell user={me.user} isAdmin={Boolean(me.isAdmin)}>
      {page}
    </AppShell>
  );
}
