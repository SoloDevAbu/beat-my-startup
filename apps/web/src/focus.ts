/**
 * Give this as `ref`, with tabIndex -1, to what replaces a pressed button. Without it the keyboard
 * focus is lost, and a screen reader does not say what changed.
 */
export const focusNew = (element: HTMLElement | null) => element?.focus();
