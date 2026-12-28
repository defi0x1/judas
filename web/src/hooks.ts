import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiError } from "./api";

/** Server time minus this device's time, updated by every response that carries `now`. */
let skew = 0;
export function syncClock<T extends { now: number }>(data: T): T {
  skew = data.now - Date.now();
  return data;
}

/** Current server time, re-rendering four times a second. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + skew), 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const subscribePath = (changed: () => void) => {
  addEventListener("popstate", changed);
  return () => removeEventListener("popstate", changed);
};
export const usePath = () => useSyncExternalStore(subscribePath, () => location.pathname);
export function go(path: string) {
  if (path === location.pathname) return;
  history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  scrollTo(0, 0);
}

export type Poll<T> = {
  data: T | null;
  error: ApiError | null;
  /** Shows data returned by an action, and drops any older response still on its way. */
  set: (data: T) => void;
  refresh: () => void;
};

/**
 * Loads `key` again `ms` after each answer, so requests never overlap. Stops while the tab is hidden,
 * when `ms` is null, or when `key` is null. Keeps the last data when a request fails.
 */
export function usePoll<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>, ms: number | null): Poll<T> {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: ApiError | null }>({
    key: null,
    data: null,
    error: null,
  });
  const loadRef = useRef(load);
  loadRef.current = load;
  const keyRef = useRef(key);
  keyRef.current = key;
  const version = useRef(0);
  const tickNow = useRef(() => {});

  useEffect(() => {
    if (key === null || ms === null) return;
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;

    const tick = async () => {
      clearTimeout(timer);
      if (running || document.hidden || stop.signal.aborted) return;
      running = true;
      const started = version.current;
      const fresh = () => !stop.signal.aborted && started === version.current;
      try {
        const data = await loadRef.current(stop.signal);
        if (fresh()) setState({ key, data, error: null });
      } catch (e) {
        const error = e instanceof ApiError ? e : new ApiError("Something went wrong.", 0, true);
        if (fresh()) setState((old) => ({ key, data: old.key === key ? old.data : null, error }));
      }
      const outdated = started !== version.current;
      running = false;
      if (!stop.signal.aborted) timer = setTimeout(tick, outdated ? 0 : ms);
    };

    tickNow.current = tick;
    document.addEventListener("visibilitychange", tick);
    void tick();
    return () => {
      stop.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
      tickNow.current = () => {};
    };
  }, [key, ms]);

  const set = useCallback(
    (data: T) => {
      if (keyRef.current !== key) return;
      version.current++;
      setState({ key, data, error: null });
    },
    [key],
  );
  const refresh = useCallback(() => {
    version.current++;
    tickNow.current();
  }, []);

  const current = state.key === key ? state : { data: null, error: null };
  return { data: current.data, error: current.error, set, refresh };
}
