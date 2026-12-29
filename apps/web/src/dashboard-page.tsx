import { useState } from 'react';
import { Link, Redirect, useLocation } from 'wouter';
import { fetchMe, messageOf, signOut } from './api.ts';
import { useLoad } from './use-load.ts';

export function DashboardPage() {
  const me = useLoad('me', fetchMe);
  const [, navigate] = useLocation();
  const [error, setError] = useState<string | null>(null);

  if (!me) return <main className="page">Opening your dashboard…</main>;
  if ('error' in me) {
    return (
      <main className="page">
        <p role="alert">{messageOf(me.error)}</p>
      </main>
    );
  }
  if (!me.data.user) return <Redirect to="/login" replace />;

  return (
    <main className="page">
      <h1>Your bosses</h1>
      <p>Signed in as {me.data.user.email}</p>
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        className="link"
        onClick={() =>
          signOut().then(
            () => navigate('/'),
            (problem: unknown) => setError(messageOf(problem)),
          )
        }
      >
        Sign out
      </button>
      <p>
        <Link href="/">Home</Link>
      </p>
    </main>
  );
}
