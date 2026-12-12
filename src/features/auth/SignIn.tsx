import { useState, type FormEvent } from 'react';
import { ApiError, sendSignInCode, signInWithCode, startGoogleSignIn } from '@/lib/api';

interface SignInProps {
  googleEnabled: boolean;
  onSignedIn: () => void;
}

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'network')
      return "Couldn't reach Linqlet. Check your connection and try again.";
    if (/INVALID_OTP|invalid/i.test(error.code))
      return "That code isn't right. Check the email and try again.";
    if (/OTP_EXPIRED|expired/i.test(error.code)) return 'That code expired. Send a new one.';
    if (/TOO_MANY|attempt/i.test(error.code) || error.status === 429)
      return 'Too many tries. Send a new code.';
  }
  return 'Something went wrong. Try again.';
}

/** One screen: Google, or email → 6-digit code. No marketing. */
export function SignIn({ googleEnabled, onSignedIn }: SignInProps) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleEmail(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await sendSignInCode(email.trim());
      setStage('code');
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInWithCode(email.trim(), code.trim());
      onSignedIn();
    } catch (e) {
      setError(messageFor(e));
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await startGoogleSignIn();
      window.location.assign(url);
    } catch (e) {
      setError(messageFor(e));
      setBusy(false);
    }
  }

  return (
    <main className="signin">
      <h1>Linqlet</h1>
      <p className="muted">Make your DMs and booking links look like you made them.</p>

      {googleEnabled && stage === 'email' && (
        <>
          <button type="button" className="secondary wide" onClick={handleGoogle} disabled={busy}>
            Continue with Google
          </button>
          <p className="divider">or</p>
        </>
      )}

      {stage === 'email' ? (
        <form onSubmit={handleEmail} className="stack">
          <label>
            Email
            <input
              type="email"
              required
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>
          <button type="submit" className="primary wide" disabled={busy || !email.trim()}>
            {busy ? 'Sending…' : 'Email me a code'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleCode} className="stack">
          <p>
            We sent a 6-digit code to <strong>{email}</strong>.
          </p>
          <label>
            Code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <button type="submit" className="primary wide" disabled={busy || code.length !== 6}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              setStage('email');
              setCode('');
              setError(null);
            }}
          >
            Use a different email
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </main>
  );
}
