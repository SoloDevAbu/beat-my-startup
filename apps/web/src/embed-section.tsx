import type { MyGame } from '@bms/shared';
import { useState } from 'react';

/** The code that puts one boss on the maker's own site. */
export function EmbedSection({ game }: { game: MyGame }) {
  const [note, setNote] = useState<string | null>(null);
  const code = `<iframe src="${window.location.origin}/embed/${game.slug}" title="Boss fight" width="420" height="720" style="max-width:100%;border:0" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads" allow="autoplay; web-share; clipboard-write" loading="lazy"></iframe>`;
  return (
    <section>
      <h2>Put it on your site</h2>
      {game.status === 'published' ? (
        <>
          <p>Paste this where the boss should stand. It cannot touch the rest of your page.</p>
          <code className="snippet">{code}</code>
          <button
            type="button"
            className="link"
            onClick={() =>
              navigator.clipboard.writeText(code).then(
                () => setNote('Copied.'),
                () => setNote('Your browser did not allow that. Select the code and copy it.'),
              )
            }
          >
            Copy the code
          </button>
          <p role="status">{note}</p>
        </>
      ) : (
        <p>Publish your boss first, then the code appears here.</p>
      )}
    </section>
  );
}
