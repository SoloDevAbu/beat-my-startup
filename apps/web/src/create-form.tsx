import { GAME_KINDS, type GameKind } from '@bms/shared';
import { type FormEvent, useState } from 'react';
import { useLocation, useSearchParams } from 'wouter';
import { createGame, messageOf } from './api.ts';

const KINDS: Readonly<Record<GameKind, { name: string; about: string; busy: string }>> = {
  boss: {
    name: 'Boss fight',
    about: 'Dodge its attacks for 45 seconds.',
    busy: 'Making your boss…',
  },
  merge: {
    name: 'Merge puzzle',
    about: 'Drop things, and join two of a kind.',
    busy: 'Making your game…',
  },
};

/**
 * Other sites can send makers here with `?url=`, `?category=` and `?game=` filled in. Nothing is made
 * before the maker presses the button, because a link must not use up their games.
 */
export function CreateForm() {
  const [, navigate] = useLocation();
  const [params] = useSearchParams();
  const [kind, setKind] = useState<GameKind>(params.get('game') === 'merge' ? 'merge' : 'boss');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const url = String(new FormData(event.currentTarget).get('url')).trim();
    // The category belongs to the address in the link, not to one typed over it.
    const category = url === params.get('url')?.trim() ? params.get('category')?.trim() : null;
    setBusy(true);
    setError(null);
    try {
      const { slug } = await createGame({
        url,
        kind,
        ...(category && { category: category.slice(0, 60) }),
      });
      navigate(`/edit/${slug}`);
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <fieldset className="kinds">
        <legend>What should we make?</legend>
        {GAME_KINDS.map((id) => (
          <label key={id}>
            <input
              type="radio"
              name="kind"
              value={id}
              checked={kind === id}
              onChange={() => setKind(id)}
            />
            <strong>{KINDS[id].name}</strong>
            <small>{KINDS[id].about}</small>
          </label>
        ))}
      </fieldset>
      <label htmlFor="url">Your website</label>
      {/* Not type="url", because that refuses "example.com" without "https://". */}
      <input
        id="url"
        name="url"
        inputMode="url"
        autoComplete="url"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="example.com"
        defaultValue={params.get('url')?.slice(0, 2_048)}
        required
        minLength={4}
        maxLength={2048}
      />
      <button type="submit" className="button" disabled={busy}>
        {busy ? KINDS[kind].busy : kind === 'boss' ? 'Make my boss' : 'Make my game'}
      </button>
      <p role="status">{busy && 'Reading your website. This takes up to 20 seconds.'}</p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
