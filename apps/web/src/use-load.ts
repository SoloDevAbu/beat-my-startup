import { useEffect, useState } from 'react';

type Loaded<T> = { data: T } | { error: unknown } | null;

/** Loads once per `key`, and stops when the page closes. Null means it is still loading. */
export function useLoad<T>(key: string, load: (signal: AbortSignal) => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T>>(null);
  // `key` stands for everything `load` uses.
  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    load(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ data }),
      (error: unknown) => !controller.signal.aborted && setState({ error }),
    );
    return () => controller.abort();
  }, [key]);
  return state;
}
