import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { CONTENT_ID } from './use-page-change.ts';

/** The header and footer of every page except the fight, which fills the screen. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top">
        <Link href="/" className="brand">
          <svg viewBox="0 0 7 6" shapeRendering="crispEdges" aria-hidden="true">
            <path d="M3 0h1v1h1v2h1v1h1v2h-2v-1h-3v1h-2v-2h1v-1h1v-2h1z" fill="currentColor" />
          </svg>
          Beat My Startup
        </Link>
        <nav aria-label="Main">
          <Link href="/featured" className="wide-only">
            Top bosses
          </Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/dashboard">Your bosses</Link>
        </nav>
      </header>
      <div id={CONTENT_ID} tabIndex={-1}>
        {children}
      </div>
      <footer className="bottom">
        <p>Beat My Startup. No bosses were harmed. They were asking for it.</p>
        <nav aria-label="More">
          <Link href="/">Make a boss</Link>
          <Link href="/featured">Bosses of the week</Link>
          <Link href="/leaderboard">Hardest bosses</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/remove">Remove my site</Link>
        </nav>
      </footer>
    </>
  );
}
