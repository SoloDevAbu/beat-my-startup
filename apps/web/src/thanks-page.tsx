import type { Billing } from '@bms/shared';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'wouter';
import { fetchBilling } from './api.ts';

const CHECK_EVERY_MS = 2_000;
const GIVE_UP_MS = 60_000;

/** People come back here after paying. The address proves nothing, so this waits for the server. */
export function ThanksPage() {
  const [params] = useSearchParams();
  const boss = params.get('boss');
  const [state, setState] = useState<'waiting' | 'on' | 'late'>('waiting');

  useEffect(() => {
    const controller = new AbortController();
    const isOn = ({ pro, launched }: Billing) => (boss ? launched.includes(boss) : pro !== null);
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      // A failed check is not a failed payment, so keep trying until the time is up.
      const billing = await fetchBilling(controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      if (billing && isOn(billing)) return setState('on');
      if (Date.now() - startedAt > GIVE_UP_MS) return setState('late');
      timer = setTimeout(check, CHECK_EVERY_MS);
    };
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [boss]);

  const next = boss ? `/edit/${encodeURIComponent(boss)}` : '/dashboard';
  const plan = boss ? 'Launch' : 'Pro';
  return (
    <main className="page" aria-live="polite">
      {state === 'waiting' && (
        <>
          <h1>Checking your payment…</h1>
          <p>This takes a few seconds.</p>
        </>
      )}
      {state === 'on' && (
        <>
          <h1>{plan} is on</h1>
          <p>Thank you! Your startup is flattered.</p>
          <Link className="button" href={next}>
            {boss ? 'Back to your game' : 'See your games'}
          </Link>
        </>
      )}
      {state === 'late' && (
        <>
          <h1>Still waiting for the payment</h1>
          <p>
            We have no confirmation yet. If you paid, {plan} turns on by itself when it arrives, so
            you can close this page. You do not need to pay again.
          </p>
          <Link href={next}>Continue</Link>
        </>
      )}
    </main>
  );
}
