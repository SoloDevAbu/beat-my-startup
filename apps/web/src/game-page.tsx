import { Link } from 'wouter';
import { fetchGame, messageOf } from './api.ts';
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
