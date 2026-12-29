import { type FormEvent, useState } from 'react';
import { useLocation } from 'wouter';
import { createGame, messageOf } from './api.ts';

export function CreateForm() {
  const [, navigate] = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const url = String(new FormData(event.currentTarget).get('url')).trim();
    setBusy(true);
    setError(null);
    try {
      const { slug } = await createGame(url);
      navigate(`/edit/${slug}`);
    } catch (problem) {
      setError(messageOf(problem));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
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
        required
        minLength={4}
        maxLength={2048}
      />
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Making your boss…' : 'Make my boss'}
      </button>
      <p role="status">{busy && 'Reading your website. This takes up to 20 seconds.'}</p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
