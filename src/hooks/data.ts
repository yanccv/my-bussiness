import { useCallback, useEffect, useState } from 'react';
import { getDbStatus, initDb } from '@/db/client';

export function useDatabase() {
  const [status, setStatus] = useState(getDbStatus());

  useEffect(() => {
    let active = true;
    try {
      initDb();
    } catch {
      // status is refreshed below
    }
    Promise.resolve().then(() => {
      if (active) setStatus(getDbStatus());
    });
    return () => {
      active = false;
    };
  }, []);

  return { state: status.ready ? 'ready' : 'error', error: status.error };
}

export interface AsyncData<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export function useAsyncData<T>(loader: () => Promise<T>): AsyncData<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await loader());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [loader]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const result = await loader();
        if (!active) return;
        setData(result);
        setError(null);
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loader]);

  return { data, loading, error, reload };
}

export function useAsyncList<T>(loader: () => Promise<T[]>): Omit<AsyncData<T[]>, 'data'> & { data: T[] } {
  const { data, loading, error, reload } = useAsyncData(loader);
  return { data: data ?? [], loading, error, reload };
}