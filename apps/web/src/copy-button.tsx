import { useState } from 'react';

/** Copies a text, and says so. */
export function CopyButton({ text, children }: { text: string; children: string }) {
  const [note, setNote] = useState('');
  return (
    <span className="actions">
      <button
        type="button"
        className="link"
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => setNote('Copied.'),
            () => setNote('Your browser did not allow that. Select the text and copy it.'),
          )
        }
      >
        {children}
      </button>
      <span aria-live="polite">{note}</span>
    </span>
  );
}
