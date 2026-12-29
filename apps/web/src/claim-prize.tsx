import { type FormEvent, useId, useState } from 'react';
import { claimPrize } from './api.ts';
import { focusNew } from './focus.ts';
import { useAction } from './use-action.ts';

interface ClaimPrizeProps {
  /** From the receipt of an accepted win. Undefined until the server has checked the fight. */
  playId: string | undefined;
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
        <p ref={focusNew} tabIndex={-1}>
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
    if (!playId) return;
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    void run(async () => {
      await claimPrize({ playId, email });
      setSentTo(email);
    });
  };

  return (
    <section>
      <h2>Your prize: {label}</h2>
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
        <button type="submit" className="button" aria-disabled={busy || !playId}>
          {playId ? 'Send my prize' : 'Checking your win…'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      <p>
        <small>
          We use your address only to send this prize, and {productName} does not see it. You can
          delete it any time with a link in the email.
        </small>
      </p>
    </section>
  );
}
