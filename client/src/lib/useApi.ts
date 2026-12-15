import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from './api';

interface Result<T> {
  key: string;
  data?: T;
  error?: string;
}

/**
 * Tiny data-fetching hook. Keeps the previous data while reloading so the
 * screen doesn't flash, and ignores responses for outdated requests.
 */
export function useApi<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const key = path === null ? '' : `${path}#${version}`;
  const [result, setResult] = useState<Result<T> | null>(null);

  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    api.get<T>(path).then(
      (data) => !cancelled && setResult({ key, data }),
      (e: unknown) =>
        !cancelled && setResult((prev) => ({ key, data: prev?.data, error: errorMessage(e) })),
    );
    return () => {
      cancelled = true;
    };
  }, [path, key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const mutate = useCallback(
    (fn: (data: T) => T) => setResult((r) => (r?.data ? { ...r, data: fn(r.data) } : r)),
    [],
  );

  return {
    data: result?.data,
    error: result?.key === key ? result.error : undefined,
    loading: path !== null && result?.key !== key,
    reload,
    mutate,
  };
}
