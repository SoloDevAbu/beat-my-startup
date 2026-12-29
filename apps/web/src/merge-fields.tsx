import {
  ARENA_IDS,
  BODY_IDS,
  type BodyId,
  DIFFICULTIES,
  MERGE_NAME_MAX,
  MERGE_SET_IDS,
  MERGE_SET_LABELS,
  type MergeConfig,
  type MergeSet,
  type MergeSetId,
  TEXT_LIMITS,
} from '@bms/shared';
import { loadMergeSet } from '@bms/shared/merge-sets';
import { useRef, useState } from 'react';
import { ColorFields, SelectField, TextField } from './fields.tsx';
import { Token, useMergeSet } from './tokens.tsx';

const LINES = {
  introLine: 'When the game starts',
  winLine: 'When the player wins',
  loseLine: 'When the box is too full',
} as const;

/** The fields as the page calls them. A number follows for the ones in a list. */
export const MERGE_LABELS: Readonly<Record<string, string>> = {
  ...LINES,
  productName: 'Product name',
  names: 'Name of thing',
};

/** Each boss has its own song, so these are the same songs under names of their own. */
const SONG_LABELS: Readonly<Record<BodyId, string>> = {
  clock: 'Ticking',
  hydra: 'Wild',
  golem: 'Stomping',
  blob: 'Bouncy',
  spider: 'Sneaky',
  ghost: 'Dreamy',
  robot: 'Electric',
  kraken: 'Deep',
};

type Words = Pick<
  MergeConfig,
  'set' | 'names' | 'introLine' | 'winLine' | 'loseLine' | 'arena' | 'song'
>;

const wordsOf = ({ id, items, introLine, winLine, loseLine, arena, song }: MergeSet): Words => ({
  ...{ set: id, names: items.map(({ name }) => name) },
  ...{ introLine, winLine, loseLine, arena, song },
});

const LINE_KEYS = ['introLine', 'winLine', 'loseLine'] as const;

const wordsOnly = (set: MergeSet) => {
  const { names, introLine, winLine, loseLine } = wordsOf(set);
  return { names, introLine, winLine, loseLine };
};

/**
 * Other pictures bring their own names and jokes, place and music. What the maker wrote or chose
 * since `old` stays as it is.
 */
export function withWords(config: MergeConfig, old: Words, next: Words): MergeConfig {
  const keep = <T,>(mine: T, before: T, after: T) => (mine === before ? after : mine);
  return {
    ...config,
    set: next.set,
    names: config.names.map((name, i) => keep(name, old.names[i] ?? '', next.names[i] ?? name)),
    introLine: keep(config.introLine, old.introLine, next.introLine),
    winLine: keep(config.winLine, old.winLine, next.winLine),
    loseLine: keep(config.loseLine, old.loseLine, next.loseLine),
    arena: keep(config.arena, old.arena, next.arena),
    song: keep(config.song, old.song, next.song),
  };
}

interface MergeFieldsProps {
  config: MergeConfig;
  /** Nobody changed the game yet, so its words are from us and not from the maker. */
  isNew: boolean;
  onChange: (part: Partial<MergeConfig>) => void;
}

/** Everything a maker can change about a merge game. */
export function MergeFields({ config, isNew, onChange }: MergeFieldsProps) {
  const set = useMergeSet(config.set);
  /** Shown at once, while its words still load. */
  const [pending, setPending] = useState<MergeSetId | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(config);
  latest.current = config;
  // Words from the AI belong to these pictures, and come back with them.
  const [opened] = useState<Words | null>(isNew ? config : null);
  const wordsFor = async (id: MergeSetId) =>
    id === opened?.set ? opened : wordsOf(await loadMergeSet(id));
  const wanted = useRef<MergeSetId>(config.set);

  const choose = async (id: MergeSetId) => {
    wanted.current = id;
    setPending(id);
    setFailed(false);
    try {
      const [old, next] = await Promise.all([wordsFor(latest.current.set), wordsFor(id)]);
      // Only the last choice counts, and it must not undo what was typed since.
      if (wanted.current === id) onChange(withWords(latest.current, old, next));
    } catch {
      if (wanted.current === id) setFailed(true);
    }
    if (wanted.current === id) setPending(null);
  };

  const own = set && wordsOnly(set);
  const isOwn =
    own &&
    LINE_KEYS.every((key) => config[key] === own[key]) &&
    config.names.every((name, i) => name === own.names[i]);

  return (
    <>
      <TextField
        label="Product name"
        value={config.productName}
        max={TEXT_LIMITS.productName}
        onChange={(productName) => onChange({ productName })}
      />
      <SelectField
        label="Pictures"
        value={pending ?? config.set}
        options={MERGE_SET_IDS}
        labels={MERGE_SET_LABELS}
        onChange={(id) => void choose(id)}
      />
      {own && !isOwn && (
        <button type="button" className="link" onClick={() => onChange(own)}>
          Use the standard words of these pictures
        </button>
      )}
      {failed && <p role="alert">These pictures did not load. Please try again.</p>}
      <fieldset>
        <legend>The seven things, from the smallest to the goal</legend>
        {config.names.map((name, i) => (
          <div key={i} className="thing">
            {set ? (
              <Token set={set} palette={config.palette} level={i + 1} />
            ) : (
              <span className="token" />
            )}
            <TextField
              label={`Name of thing ${i + 1}`}
              value={name}
              max={MERGE_NAME_MAX}
              onChange={(text) =>
                onChange({ names: config.names.map((old, at) => (at === i ? text : old)) })
              }
            />
          </div>
        ))}
      </fieldset>
      <SelectField
        label="Difficulty"
        value={config.difficulty}
        options={DIFFICULTIES}
        onChange={(difficulty) => onChange({ difficulty })}
      />
      <SelectField
        label="Place"
        value={config.arena}
        options={ARENA_IDS}
        onChange={(arena) => onChange({ arena })}
      />
      <SelectField
        label="Music"
        value={config.song}
        options={BODY_IDS}
        labels={SONG_LABELS}
        onChange={(song) => onChange({ song })}
      />
      <ColorFields palette={config.palette} onChange={(palette) => onChange({ palette })} />
      {(Object.keys(LINES) as (keyof typeof LINES)[]).map((name) => (
        <TextField
          key={name}
          label={LINES[name]}
          value={config[name]}
          max={TEXT_LIMITS.line}
          onChange={(text) => onChange({ [name]: text })}
        />
      ))}
    </>
  );
}
