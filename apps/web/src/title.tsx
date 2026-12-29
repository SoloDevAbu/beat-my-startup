import { type ReactNode, useEffect, useRef } from 'react';

/** Takes the focus, because the button that had it is gone and a screen reader must hear the news. */
export function Title({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  );
}
