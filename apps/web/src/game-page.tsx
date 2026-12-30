import { dareText, gameWords, type PublicGame } from '@bms/shared';
import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { dareFor, fetchGame, forgetPageGame, messageOf, pageGameFor } from './api.ts';
import { Fight } from './fight.tsx';
import { useLoad } from './use-load.ts';

export function GamePage({ slug }: { slug: string }) {
  // Used at once when it is there, so that the start screen never gives way to a loading text.
  const [ready] = useState(() => pageGameFor(slug));
  useEffect(forgetPageGame, []);
  return ready ? <Game game={ready} /> : <LoadedGame slug={slug} />;
}

function LoadedGame({ slug }: { slug: string }) {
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
  return <Game game={state.data} />;
}

function Game({ game }: { game: PublicGame }) {
  const { config, official, sponsored, showBranding, prizeLabel } = game;
  const words = gameWords(config);
  const dare = dareFor(game.slug);
  return (
    <Fight game={game}>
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
