import type { UnlockedPrize } from '@bms/shared';
import { useState } from 'react';
import { Link } from 'wouter';
import { agreeToNews, unlockPrize } from './api.ts';
import { focusNew } from './focus.ts';
import { useAction } from './use-action.ts';

/** The email leads here. The button is needed because mail scanners open every link they see. */
export function PrizePage() {
  const token = window.location.hash.slice(1);
  const [prize, setPrize] = useState<UnlockedPrize | null>(null);
  const [agreed, setAgreed] = useState(false);
  const { busy, error, run } = useAction();

  if (prize) {
    return (
      <main className="page">
        <h1 ref={focusNew} tabIndex={-1}>
          {prize.label}
        </h1>
        <p>Your code for {prize.productName}:</p>
        <code className="prize-code">{prize.code}</code>
        <a className="button" href={prize.siteUrl}>
          Use it at {new URL(prize.siteUrl).hostname}
        </a>
        <h2>Want more from {prize.productName}?</h2>
        {prize.getsNews || agreed ? (
          <p ref={agreed ? focusNew : undefined} tabIndex={-1}>
            You get their news by email.
          </p>
        ) : (
          <>
            <p>They get your email address only if you say yes. The prize is yours either way.</p>
            <button
              type="button"
              className="link"
              aria-disabled={busy}
              onClick={() =>
                run(async () => {
                  await agreeToNews(token);
                  setAgreed(true);
                })
              }
            >
              Yes, {prize.productName} may send me news
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <p>
          <a href={prize.dataUrl}>Stop the news or delete my data</a>
        </p>
      </main>
    );
  }
  return (
    <main className="page">
      <h1>The boss dropped something</h1>
      {token ? (
        <button
          type="button"
          className="button"
          aria-disabled={busy}
          onClick={() => run(async () => setPrize(await unlockPrize(token)))}
        >
          Open my prize
        </button>
      ) : (
        <p role="alert">This link is not complete. Open the one in the email again.</p>
      )}
      {error && <p role="alert">{error}</p>}
      <p>
        <Link href="/">Make a boss for your startup</Link>
      </p>
    </main>
  );
}
