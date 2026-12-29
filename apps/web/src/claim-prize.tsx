import { type FormEvent, useId, useState } from 'react';
import { claimPrize } from './api.ts';
import { useAction } from './use-action.ts';

interface ClaimPrizeProps {
  /** From the receipt of an accepted win. */
  playId: string;
  /** What they win, such as "30% off". */
  label: string;
  productName: string;
}

/** Shown to a winner. The code comes by email, so it never passes through this page. */
export function ClaimPrizeForm({ playId, label, productName }: ClaimPrizeProps) {
  const id = useId();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  if (sentTo) {
    return (
      <section>
        <p role="status">
          We sent a link to <strong>{sentTo}</strong>. Open it to get your prize.
        </p>
        <button type="button" className="link" onClick={() => setSentTo(null)}>
          Use another address
        </button>
      </section>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    void run(async () => {
      await claimPrize({ playId, email, wantsNews: form.has('news') });
      setSentTo(email);
    });
  };

  return (
    <section>
      <h2>You won: {label}</h2>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor={`${id}-email`}>Where should we send it?</label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
          />
        </div>
        <label className="check">
          <input type="checkbox" name="news" />
          <span>{productName} may also send me news. You can win without this.</span>
        </label>
        <button type="submit" className="button" aria-disabled={busy}>
          Send my prize
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      <p>
        <small>
          We use your address only to send this prize. {productName} gets it only if you tick the
          box. You can delete it any time from the email. <a href="/privacy">Privacy</a>
        </small>
      </p>
    </section>
  );
}
