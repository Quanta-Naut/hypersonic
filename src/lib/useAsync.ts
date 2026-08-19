import { useCallback, useEffect, useState } from "react";

/**
 * Minimal async-data hook: runs `fn` whenever `deps` change, exposing
 * `data`, `error`, `loading` and a `retry` trigger.
 */
export function useAsync<T>(
  fn: () => Promise<T>,
  deps: readonly unknown[],
  opts: { enabled?: boolean } = {},
): { data: T | null; error: Error | null; loading: boolean; retry: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  const retry = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (opts.enabled === false) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fn().then(
      (d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      },
      (e) => {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)));
      },
    ).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, opts.enabled]);

  return { data, error, loading, retry };
}
