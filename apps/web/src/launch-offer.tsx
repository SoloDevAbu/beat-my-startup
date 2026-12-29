import type { MyGame } from '@bms/shared';
import { Link } from 'wouter';
import { fetchBilling, openCheckout } from './api.ts';
import { price } from './price.ts';
import { useAction } from './use-action.ts';
import { useLoad } from './use-load.ts';

/** The upgrade of one boss, on its edit page. */
export function LaunchOffer({ game, isChanged }: { game: MyGame; isChanged: boolean }) {
  const { busy, error, run } = useAction();
  const hasPro = game.plans.includes('pro');
  const billing = useLoad('billing', fetchBilling);
  const pro = billing && 'data' in billing ? billing.data.pro : null;
  if (hasPro && pro?.state !== 'ending') return <p>Pro is on for this boss.</p>;
  if (game.plans.includes('launch')) return <p>Launch is on for this boss.</p>;
  return (
    <section>
      <h2>Give this boss a launch</h2>
      {hasPro && <p>Your Pro is ending. Launch keeps this boss going.</p>}
      <p>
        {price('launch')} once, for this boss: no Beat My Startup branding, a prize code for
        winners, and their emails as a list you can download. Pro has all of that for every boss,
        and puts them on your own site. <Link href="/pricing">Compare plans</Link>
      </p>
      {!game.official && (
        <p>Prizes and emails also need proof that {new URL(game.siteUrl).hostname} is yours.</p>
      )}
      <button
        type="button"
        className="button"
        aria-disabled={busy || isChanged}
        onClick={() => {
          if (!isChanged) void run(() => openCheckout({ plan: 'launch', slug: game.slug }));
        }}
      >
        Get Launch for {price('launch')}
      </button>
      {isChanged && <p>Save your changes first.</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
