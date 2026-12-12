import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { deleteAccount, signOut, updateUser, type User } from '@/lib/api';
import { Avatar } from '@/lib/Avatar';
import { toAvatarDataUrl } from './avatarImage';

const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

interface SettingsProps {
  user: User;
  /** Reloads `/api/me` after a change, sign out or delete. */
  onChanged: () => void;
}

/**
 * LNK-16: the account, and the only personal info Linqlet keeps: name, photo
 * and email. Plus sign out and delete account.
 */
export function Settings({ user, onChanged }: SettingsProps) {
  const photoInput = useId();
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function save(input: { name?: string; image?: string | null }, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await updateUser(input);
      setMessage({ text: done });
      onChanged();
    } catch {
      setMessage({ text: "Couldn't save. Try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  function handleName(event: FormEvent) {
    event.preventDefault();
    const next = name.trim();
    if (!next || next === user.name) return;
    void save({ name: next }, 'Name saved.');
  }

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setMessage({ text: 'Use a PNG, JPEG or WebP photo.', error: true });
      return;
    }
    try {
      await save({ image: await toAvatarDataUrl(file) }, 'Photo saved.');
    } catch {
      setMessage({ text: "Couldn't read that photo. Try another one.", error: true });
    }
  }

  async function handleSignOut() {
    await signOut().catch(() => {});
    onChanged();
  }

  async function handleDelete() {
    if (!window.confirm('Delete your account? All your links stop working.')) return;
    setBusy(true);
    try {
      await deleteAccount();
      onChanged();
    } catch {
      setMessage({ text: "Couldn't delete your account. Try again.", error: true });
      setBusy(false);
    }
  }

  return (
    <div className="settings fade-in">
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      <section className="panel stack" aria-labelledby="account-heading">
        <h2 id="account-heading">Account</h2>

        <div className="field">
          <span className="field-label">Photo</span>
          <div className="row">
            <Avatar user={user} size={56} />
            <label htmlFor={photoInput} className="secondary button">
              {user.image ? 'Change photo' : 'Add photo'}
            </label>
            <input
              id={photoInput}
              type="file"
              className="visually-hidden"
              accept={PHOTO_TYPES.join(',')}
              aria-label="Profile photo"
              onChange={handlePhoto}
              disabled={busy}
            />
            {user.image && (
              <button
                type="button"
                className="link"
                onClick={() => save({ image: null }, 'Photo removed.')}
                disabled={busy}
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <form className="field" onSubmit={handleName}>
          <label htmlFor={`${photoInput}-name`} className="field-label">
            Name
          </label>
          <div className="row">
            <input
              id={`${photoInput}-name`}
              type="text"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
            />
            <button type="submit" disabled={busy || !name.trim() || name.trim() === user.name}>
              Save
            </button>
          </div>
        </form>

        <div className="field">
          <span className="field-label">Email</span>
          <span>{user.email}</span>
        </div>

        <div role="status" aria-live="polite">
          {message && <p className={message.error ? 'error' : 'muted small'}>{message.text}</p>}
        </div>
      </section>

      <section className="panel stack" aria-labelledby="session-heading">
        <h2 id="session-heading">Sign out</h2>
        <div>
          <button type="button" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </section>

      <section className="panel stack danger-zone" aria-labelledby="delete-heading">
        <h2 id="delete-heading">Delete account</h2>
        <p className="muted small">
          Every link you made stops working, for you and for anyone you sent it to. This can't be
          undone.
        </p>
        <div>
          <button type="button" className="danger" onClick={handleDelete} disabled={busy}>
            Delete account
          </button>
        </div>
      </section>
    </div>
  );
}
