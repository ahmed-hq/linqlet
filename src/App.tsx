import { useCallback, useEffect, useState } from 'react';
import { SignIn } from '@/features/auth/SignIn';
import { CreateFlow } from '@/features/create/CreateFlow';
import { Dashboard } from '@/features/dashboard/Dashboard';
import { Reports } from '@/features/admin/Reports';
import { deleteAccount, getMe, signOut, type Me } from '@/lib/api';

type View = 'links' | 'create' | 'reports';

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [view, setView] = useState<View>('links');

  const refresh = useCallback(() => {
    getMe()
      .then((next) => {
        setLoadError(false);
        setMe(next);
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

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

  if (!me.user) return <SignIn googleEnabled={me.providers.google} onSignedIn={refresh} />;

  async function handleSignOut() {
    await signOut().catch(() => {});
    setView('links');
    refresh();
  }

  async function handleDelete() {
    if (!window.confirm('Delete your account? All your links stop working.')) return;
    await deleteAccount().catch(() => {});
    refresh();
  }

  return (
    <div className="app">
      <header className="topbar">
        <nav className="nav">
          <button type="button" className="link brand" onClick={() => setView('links')}>
            <strong>Linqlet</strong>
          </button>
          <button
            type="button"
            className="link"
            aria-current={view === 'links' ? 'page' : undefined}
            onClick={() => setView('links')}
          >
            Links
          </button>
          <button
            type="button"
            className="link"
            aria-current={view === 'create' ? 'page' : undefined}
            onClick={() => setView('create')}
          >
            New link
          </button>
        </nav>
        <details className="account">
          <summary>{me.user.email}</summary>
          <div className="menu">
            {me.isAdmin && (
              <button type="button" className="link" onClick={() => setView('reports')}>
                Reports
              </button>
            )}
            <button type="button" className="link" onClick={handleSignOut}>
              Sign out
            </button>
            <button type="button" className="link danger" onClick={handleDelete}>
              Delete account
            </button>
          </div>
        </details>
      </header>
      <main>
        {view === 'reports' && me.isAdmin ? (
          <Reports />
        ) : view === 'create' ? (
          <CreateFlow />
        ) : (
          <Dashboard onCreate={() => setView('create')} />
        )}
      </main>
    </div>
  );
}
