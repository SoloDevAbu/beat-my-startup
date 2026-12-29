import { gameFeatures } from '@bms/core';
import {
  bossConfigSchema,
  type ErrorCode,
  type GameConfig,
  gameConfigSchema,
  isMerge,
  type MyGame,
  mergeConfigSchema,
} from '@bms/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import {
  ApiRequestError,
  deleteMyGame,
  fetchMyGame,
  messageOf,
  saveMyGame,
  setPublished,
} from './api.ts';
import { BOSS_LABELS, BossFields } from './boss-fields.tsx';
import { CopyButton } from './copy-button.tsx';
import { DomainSection } from './domain-section.tsx';
import { EmbedSection } from './embed-section.tsx';
import { LaunchOffer } from './launch-offer.tsx';
import { setLeaveGuard } from './leave-guard.ts';
import { MERGE_LABELS, MergeFields } from './merge-fields.tsx';
import { PrizeSection } from './prize-section.tsx';
import { StatsSection } from './stats-section.tsx';
import { StatusTag } from './status-tag.tsx';
import { TryBoss, type TryBossHandle } from './try-boss.tsx';
import { useLoad } from './use-load.ts';

export function EditPage({ slug }: { slug: string }) {
  const state = useLoad(slug, (signal) => fetchMyGame(slug, signal));
  if (!state) return <main className="page">Finding your game…</main>;
  if ('error' in state) {
    const isMissing = hasCode(state.error, 'not-found');
    return (
      <main className="page">
        <h1>{isMissing ? "You can't edit this one" : 'Your game did not load'}</h1>
        <p role="alert">{messageOf(state.error)}</p>
        {isMissing ? (
          <p>
            If you made it, <Link href={`/login?next=/edit/${slug}`}>sign in</Link> or open it in
            the browser you made it with.
          </p>
        ) : (
          <button type="button" className="button" onClick={() => window.location.reload()}>
            Try again
          </button>
        )}
      </main>
    );
  }
  return <Editor initial={state.data} />;
}

const hasCode = (error: unknown, code: ErrorCode) =>
  error instanceof ApiRequestError && error.code === code;

/** The first problem, with the same name as the field on the page. */
function findProblem(config: GameConfig): string | null {
  const schema = isMerge(config) ? mergeConfigSchema : bossConfigSchema;
  const issue = schema.safeParse(config).error?.issues[0];
  if (!issue) return null;
  const [field, index] = issue.path;
  const number = typeof index === 'number' ? ` ${index + 1}` : '';
  const label = (isMerge(config) ? MERGE_LABELS : BOSS_LABELS)[String(field)];
  return `${label ? `${label}${number}` : 'Your game'}: ${issue.message}`;
}

