import {
  ARENA_IDS,
  ATTACK_COUNT,
  ATTACK_IDS,
  BODY_IDS,
  type BossConfig,
  bossConfigSchema,
  DIFFICULTIES,
  type MyGame,
  PROP_IDS,
  TAUNT_COUNT,
  TEXT_LIMITS,
} from '@bms/shared';
import { type FormEvent, useId, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { deleteMyGame, fetchMyGame, messageOf, saveMyGame, setPublished } from './api.ts';
import { StatusTag } from './status-tag.tsx';
import { useLoad } from './use-load.ts';

export function EditPage({ slug }: { slug: string }) {
  const state = useLoad(slug, (signal) => fetchMyGame(slug, signal));
  if (!state) return <main className="page">Finding your boss…</main>;
  if ('error' in state) {
    return (
      <main className="page">
        <h1>You can't edit this one</h1>
        <p role="alert">{messageOf(state.error)}</p>
        <p>
          If you made it, <Link href={`/login?next=/edit/${slug}`}>sign in</Link> or open it in the
          browser you made it with.
        </p>
      </main>
    );
  }
  return <Editor initial={state.data} />;
}

/** "aimed-shot" becomes "Aimed shot". */
const readable = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replaceAll('-', ' ');

function Editor({ initial }: { initial: MyGame }) {
  const [game, setGame] = useState(initial);
  const [config, setConfig] = useState(initial.config);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [, navigate] = useLocation();

  const change = (part: Partial<BossConfig>) => {
    setConfig({ ...config, ...part });
    setMessage(null);
  };
  const isChanged = config !== game.config;

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ text, isError: false });
    } catch (problem) {
      setMessage({ text: messageOf(problem), isError: true });
    } finally {
      setBusy(false);
    }
  };

  /** Keeps the saved version, so that later steps use the new revision. */
  const keep = (saved: MyGame) => {
    setGame(saved);
    setConfig(saved.config);
  };
  const save = async () => {
    if (isChanged) keep(await saveMyGame(game.slug, { revision: game.revision, config }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter;
    // The browser checks length and empty fields. This finds the rest, such as repeated attacks.
    const problem = bossConfigSchema.safeParse(config).error?.issues[0];
    if (problem) {
      setMessage({
        text: `${readable(String(problem.path[0]))}: ${problem.message}`,
        isError: true,
      });
      return;
    }
    void run(async () => {
      await save();
      if (button?.getAttribute('value') !== 'publish') return 'Saved.';
      if (!game.saved) {
        navigate(`/login?next=/edit/${game.slug}`);
        return null;
      }
      keep(await setPublished(game.slug, true));
      return 'Your boss is live. Go and share it!';
    });
  };

  return (
    <main className="page">
      <h1>Train your boss</h1>
      <p>
        <StatusTag status={game.status} /> Made from {game.siteUrl}
      </p>
      {game.status === 'published' && (
        <p>
          Your link:{' '}
          <Link href={`/g/${game.slug}`}>{`${window.location.origin}/g/${game.slug}`}</Link>
        </p>
      )}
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

        {(
          [
            ['introLine', 'When the fight starts'],
            ['enrageLine', 'When it gets angry'],
            ['defeatLine', 'When the player wins'],
            ['victoryLine', 'When the player loses'],
          ] as const
        ).map(([name, label]) => (
          <TextField
            key={name}
            label={label}
            value={config[name]}
            max={TEXT_LIMITS.line}
            onChange={(text) => change({ [name]: text })}
          />
        ))}

        <div className="actions">
          <button type="submit" className="button" disabled={busy || !isChanged}>
            Save
          </button>
          {game.status === 'draft' && (
            <button type="submit" value="publish" className="button" disabled={busy}>
              {game.saved ? 'Publish' : 'Sign in to publish'}
            </button>
          )}
        </div>
        <p role={message?.isError ? 'alert' : 'status'}>{message?.text}</p>
      </form>

      <div className="actions">
        {game.status === 'published' && (
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const saved = await setPublished(game.slug, false);
                setGame({ ...saved, config: game.config });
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
          disabled={busy}
          onClick={() => {
            if (!confirmDelete) return setConfirmDelete(true);
            void run(async () => {
              await deleteMyGame(game.slug);
              navigate(game.saved ? '/dashboard' : '/');
              return null;
            });
          }}
        >
          {confirmDelete ? 'Yes, delete it for good' : 'Delete this boss'}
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
    <fieldset>
      <legend>Attacks, first to last</legend>
      {attacks.map((attack, index) => {
        const replace = (part: Partial<typeof attack>) =>
          onChange(attacks.map((old) => (old === attack ? { ...old, ...part } : old)));
        return (
          <div key={attack.id} className="group">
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
                onClick={() => onChange(attacks.filter((old) => old !== attack))}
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
    <fieldset>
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
              onClick={() => onChange(taunts.filter((_, i) => i !== index))}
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
