import { dareText, gameWords } from '@bms/shared';
import { Link } from 'wouter';
import { dareFor, fetchGame, messageOf } from './api.ts';
import { Fight } from './fight.tsx';
import { useLoad } from './use-load.ts';

export function GamePage({ slug }: { slug: string }) {
  const state = useLoad(slug, (signal) => fetchGame(slug, signal));

  if (!state) return <main className="page">Opening the game…</main>;
  if ('error' in state) {
    return (
      <main className="page">
        <h1>No game here</h1>
        <p role="alert">{messageOf(state.error)}</p>
        <Link href="/">Go home</Link>
      </main>
    );
  }

  const { config, official, sponsored, showBranding, prizeLabel } = state.data;
  const words = gameWords(config);
  const dare = dareFor(slug);
  return (
    <Fight game={state.data}>
      {!official && <p className="tag">Unofficial</p>}
      {sponsored && <p className="tag">Sponsored</p>}
      <h1>{words.name}</h1>
      <p>{words.subtitle}</p>
      {dare && <p className="score">{dareText(dare)}</p>}
      {prizeLabel && (
        <p>
          Win to get: <strong className="score win">{prizeLabel}</strong>
        </p>
      )}
      {showBranding && (
        <p>
          {/* A new tab, because this can be a frame on a maker's site. */}
          <a href="/" target="_blank" rel="noopener">
            Made with Beat My Startup
          </a>
        </p>
      )}
    </Fight>
  );
}
