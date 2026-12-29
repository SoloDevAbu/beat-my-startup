import { type MyPrize, PRIZE_LABEL_MAX, prizeSchema } from '@bms/shared';
import { type FormEvent, useId, useState } from 'react';
import { emailListUrl, fetchMyPrize, messageOf, removeMyPrize, saveMyPrize } from './api.ts';
import { useAction } from './use-action.ts';
import { useLoad } from './use-load.ts';

/** The prize of one game and the list of emails, on its edit page. */
export function PrizeSection({ slug }: { slug: string }) {
  const loaded = useLoad(slug, (signal) => fetchMyPrize(slug, signal));
  return (
    <section>
      <h2>Prize for winners</h2>
      {loaded && 'error' in loaded && <p role="alert">{messageOf(loaded.error)}</p>}
      {loaded && 'data' in loaded && <PrizeForm slug={slug} initial={loaded.data} />}
    </section>
  );
}

function PrizeForm({ slug, initial }: { slug: string; initial: MyPrize }) {
  const id = useId();
  const [state, setState] = useState(initial);
  const [note, setNote] = useState<string | null>(null);
  const { busy, error, run } = useAction();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const prize = prizeSchema.safeParse(values);
    if (!prize.success) return setNote(prize.error.issues[0]?.message ?? 'Please check the prize.');
    setNote(null);
    void run(async () => {
      setState(await saveMyPrize(slug, prize.data));
      setNote('Saved. Winners get this prize from now on.');
    });
  };

  const { winners, subscribers } = state;
  return (
    <>
      <p>
        Players see what they can win. They get the code after they win and confirm their email.
      </p>
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor={`${id}-label`}>What they win</label>
          <input
            id={`${id}-label`}
            name="label"
            defaultValue={state.prize?.label}
            placeholder="30% off your first year"
            maxLength={PRIZE_LABEL_MAX}
            required
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-code`}>Code</label>
          <input
            id={`${id}-code`}
            name="code"
            defaultValue={state.prize?.code}
            placeholder="BOSS30"
            maxLength={64}
            autoComplete="off"
            required
          />
          <small>Every winner gets the same code, so set a limit for it in your shop.</small>
        </div>
        <div className="actions">
          <button type="submit" className="button" aria-disabled={busy}>
            Save prize
          </button>
          {state.prize && (
            <button
              type="button"
              className="link"
              aria-disabled={busy}
              onClick={() =>
                run(async () => {
                  setState(await removeMyPrize(slug));
                  setNote('Players cannot win a prize now.');
                })
              }
            >
              Stop the prize
            </button>
          )}
        </div>
        <p role="status">{note}</p>
        {error && <p role="alert">{error}</p>}
      </form>
      <p>
        {winners} {winners === 1 ? 'winner' : 'winners'} so far, and {subscribers} said yes to your
        news.{' '}
        {subscribers > 0 && (
          <a href={emailListUrl(slug)} download>
            Download their emails
          </a>
        )}
      </p>
      {subscribers > 0 && (
        <p>
          <small>
            Download a new list before each mailing, because people can leave it. Every email you
            send needs an unsubscribe link.
          </small>
        </p>
      )}
    </>
  );
}
