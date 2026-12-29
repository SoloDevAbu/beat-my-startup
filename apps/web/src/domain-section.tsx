import { useRef, useState } from 'react';
import { checkDomain, fetchDomainProof, messageOf } from './api.ts';
import { CopyButton } from './copy-button.tsx';
import { useLoad } from './use-load.ts';

/** Shows how to prove that the website belongs to the maker, and runs the check. */
export function DomainSection({ slug }: { slug: string }) {
  const proof = useLoad(slug, (signal) => fetchDomainProof(slug, signal));
  const [isDone, setIsDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const doneBox = useRef<HTMLParagraphElement>(null);

  if (!proof) return null;
  if ('error' in proof) return <p role="alert">{messageOf(proof.error)}</p>;
  if (proof.data.official || isDone) {
    return (
      <p ref={doneBox} tabIndex={-1} role="status">
        <span className="tag">Official</span> This site is yours.
      </p>
    );
  }

  const check = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await checkDomain(slug);
      setIsDone(true);
      requestAnimationFrame(() => doneBox.current?.focus());
    } catch (problem) {
      setError(messageOf(problem));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h2>Is this your site?</h2>
      <p>
        Until you prove it, your boss is marked “Unofficial” and stays out of public lists. Add one
        of these to your site, then check.
      </p>
      <h3>In the head of your page</h3>
      <code className="copy">{proof.data.metaTag}</code>
      <CopyButton text={proof.data.metaTag}>Copy the tag</CopyButton>
      <h3>Or as a DNS TXT record</h3>
      <p>Name</p>
      <code className="copy">{proof.data.dnsName}</code>
      <p>Value</p>
      <code className="copy">{proof.data.dnsValue}</code>
      {error && <p role="alert">{error}</p>}
      <p>
        <button type="button" className="button" aria-disabled={busy} onClick={check}>
          {busy ? 'Looking…' : 'Check my site'}
        </button>
      </p>
    </section>
  );
}
