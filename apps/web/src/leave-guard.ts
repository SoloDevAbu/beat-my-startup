import type { AroundNavHandler } from 'wouter';

let mayLeave: (() => boolean) | null = null;

/** Asks before a link takes the reader away. Null when there is nothing to lose. */
export function setLeaveGuard(guard: (() => boolean) | null) {
  mayLeave = guard;
}

export const guardedNav: AroundNavHandler = (navigate, to, options) => {
  if (mayLeave && !mayLeave()) return;
  navigate(to, options);
};
