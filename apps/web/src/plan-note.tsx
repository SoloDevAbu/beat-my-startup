import type { Billing } from '@bms/shared';
import { Link } from 'wouter';
import { fetchBilling, messageOf, openPortal } from './api.ts';
import { useAction } from './use-action.ts';
import { useLoad } from './use-load.ts';

const date = (time: number) => new Date(time).toLocaleDateString('en', { dateStyle: 'long' });

function describe(pro: Billing['pro']): string {
  if (!pro) return "You don't have Pro. A game with Launch says so on its own page.";
  if (pro.state === 'ending') return `Pro ends on ${date(pro.until)}.`;
  if (pro.state === 'active') return `Pro is on. It renews on ${date(pro.until)}.`;
  return 'Your last payment for Pro failed. Update your card soon to keep it.';
}

/** The plan of the account, on the dashboard. */
export function PlanNote() {
  const billing = useLoad('billing', fetchBilling);
  const { busy, error, run } = useAction();
  if (!billing) return null;
  if ('error' in billing) return <p role="alert">{messageOf(billing.error)}</p>;
  const { pro, canManage } = billing.data;
  return (
    <>
      <p>
        {describe(pro)} {!pro && <Link href="/pricing">See what the others get</Link>}
      </p>
      {canManage && (
        <p>
          <button
            type="button"
            className="link"
            aria-disabled={busy}
            onClick={() => run(openPortal)}
          >
            Change card or cancel Pro
          </button>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