function Editor({ initial }: { initial: MyGame }) {
  const [game, setGame] = useState(initial);
  const [config, setConfig] = useState(initial.config);
  const noun = isMerge(config) ? 'game' : 'boss';
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  /** The version that was saved somewhere else while this page was open. */
  const [other, setOther] = useState<MyGame | null>(null);
  const messageBox = useRef<HTMLParagraphElement>(null);
  const tryBoss = useRef<TryBossHandle>(null);
  const [, navigate] = useLocation();

  const isChanged = config !== game.config;
  useEffect(() => {
    if (!isChanged) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    setLeaveGuard(() => window.confirm('Leave without saving your changes?'));
    return () => {
      window.removeEventListener('beforeunload', warn);
      setLeaveGuard(null);
    };
  }, [isChanged]);

  /** For our own steps, after the changes were saved or are not wanted. */
  const goTo = (path: string) => {
    setLeaveGuard(null);
    navigate(path);
  };

  /** A game never changes its kind, so the parts always fit. */
  const change = (part: Partial<GameConfig>) => {
    setConfig((now) => ({ ...now, ...part }) as GameConfig);
    setMessage(null);
  };

  /** One at a time. Buttons stay enabled, because disabling one takes the keyboard focus away. */
  const run = async (action: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ text, isError: false });
    } catch (problem) {
      const text = hasCode(problem, 'not-found')
        ? 'We cannot find this game for you. If you signed out, sign in again in another tab, then save here.'
        : messageOf(problem);
      setMessage({ text, isError: true });
    } finally {
      setBusy(false);
    }
  };

  /** Returns false when the maker must first choose between two versions. */
  const save = async (revision: number): Promise<boolean> => {
    const sent = config;
    let saved: MyGame;
    try {
      saved = await saveMyGame(game.slug, { revision, config: sent });
    } catch (problem) {
      if (!hasCode(problem, 'conflict')) throw problem;
      saved = await fetchMyGame(game.slug, new AbortController().signal);
      // The same content means that our own save worked and only its answer was lost.
      if (JSON.stringify(saved.config) !== JSON.stringify(gameConfigSchema.parse(sent))) {
        setOther(saved);
        return false;
      }
    }
    setOther(null);
    setGame(saved);
    // Keep what was typed while the request was running.
    setConfig((now) => (now === sent ? saved.config : now));
    return true;
  };

  const setLive = async (live: boolean) => {
    const { status } = await setPublished(game.slug, live);
    // Only the status. A new revision here would hide a change that was made in another tab.
    setGame((now) => ({ ...now, status }));
    // The pressed button disappears, so give the keyboard focus a place to go.
    messageBox.current?.focus();
  };

  const isReady = () => {
    const problem = findProblem(config);
    if (problem) {
      setMessage({ text: problem, isError: true });
      messageBox.current?.focus();
    }
    return !problem;
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const publish = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    if (!isReady()) return;
    void run(async () => {
      if (isChanged && !(await save(game.revision))) return null;
      if (publish !== 'publish') return 'Saved.';
      if (!game.saved) {
        goTo(`/login?next=/edit/${game.slug}`);
        return null;
      }
      await setLive(true);
      return `Your ${noun} is live. Go and share it!`;
    });
  };

  const link = `${window.location.origin}/g/${game.slug}`;
  return (
    <main className="page">
      <h1>{isMerge(config) ? 'Set up your game' : 'Train your boss'}</h1>
      <p>
        <StatusTag status={game.status} /> Made from {game.siteUrl}
      </p>
      {game.status === 'published' && (
        <p>
          Your link: <Link href={`/g/${game.slug}`}>{link}</Link>
        </p>
      )}
      <TryBoss ref={tryBoss} game={game} config={config} isReady={isReady} />
      <form onSubmit={submit}>
        {isMerge(config) ? (
          <MergeFields config={config} isNew={game.revision === 1} onChange={change} />
        ) : (
          <BossFields config={config} onChange={change} />
        )}

        {other && (
          <div role="alert">
            <p>This {noun} was changed somewhere else, for example in another tab.</p>
            <div className="actions">
              <button
                type="button"
                className="button"
                onClick={() => run(async () => ((await save(other.revision)) ? 'Saved.' : null))}
              >
                Keep my version
              </button>
              <button
                type="button"
                className="link"
                onClick={() => {
                  setGame(other);
                  setConfig(other.config);
                  setOther(null);
                }}
              >
                Use the other version
              </button>
            </div>
          </div>
        )}
        <div className="actions">
          <button type="submit" className="button" aria-disabled={busy}>
            Save
          </button>
          {game.status === 'draft' && (
            <button type="submit" value="publish" className="button" aria-disabled={busy}>
              {game.saved ? 'Publish' : 'Sign in to publish'}
            </button>
          )}
          <button type="button" className="link" onClick={() => tryBoss.current?.start()}>
            Try it first
          </button>
        </div>
        <p ref={messageBox} tabIndex={-1} role={message?.isError ? 'alert' : 'status'}>
          {message?.text}
        </p>
        {game.status === 'published' && <CopyButton text={link}>Copy your link</CopyButton>}
      </form>

      {game.saved && <StatsSection slug={game.slug} />}
      {game.saved && game.status !== 'hidden' && <LaunchOffer game={game} isChanged={isChanged} />}
      {game.saved && <DomainSection slug={game.slug} />}
      {gameFeatures(game.plans).has('embed') && <EmbedSection game={game} />}
      {gameFeatures(game.plans).has('prize-code') && <PrizeSection slug={game.slug} />}

      <div className="actions">
        {game.status === 'published' && (
          <button
            type="button"
            className="link"
            aria-disabled={busy}
            onClick={() =>
              run(async () => {
                await setLive(false);
                return `Your ${noun} is hidden from players.`;
              })
            }
          >
            Unpublish
          </button>
        )}
        <button
          type="button"
          className="link"
          aria-disabled={busy}
          onClick={() => {
            const lost = game.plans.includes('launch') ? ' Its Launch upgrade is lost too.' : '';
            const question = `Delete this ${noun} for good? This cannot be undone.${lost}`;
            if (!window.confirm(question)) return;
            void run(async () => {
              await deleteMyGame(game.slug);
              goTo(game.saved ? '/dashboard' : '/');
              return null;
            });
          }}
        >
          Delete this {noun}
        </button>
        {game.saved && <Link href="/dashboard">All your bosses</Link>}
      </div>
    </main>
  );
}
