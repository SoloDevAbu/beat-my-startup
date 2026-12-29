import { gameFeatures } from '@bms/core';
import {
  ARENA_IDS,
  ATTACK_COUNT,
  ATTACK_IDS,
  BODY_IDS,
  type BossConfig,
  bossConfigSchema,
  DIFFICULTIES,
  type ErrorCode,
  type MyGame,
  PROP_IDS,
  TAUNT_COUNT,
  TEXT_LIMITS,
} from '@bms/shared';
import { type FormEvent, type MouseEvent, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import {
  ApiRequestError,
  deleteMyGame,
  fetchMyGame,
  messageOf,
  saveMyGame,
  setPublished,
} from './api.ts';
import { CopyButton } from './copy-button.tsx';
import { DomainSection } from './domain-section.tsx';
import { EmbedSection } from './embed-section.tsx';
import { LaunchOffer } from './launch-offer.tsx';
import { setLeaveGuard } from './leave-guard.ts';
import { PrizeSection } from './prize-section.tsx';
import { StatsSection } from './stats-section.tsx';
import { StatusTag } from './status-tag.tsx';
import { TryBoss, type TryBossHandle } from './try-boss.tsx';
import { useLoad } from './use-load.ts';

export function EditPage({ slug }: { slug: string }) {
  const state = useLoad(slug, (signal) => fetchMyGame(slug, signal));
  if (!state) return <main className="page">Finding your boss…</main>;
  if ('error' in state) {
    const isMissing = hasCode(state.error, 'not-found');
    return (
      <main className="page">
        <h1>{isMissing ? "You can't edit this one" : 'Your boss did not load'}</h1>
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

const LINES = {
  introLine: 'When the fight starts',
  enrageLine: 'When it gets angry',
  defeatLine: 'When the player wins',
  victoryLine: 'When the player loses',
} as const;

/** The first problem, with the same name as the field on the page. */
function findProblem(config: BossConfig): string | null {
  const issue = bossConfigSchema.safeParse(config).error?.issues[0];
  if (!issue) return null;
  const [field, index] = issue.path;
  const number = typeof index === 'number' ? ` ${index + 1}` : '';
  const labels: Record<string, string> = {
    ...LINES,
    bossName: 'Boss name',
    bossTitle: 'Title',
    productName: 'Product name',
    attacks: `Name of attack${number}`,
    taunts: `Joke${number}`,
  };
  return `${labels[String(field)] ?? 'Your boss'}: ${issue.message}`;
}

/** "aimed-shot" becomes "Aimed shot". */
const readable = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replaceAll('-', ' ');

function Editor({ initial }: { initial: MyGame }) {
  const [game, setGame] = useState(initial);
  const [config, setConfig] = useState(initial.config);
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

  const change = (part: Partial<BossConfig>) => {
    setConfig((now) => ({ ...now, ...part }));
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
        ? 'We cannot find this boss for you. If you signed out, sign in again in another tab, then save here.'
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
      if (JSON.stringify(saved.config) !== JSON.stringify(bossConfigSchema.parse(sent))) {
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
      return 'Your boss is live. Go and share it!';
    });
  };

  const link = `${window.location.origin}/g/${game.slug}`;
  return (
    <main className="page">
      <h1>Train your boss</h1>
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
        <TextField
          label="Boss name"
          value={config.bossName}
          max={TEXT_LIMITS.bossName}
          onChange={(bossName) => change({ bossName })}
        />
        <TextField
          label="Title"
          value={config.bossTitle}
          max={TEXT_LIMITS.bossTitle}
          onChange={(bossTitle) => change({ bossTitle })}
        />
        <TextField
          label="Product name"
          value={config.productName}
          max={TEXT_LIMITS.productName}
          onChange={(productName) => change({ productName })}
        />
        <SelectField
          label="Difficulty"
          value={config.difficulty}
          options={DIFFICULTIES}
          onChange={(difficulty) => change({ difficulty })}
        />
        <SelectField
          label="Body"
          value={config.body}
          options={BODY_IDS}
          onChange={(body) => change({ body })}
        />
        <SelectField
          label="Arena"
          value={config.arena}
          options={ARENA_IDS}
          onChange={(arena) => change({ arena })}
        />
        <SelectField
          label="Throws"
          value={config.prop}
          options={PROP_IDS}
          onChange={(prop) => change({ prop })}
        />

        <fieldset>
          <legend>Colors</legend>
          {(['primary', 'secondary', 'accent'] as const).map((name) => (
            <label key={name} className="color">
              <input
                type="color"
                value={config.palette[name]}
                onChange={(event) =>
                  change({ palette: { ...config.palette, [name]: event.target.value } })
                }
              />
              {readable(name)}
            </label>
          ))}
        </fieldset>

        <AttackFields attacks={config.attacks} onChange={(attacks) => change({ attacks })} />
        <TauntFields taunts={config.taunts} onChange={(taunts) => change({ taunts })} />

        {(Object.keys(LINES) as (keyof typeof LINES)[]).map((name) => (
          <TextField
            key={name}
            label={LINES[name]}
            value={config[name]}
            max={TEXT_LIMITS.line}
            onChange={(text) => change({ [name]: text })}
          />
        ))}

        {other && (
          <div role="alert">
            <p>This boss was changed somewhere else, for example in another tab.</p>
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
                return 'Your boss is hidden from players.';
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
            const question = `Delete this boss for good? This cannot be undone.${lost}`;
            if (!window.confirm(question)) return;
            void run(async () => {
              await deleteMyGame(game.slug);
              goTo(game.saved ? '/dashboard' : '/');
              return null;
            });
          }}
        >
          Delete this boss
        </button>
        {game.saved && <Link href="/dashboard">All your bosses</Link>}
      </div>
    </main>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
}

function TextField({ label, value, max, onChange }: TextFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        required
        maxLength={max}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

interface SelectFieldProps<T extends string> {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
}

function SelectField<T extends string>({ label, value, options, onChange }: SelectFieldProps<T>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {readable(option)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The pressed button may disappear, so keep the keyboard focus near it. */
const focusGroup = (event: MouseEvent<HTMLButtonElement>) =>
  event.currentTarget.closest('fieldset')?.focus();

function AttackFields({
  attacks,
  onChange,
}: {
  attacks: BossConfig['attacks'];
  onChange: (attacks: BossConfig['attacks']) => void;
}) {
  const unused = ATTACK_IDS.filter((id) => !attacks.some((attack) => attack.id === id));
  const [next] = unused;
  return (
    <fieldset tabIndex={-1}>
      <legend>Attacks, first to last</legend>
      {attacks.map((attack, index) => {
        const replace = (part: Partial<typeof attack>) =>
          onChange(attacks.map((old) => (old === attack ? { ...old, ...part } : old)));
        return (
          <div key={index} className="group">
            <SelectField
              label={`Attack ${index + 1}`}
              value={attack.id}
              options={ATTACK_IDS.filter((id) => id === attack.id || unused.includes(id))}
              onChange={(id) => replace({ id })}
            />
            <TextField
              label={`Name of attack ${index + 1}`}
              value={attack.label}
              max={TEXT_LIMITS.attackLabel}
              onChange={(label) => replace({ label })}
            />
            {attacks.length > ATTACK_COUNT.min && (
              <button
                type="button"
                className="link"
                onClick={(event) => {
                  focusGroup(event);
                  onChange(attacks.filter((old) => old !== attack));
                }}
              >
                Remove attack {index + 1}
              </button>
            )}
          </div>
        );
      })}
      {next && attacks.length < ATTACK_COUNT.max && (
        <button
          type="button"
          className="link"
          onClick={() => onChange([...attacks, { id: next, label: readable(next) }])}
        >
          Add an attack
        </button>
      )}
    </fieldset>
  );
}

function TauntFields({
  taunts,
  onChange,
}: {
  taunts: string[];
  onChange: (taunts: string[]) => void;
}) {
  return (
    <fieldset tabIndex={-1}>
      <legend>Jokes during the fight</legend>
      {taunts.map((taunt, index) => (
        <div key={index} className="group">
          <TextField
            label={`Joke ${index + 1}`}
            value={taunt}
            max={TEXT_LIMITS.line}
            onChange={(text) => onChange(taunts.map((old, i) => (i === index ? text : old)))}
          />
          {taunts.length > TAUNT_COUNT.min && (
            <button
              type="button"
              className="link"
              onClick={(event) => {
                focusGroup(event);
                onChange(taunts.filter((_, i) => i !== index));
              }}
            >
              Remove joke {index + 1}
            </button>
          )}
        </div>
      ))}
      {taunts.length < TAUNT_COUNT.max && (
        <button type="button" className="link" onClick={() => onChange([...taunts, ''])}>
          Add a joke
        </button>
      )}
    </fieldset>
  );
}
