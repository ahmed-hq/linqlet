import { useCallback, useEffect, useState } from 'react';
import { SignIn } from '@/features/auth/SignIn';
import { CreateFlow } from '@/features/create/CreateFlow';
import { deleteAccount, getMe, signOut, type Me } from '@/lib/api';

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [loadError, setLoadError] = useState(false);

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
        <strong>Linqlet</strong>
        <details className="account">
          <summary>{me.user.email}</summary>
          <div className="menu">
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
        <CreateFlow />
      </main>
    </div>
  );
}
