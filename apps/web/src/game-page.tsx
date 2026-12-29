import { Link } from 'wouter';
import { fetchGame, messageOf } from './api.ts';
import { Fight } from './fight.tsx';
import { useLoad } from './use-load.ts';

export function GamePage({ slug }: { slug: string }) {
  const state = useLoad(slug, (signal) => fetchGame(slug, signal));

  if (!state) return <main className="page">Waking the boss…</main>;
  if ('error' in state) {
    return (
      <main className="page">
        <h1>No boss here</h1>
        <p role="alert">{messageOf(state.error)}</p>
        <Link href="/">Go home</Link>
      </main>
    );
  }

  const { config, official } = state.data;
  return (
    <Fight game={state.data}>
      {!official && <p className="tag">Unofficial</p>}
      <h1>{config.bossName}</h1>
      <p>{config.bossTitle}</p>
    </Fight>
  );
}
