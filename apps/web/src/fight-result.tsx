import { PLAYER_NAME_MAX, type PlayReceipt, type PlayStats, type PublicGame } from '@bms/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { dareFor, fetchLeaderboard, fetchScoreCard, messageOf, namePlay } from './api.ts';
import { ClaimPrizeForm } from './claim-prize.tsx';
import { compareScores } from './dare.ts';
import { ShareButtons } from './share-buttons.tsx';
import { Title } from './title.tsx';
import { useLoad } from './use-load.ts';

/** Someone who is still tapping to dash must not skip the result by accident. */
const IGNORE_TAPS_MS = 400;

interface Props {
  game: PublicGame;
  stats: PlayStats;
  /** Undefined while the result is being saved, null when that failed. */
  receipt: PlayReceipt | null | undefined;
  clip: Blob | null;
  onAgain: () => void;
}

/** The screen after a fight: the score card, sharing and the leaderboard. */
export function FightResult({ game, stats, receipt, clip, onAgain }: Props) {
  const { config, slug } = game;
  const [name, setName] = useState('');
  const saved = receipt?.accepted ? receipt : null;
  const card = useScoreCard(slug, saved?.shareId, name);

  const won = stats.outcome === 'win';
  const seconds = (stats.durationMs / 1_000).toFixed(1);
  const left = Math.max(1, Math.round((1_000 - stats.bossDamagePermille) / 10));
  const result = won
    ? `${config.bossName} is beaten in ${seconds} seconds.`
    : `${config.bossName} had ${left}% health left.`;
  const prize = won && game.hasPrize ? game.prizeLabel : null;
  const missed = won ? null : game.prizeLabel;
  const nothing = prize ? 'no points and no prize' : 'no points';
  const score = saved?.score.toLocaleString('en-US');
  const dare = dareFor(slug);
  const text = score
    ? `I scored ${score} against ${config.bossName}. Can you beat that?`
    : won
      ? `I beat ${config.bossName} in ${seconds} seconds. Can you?`
      : `${config.bossName} beat me with ${left}% health left. Can you do better?`;

  return (
    <>
      <Title>{won ? 'You won!' : 'You lost'}</Title>
      <p>“{won ? config.defeatLine : config.victoryLine}”</p>
      <p>{result}</p>
      <p className="score" aria-live="polite">
        {score && `${score} points`}
        {receipt === undefined && 'Counting your points…'}
        {receipt === null && `We could not save this fight, so it has ${nothing}.`}
        {receipt?.accepted === false && `We could not check this fight, so it has ${nothing}.`}
      </p>
      {/* Always there, so that nothing below it moves, and so that screen readers read it out. */}
      {dare && <p aria-live="polite">{saved ? compareScores(saved.score, dare) : '\u00a0'}</p>}
      {missed && <p>Win to get: {missed}</p>}
      {/* Shown before the win is checked, so that "Play again" does not move under a finger. */}
      {prize && (saved || receipt === undefined) && (
        <ClaimPrizeForm playId={saved?.playId} label={prize} productName={config.productName} />
      )}
      <AgainButton onAgain={onAgain}>{won ? 'Play again' : 'One more try'}</AgainButton>
      <ShareButtons slug={slug} text={text} receipt={receipt ?? null} card={card} clip={clip} />
      {saved && <NameForm playId={saved.playId} onSaved={setName} />}
      {saved && <Board slug={slug} name={name} />}
      {game.official && (
        <a href={game.siteUrl} target="_blank" rel="noopener">
          Visit {config.productName}
        </a>
      )}
      {game.showBranding && (
        // A new tab, because this can be a frame on a maker's site.
        <a href="/" target="_blank" rel="noopener">
          Make a boss for your startup
        </a>
      )}
    </>
  );
}

interface PracticeProps {
  config: PublicGame['config'];
  won: boolean;
  onAgain: () => void;
}

/** After a test fight, which has no score and nothing to share. */
export function PracticeResult({ config, won, onAgain }: PracticeProps) {
  return (
    <>
      <Title>{won ? 'You won!' : 'You lost'}</Title>
      <p>“{won ? config.defeatLine : config.victoryLine}”</p>
      <AgainButton onAgain={onAgain}>Fight again</AgainButton>
    </>
  );
}

function AgainButton({ onAgain, children }: { onAgain: () => void; children: string }) {
  const [shownAt] = useState(() => performance.now());
  return (
    <button
      className="button"
      type="button"
      onClick={() => {
        if (performance.now() - shownAt > IGNORE_TAPS_MS) onAgain();
      }}
    >
      {children}
    </button>
  );
}

/** Loaded before anyone taps, because a share menu opens only right after a tap. */
function useScoreCard(slug: string, shareId: string | undefined, name: string): File | null {
  const [card, setCard] = useState<File | null>(null);
  useEffect(() => {
    if (!shareId) return;
    let left = false;
    // Without a card, its button does not appear.
    fetchScoreCard(slug, shareId, name).then(
      (file) => !left && setCard(file),
      () => {},
    );
    return () => {
      left = true;
    };
  }, [slug, shareId, name]);
  return card;
}

const NAME_KEY = 'bms-player-name';
/** Some browsers block storage inside a frame. Then the name is just not remembered. */
function rememberedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function NameForm({ playId, onSaved }: { playId: string; onSaved: (name: string) => void }) {
  const [name, setName] = useState(rememberedName);
  const [state, setState] = useState<'editing' | 'saving' | 'saved'>('editing');
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const chosen = name.trim();
    if (!chosen || state === 'saving') return;
    setState('saving');
    setError(null);
    try {
      await namePlay({ playId, name: chosen });
      setState('saved');
      onSaved(chosen);
      try {
        localStorage.setItem(NAME_KEY, chosen);
      } catch {}
    } catch (reason) {
      setState('editing');
      setError(messageOf(reason));
    }
  };

  // The button that had the focus is gone.
  const done = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state === 'saved') done.current?.focus();
  }, [state]);

  if (state === 'saved') {
    return (
      <p ref={done} tabIndex={-1}>
        You are on the board as {name.trim()}.
      </p>
    );
  }
  return (
    <form className="name-form" onSubmit={save}>
      <label htmlFor="player-name">Your name for the leaderboard</label>
      <div className="actions">
        <input
          id="player-name"
          value={name}
          maxLength={PLAYER_NAME_MAX}
          autoComplete="nickname"
          required
          onChange={(event) => setName(event.target.value)}
        />
        <button className="button" type="submit" aria-disabled={state === 'saving'}>
          Add me
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

/** `name` is the player's own name once it is saved, so the list loads again and marks it. */
function Board({ slug, name }: { slug: string; name: string }) {
  const state = useLoad(`${slug} ${name}`, (signal) => fetchLeaderboard(slug, signal));
  if (!state || 'error' in state || state.data.entries.length === 0) return null;
  return (
    <section className="board">
      <h2>Best players</h2>
      <ol>
        {state.data.entries.map((entry) => (
          <li
            key={entry.name}
            {...(entry.name.toLowerCase() === name.toLowerCase() ? { className: 'me' } : {})}
          >
            <span>{entry.name}</span> <span>{entry.score.toLocaleString('en-US')}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
