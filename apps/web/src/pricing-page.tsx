import { LIMITS, PLANS } from '@bms/core';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { ApiRequestError, openCheckout } from './api.ts';
import { price } from './price.ts';
import { useAction } from './use-action.ts';

/** Optional, and set when the site is built. Real addresses do not belong in the repository. */
const CONTACT_EMAIL: string | undefined = import.meta.env.VITE_CONTACT_EMAIL;

export function PricingPage() {
  const { busy, error, run } = useAction();
  const [, navigate] = useLocation();

  const buyPro = () =>
    run(async () => {
      try {
        await openCheckout({ plan: 'pro' });
      } catch (problem) {
        if (!(problem instanceof ApiRequestError && problem.code === 'not-signed-in'))
          throw problem;
        navigate('/login?next=/pricing');
      }
    });

  return (
    <main className="page">
      <h1>Pick your weapon</h1>
      <p>Making a boss is free. Pay when it has work to do.</p>
      <ul className="plans">
        <PlanRow name={PLANS.free.name} cost={price('free')} per="for good">
          <p>
            A playable boss fight about your product, with a small Beat My Startup sign on it. Make{' '}
            {LIMITS.freeGamesPerPersonPerDay} a day and keep {PLANS.free.maxGames} live.
          </p>
          <Link href="/">Make a boss</Link>
        </PlanRow>
        <PlanRow name={PLANS.launch.name} cost={price('launch')} per="once, for one boss">
          <p>
            For launch day. No branding, a prize code for the people who win, and their emails as a
            list you can download.
          </p>
          <Link href="/dashboard">Choose a boss to launch</Link>
        </PlanRow>
        <PlanRow name={PLANS.pro.name} cost={price('pro')} per="a month">
          <p>
            Everything in Launch for all your bosses. Keep {PLANS.pro.maxGames} live, put them on
            your own site, and see full stats. Cancel when you like.
          </p>
          <button type="button" className="button" aria-disabled={busy} onClick={buyPro}>
            Get Pro
          </button>
          {error && <p role="alert">{error}</p>}
        </PlanRow>
        <PlanRow name={PLANS.sponsor.name} cost="Let's talk" per="for one week">
          <p>Your boss on the featured page for a week, clearly marked as sponsored.</p>
          {CONTACT_EMAIL ? (
            <a href={`mailto:${CONTACT_EMAIL}?subject=Sponsor%20a%20boss`}>Write to us</a>
          ) : (
            <p>Not open yet.</p>
          )}
        </PlanRow>
      </ul>
      <p>
        Prize codes and email lists work once you prove that the website is yours. That is free, and
        it keeps strangers from handing out prizes in your name.
      </p>
    </main>
  );
}

function PlanRow(props: { name: string; cost: string; per: string; children: ReactNode }) {
  return (
    <li>
      <h2>{props.name}</h2>
      <p>
        <strong>{props.cost}</strong> {props.per}
      </p>
      {props.children}
    </li>
  );
}
