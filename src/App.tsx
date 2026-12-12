import { useCallback, useEffect, useState } from 'react';
import { SignIn } from '@/features/auth/SignIn';
import { BrandKitForm } from '@/features/brand-kit/BrandKitForm';
import { CreateFlow } from '@/features/create/CreateFlow';
import { Dashboard } from '@/features/dashboard/Dashboard';
import { Reports } from '@/features/admin/Reports';
import {
  deleteAccount,
  getBrandKit,
  getMe,
  signOut,
  type BrandKit,
  type BrandKitResponse,
  type Me,
} from '@/lib/api';

/** Set when the user skips first-run brand kit setup, so it doesn't nag every visit. */
const SKIPPED_KEY = 'linqlet.brandKitSkipped';

type View = 'links' | 'create' | 'brand-kit' | 'reports';

function wasSkipped(): boolean {
  try {
    return window.localStorage.getItem(SKIPPED_KEY) === '1';
  } catch {
    return false;
  }
}

function markSkipped() {
  try {
    window.localStorage.setItem(SKIPPED_KEY, '1');
  } catch {
    // Private mode etc.: setup shows again next visit, which is fine.
  }
}

export function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [brandKit, setBrandKit] = useState<BrandKitResponse | null>(null);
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

  const userId = me?.user?.id;
  useEffect(() => {
    if (!userId) return;
    getBrandKit()
      .then((data) => {
        setBrandKit(data);
        // First run: a short, skippable setup before the first link.
        if (!data.kit && !wasSkipped()) setView('brand-kit');
      })
      // No brand kit is never a blocker: fall back to template defaults.
      .catch(() => setBrandKit({ kit: null, profile: { name: '', image: null } }));
  }, [userId]);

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
    setBrandKit(null);
    setView('links');
    refresh();
  }

  async function handleDelete() {
    if (!window.confirm('Delete your account? All your links stop working.')) return;
    await deleteAccount().catch(() => {});
    refresh();
  }

  function handleSaved(kit: BrandKit) {
    setBrandKit((current) => ({ kit, profile: current?.profile ?? { name: '', image: null } }));
    setView('links');
  }

  function handleDismiss() {
    if (!brandKit?.kit) markSkipped();
    setView('links');
  }

  const kit = brandKit?.kit;
  const brand = kit
    ? {
        name: kit.name,
        headline: kit.headline,
        avatarUrl: kit.avatarUrl,
        logoUrl: kit.logoUrl,
        accentColor: kit.accentColor,
        theme: kit.theme,
      }
    : undefined;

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
            <button type="button" className="link" onClick={() => setView('brand-kit')}>
              Brand kit
            </button>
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
        {view === 'brand-kit' && brandKit ? (
          <BrandKitForm
            data={brandKit}
            firstRun={!brandKit.kit}
            onSaved={handleSaved}
            onDismiss={handleDismiss}
          />
        ) : view === 'reports' && me.isAdmin ? (
          <Reports />
        ) : view === 'create' && brandKit ? (
          // Keyed so a newly saved kit restarts the flow with the new defaults.
          <CreateFlow key={kit?.updatedAt ?? 'no-kit'} brand={brand} />
        ) : brandKit ? (
          <Dashboard brand={brand} onCreate={() => setView('create')} />
        ) : null}
      </main>
    </div>
  );
}
