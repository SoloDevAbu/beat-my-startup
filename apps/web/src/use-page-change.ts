import { SITE_PAGES } from '@bms/shared';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';

export const CONTENT_ID = 'content';

/**
 * Does what a browser does when it loads a page: a new title, the top of the page, and the focus.
 * Returns a number that goes up when someone opens the page they are already on.
 */
export function usePageChange() {
  const [path] = useLocation();
  const [reloads, setReloads] = useState(0);
  const here = `${reloads} ${path}`;
  // The server already sent the right title for the first page.
  const last = useRef(here);
  const wentBack = useRef(false);

  useEffect(() => {
    const onPop = () => {
      wentBack.current = true;
    };
    // The router sends this for every link, also for one to the same page.
    const onPush = () => {
      wentBack.current = false;
      if (last.current.endsWith(` ${window.location.pathname}`)) setReloads((n) => n + 1);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pushState', onPush);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pushState', onPush);
    };
  }, []);

  useEffect(() => {
    if (last.current === here) return;
    last.current = here;
    const isGame = path.startsWith('/g/');
    document.title = SITE_PAGES[path]?.title ?? `${isGame ? 'Boss fight | ' : ''}Beat My Startup`;
    // Going back returns to where the reader was, and the browser does that.
    if (!wentBack.current) {
      window.scrollTo(0, 0);
      document.getElementById(CONTENT_ID)?.focus({ preventScroll: true });
    }
    wentBack.current = false;
  }, [here, path]);
  return reloads;
}
