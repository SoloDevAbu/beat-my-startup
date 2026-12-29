import { type FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'wouter';
import { fetchMe, messageOf, sendLoginLink, startGoogleLogin } from './api.ts';
import { useLoad } from './use-load.ts';

/** Only a page on this site. Anything else could send people to a stranger's page after login. */
export function safeNext(next: string | null): string {
  return next && /^\/(?![/\\])[\w\-/?=&.]*$/.test(next) ? next : '/dashboard';
}

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const me = useLoad('me', fetchMe);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    params.has('error')
      ? 'Sign-in did not finish. If you used a link, it may be old or already used.'
      : null,
  );

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    void run(async () => {
      await sendLoginLink(email, next);
      setSentTo(email);
    });
  };

  if (sentTo) {
    return (
      <main className="page">
        <h1>Check your email</h1>
        <p>
          We sent a link to <strong>{sentTo}</strong>. Open it in this browser, so that the bosses
          you made here come with you.
        </p>
        <button type="button" className="link" onClick={() => setSentTo(null)}>
          Use another address
        </button>
      </main>
    );
  }

  return (
    <main className="page">
      <h1>Save your boss</h1>
      <p>Sign in to save, publish and see who wins. There is no password to remember.</p>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
        <button type="submit" className="button" disabled={busy}>
          Email me a link
        </button>
      </form>
      {me && 'data' in me && me.data.googleSignIn && (
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => run(async () => window.location.assign(await startGoogleLogin(next)))}
        >
          Continue with Google
        </button>
      )}
    </main>
  );
}

/** The email leads here. The button is needed because mail scanners open every link they see. */
export function ConfirmLoginPage() {
  const values = new URLSearchParams(window.location.hash.slice(1));
  const token = values.get('token');
  if (!token) {
    return (
      <main className="page">
        <h1>This link is not complete</h1>
        <Link href="/login">Get a new one</Link>
      </main>
    );
  }
  const query = new URLSearchParams({
    token,
    callbackURL: safeNext(values.get('next')),
    errorCallbackURL: '/login',
  });
  return (
    <main className="page">
      <h1>Ready to go back in?</h1>
      <a className="button" href={`/api/auth/magic-link/verify?${query}`}>
        Sign in
      </a>
    </main>
  );
}
