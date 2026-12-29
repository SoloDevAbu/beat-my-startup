import { type FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'wouter';
import { askForRemoval, messageOf } from './api.ts';

export function RemovePage() {
  const [params] = useSearchParams();
  const [isSent, setIsSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isSent) {
    return (
      <main className="page">
        <h1>We got your request</h1>
        <p role="status">A person will look at it and write to you if something is not clear.</p>
        <Link href="/">Go home</Link>
      </main>
    );
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const read = (name: string) => String(values.get(name)).trim();
    setBusy(true);
    setError(null);
    try {
      await askForRemoval({ url: read('url'), email: read('email'), reason: read('reason') });
      setIsSent(true);
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page">
      <h1>Remove my site</h1>
      <p>
        Someone made a boss about your website and you don't like it? Tell us, and we will take it
        down. You don't need an account.
      </p>
      <form onSubmit={submit}>
        <label htmlFor="url">Game link or website</label>
        <input
          id="url"
          name="url"
          required
          maxLength={2048}
          defaultValue={params.get('url') ?? ''}
        />
        <label htmlFor="email">Your email, so that we can answer</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
        <label htmlFor="reason">Anything we should know (optional)</label>
        <textarea id="reason" name="reason" rows={4} maxLength={1000} />
        <button type="submit" className="button" aria-disabled={busy}>
          Ask for removal
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}
