import type { PublicGame } from '@bms/shared';
import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { ApiRequestError, fetchGame } from './api.ts';

type State = { game: PublicGame } | { error: string } | null;

export function GamePage({ slug }: { slug: string }) {
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchGame(slug, controller.signal).then(
      (game) => setState({ game }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const known = error instanceof ApiRequestError;
        setState({ error: known ? error.message : 'The boss did not show up. Please try again.' });
      },
    );
    return () => controller.abort();
  }, [slug]);

  if (!state) return <main className="page">Waking the boss…</main>;
  if ('error' in state) {
    return (
      <main className="page">
        <h1>No boss here</h1>
        <p role="alert">{state.error}</p>
        <Link href="/">Go home</Link>
      </main>
    );
  }

  const { config, official } = state.game;
  return (
    <main className="page">
      {!official && <p className="tag">Unofficial</p>}
      <h1>{config.bossName}</h1>
      <p>{config.bossTitle}</p>
      <blockquote>“{config.introLine}”</blockquote>
      <h2>Watch out for</h2>
      <ul>
        {config.attacks.map((attack) => (
          <li key={attack.id}>{attack.label}</li>
        ))}
      </ul>
    </main>
  );
}
