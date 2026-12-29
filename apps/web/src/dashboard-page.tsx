import type { MyGames } from '@bms/shared';
import { useState } from 'react';
import { Link, Redirect, useLocation } from 'wouter';
import { fetchMe, fetchMyGames, messageOf, signOut } from './api.ts';
import { PlanNote } from './plan-note.tsx';
import { StatusTag } from './status-tag.tsx';
import { useLoad } from './use-load.ts';

export function DashboardPage() {
  const me = useLoad('me', fetchMe);

  if (!me) return <main className="page">Opening your dashboard…</main>;
  if ('error' in me) {
    return (
      <main className="page">
        <p role="alert">{messageOf(me.error)}</p>
      </main>
    );
  }
  if (!me.data.user) return <Redirect to="/login" replace />;
  return <Dashboard email={me.data.user.email} />;
}

/** "12 plays, 3 wins, 1 share" */
function Counts({ plays, wins, shares }: MyGames['games'][number]['total']) {
  const count = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
  return <>{[count(plays, 'play'), count(wins, 'win'), count(shares, 'share')].join(', ')}</>;
}

function Dashboard({ email }: { email: string }) {
  const list = useLoad('my-games', fetchMyGames);
  const [, navigate] = useLocation();
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="page">
      <h1>Your bosses</h1>
      {!list && <p>Counting your bosses…</p>}
      {list && 'error' in list && <p role="alert">{messageOf(list.error)}</p>}
      {list && 'data' in list && list.data.games.length === 0 && (
        <p>
          Nobody to fight yet. <Link href="/">Make your first boss</Link>
        </p>
      )}
      {list && 'data' in list && list.data.games.length > 0 && (
        <>
          <ul className="bosses">
            {list.data.games.map((game) => (
              <li key={game.slug}>
                <Link href={`/edit/${game.slug}`}>{game.bossName}</Link>{' '}
                <StatusTag status={game.status} />
                <br />
                <small>{game.siteUrl}</small>
                <br />
                <Counts {...game.total} />
              </li>
            ))}
          </ul>
          <p>
            {list.data.games.filter((game) => game.status === 'published').length} of{' '}
            {list.data.maxPublished} published
          </p>
        </>
      )}
      <PlanNote />
      <p>Signed in as {email}</p>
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
    </main>
  );
}
