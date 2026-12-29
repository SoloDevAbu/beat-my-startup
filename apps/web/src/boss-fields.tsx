import {
  ARENA_IDS,
  ATTACK_COUNT,
  ATTACK_IDS,
  BODY_IDS,
  type BossConfig,
  DIFFICULTIES,
  PROP_IDS,
  TAUNT_COUNT,
  TEXT_LIMITS,
} from '@bms/shared';
import type { MouseEvent } from 'react';
import { ColorFields, readable, SelectField, TextField } from './fields.tsx';

const LINES = {
  introLine: 'When the fight starts',
  enrageLine: 'When it gets angry',
  defeatLine: 'When the player wins',
  victoryLine: 'When the player loses',
} as const;

/** The fields as the page calls them. A number follows for the ones in a list. */
export const BOSS_LABELS: Readonly<Record<string, string>> = {
  ...LINES,
  bossName: 'Boss name',
  bossTitle: 'Title',
  productName: 'Product name',
  attacks: 'Name of attack',
  taunts: 'Joke',
};

interface BossFieldsProps {
  config: BossConfig;
  onChange: (part: Partial<BossConfig>) => void;
}

/** Everything a maker can change about a boss. */
export function BossFields({ config, onChange: change }: BossFieldsProps) {
  return (
    <>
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

      <ColorFields palette={config.palette} onChange={(palette) => change({ palette })} />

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
    </>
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
