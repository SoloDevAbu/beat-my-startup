import type { AdminGames, AdminRemovals } from '@bms/shared';
import { type FormEvent, useRef, useState } from 'react';
import { Link } from 'wouter';
import {
  ApiRequestError,
  closeRemoval,
  fetchAdminGames,
  fetchRemovals,
  messageOf,
  setHidden,
  setSponsored,
} from './api.ts';
import { StatusTag } from './status-tag.tsx';
import { useLoad } from './use-load.ts';

export function AdminPage() {
  // Goes up after each change, so that both lists load again.
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Takes the keyboard focus after each action, because the pressed button may be gone.
  const status = useRef<HTMLParagraphElement>(null);
  const [done, setDone] = useState('');
  const announce = (text: string) => {
    setDone(text);
    status.current?.focus();
  };
  const removals = useLoad(`removals-${version}`, fetchRemovals);
  const games = useLoad(`games-${version}-${search}`, (signal) => fetchAdminGames(search, signal));

  const found = games && 'data' in games ? games.data.games.length : null;

  const act = (action: Promise<unknown>, result: string) => {
    setError(null);
    action.then(
      () => {
        setVersion((now) => now + 1);
        announce(result);
      },
      (problem: unknown) => setError(messageOf(problem)),
    );
  };

  // Any other error may pass, so it must not replace the page.
  if (
    removals &&
    'error' in removals &&
    removals.error instanceof ApiRequestError &&
    removals.error.code === 'not-found'
  ) {
    return (
      <main className="page">
        <h1>Nothing to fight here</h1>
        <p role="alert">{messageOf(removals.error)}</p>
        <Link href="/login?next=/admin">Sign in</Link>
      </main>
    );
  }

  const find = (text: string) => {
    setError(null);
    setDone('');
    setSearch(text);
    // Loads again also for the same text, because the last search may have failed.
    setVersion((now) => now + 1);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    find(typed.trim());
  };

  return (
    <main className="page">
      <h1>Admin</h1>
      <p role="status" tabIndex={-1} ref={status}>
        {done} {search && found !== null && `${found} found for ${search}.`}
      </p>
      {error && <p role="alert">{error}</p>}
      <h2>Removal requests</h2>
      {removals && 'error' in removals && <p role="alert">{messageOf(removals.error)}</p>}
      {removals && 'data' in removals && (
        <Removals
          {...removals.data}
          onSearch={(text) => {
            setTyped(text);
            find(text);
            status.current?.focus();
          }}
          onClose={(id) => act(closeRemoval(id), 'The request is done.')}
        />
      )}

      <h2>Games</h2>
      <form onSubmit={submit}>
        <label htmlFor="q">Game link or website</label>
        <input id="q" value={typed} onChange={(event) => setTyped(event.target.value)} />
        <button type="submit" className="button">
          Search
        </button>
      </form>
      {games && 'error' in games && <p role="alert">{messageOf(games.error)}</p>}
      {games && 'data' in games && (
        <Games
          list={games.data.games}
          onHide={(slug, hidden) =>
            act(setHidden(slug, hidden), `${slug} is ${hidden ? 'hidden' : 'no longer hidden'}.`)
          }
          onSponsor={(slug, sponsored) =>
            act(
              setSponsored(slug, sponsored),
              `${slug} is ${sponsored ? 'sponsored for a week' : 'no longer sponsored'}.`,
            )
          }
        />
      )}
    </main>
  );
}

interface RemovalsProps extends AdminRemovals {
  onSearch: (text: string) => void;
  onClose: (id: string) => void;
}

function Removals({ removals, open, onSearch, onClose }: RemovalsProps) {
  if (open === 0) return <p>No open requests.</p>;
  return (
    <>
      {open > removals.length && (
        <p>
          The oldest {removals.length} of {open}.
        </p>
      )}
      <ul className="bosses">
        {removals.map((removal) => (
          <li key={removal.id}>
            <strong>{removal.url}</strong>
            <br />
            {removal.email}, {new Date(removal.createdAt).toLocaleDateString()}
            {removal.reason && <p>{removal.reason}</p>}
            <div className="actions">
              <button
                type="button"
                className="link"
                aria-label={`Find the game for ${removal.url}`}
                onClick={() => onSearch(removal.url)}
              >
                Find the game
              </button>
              <button
                type="button"
                className="link"
                aria-label={`Mark as done: ${removal.url}`}
                onClick={() => onClose(removal.id)}
              >
                Mark as done
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

interface GamesProps {
  list: AdminGames['games'];
  onHide: (slug: string, hidden: boolean) => void;
  onSponsor: (slug: string, sponsored: boolean) => void;
}

function Games({ list, onHide, onSponsor }: GamesProps) {
  if (list.length === 0) return <p>No games found.</p>;
  return (
    <>
      {list.length === 50 && <p>Only the first 50. Search for a longer part of the address.</p>}
      <ul className="bosses">
        {list.map((game) => (
          <li key={game.slug}>
            <Link href={`/g/${game.slug}`}>{game.bossName}</Link> <StatusTag status={game.status} />
            <br />
            <small>
              {game.slug}, about {game.siteUrl}
            </small>
            {game.sponsoredUntil && (
              <p>
                Sponsored until {new Date(game.sponsoredUntil).toLocaleString()}
                {game.status !== 'published' && ', but not shown while it is not live'}
              </p>
            )}
            <div className="actions">
              <button
                type="button"
                className="link"
                onClick={() => onHide(game.slug, game.status !== 'hidden')}
              >
                {game.status === 'hidden' ? 'Restore' : 'Hide'} {game.slug}
              </button>
              {(game.sponsoredUntil || (game.status === 'published' && game.official)) && (
                <button
                  type="button"
                  className="link"
                  onClick={() => onSponsor(game.slug, !game.sponsoredUntil)}
                >
                  {game.sponsoredUntil ? 'End sponsoring' : 'Sponsor for a week'}: {game.slug}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
