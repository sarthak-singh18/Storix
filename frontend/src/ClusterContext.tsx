import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import { api, ApiError, getSession } from './api';
import type { Overview, StorageObject, ClusterEvent, Ring, Maintenance, Session } from './types';
import { Toast } from './components/UI';
type Context = {
  overview: Overview | null;
  objects: StorageObject[];
  events: ClusterEvent[];
  ring: Ring | null;
  maintenance: Maintenance | null;
  loading: boolean;
  error: string;
  streamConnected: boolean;
  refresh: () => Promise<void>;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  notify: (message: string, error?: boolean) => void;
  busy: boolean;
  session: Session;
};
const ClusterContext = createContext<Context | null>(null);
export function useCluster() {
  const c = useContext(ClusterContext);
  if (!c) throw new Error('Cluster provider required');
  return c;
}
export function ClusterProvider({
  session,
  onExpired,
  children,
}: {
  session: Session;
  onExpired: (s: Session) => void;
  children: ReactNode;
}) {
  const [overview, setOverview] = useState<Overview | null>(null),
    [objects, setObjects] = useState<StorageObject[]>([]),
    [events, setEvents] = useState<ClusterEvent[]>([]),
    [ring, setRing] = useState<Ring | null>(null),
    [maintenance, setMaintenance] = useState<Maintenance | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [streamConnected, setStreamConnected] = useState(false),
    [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const active = useRef(true),
    inFlight = useRef(false),
    refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notify = useCallback((message: string, error = false) => setToast({ message, error }), []);
  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const [o, b, e, r, m] = await Promise.all([
        api<Overview>('/cluster/overview'),
        api<StorageObject[]>('/objects'),
        api<ClusterEvent[]>('/events?limit=500'),
        api<Ring>('/cluster/ring'),
        api<Maintenance>('/integrity/status'),
      ]);
      if (active.current) {
        setOverview(o);
        setObjects(b);
        setEvents(e);
        setRing(r);
        setMaintenance(m);
        setError('');
      }
    } catch (e) {
      if (active.current) {
        setError((e as Error).message);
        if (e instanceof ApiError && e.status === 401)
          getSession()
            .then(onExpired)
            .catch(() => {});
      }
    } finally {
      inFlight.current = false;
      if (active.current) setLoading(false);
    }
  }, [onExpired]);
  useEffect(() => {
    active.current = true;
    refresh();
    const timer = setInterval(refresh, 6000);
    const stream = new EventSource('/api/v1/events/stream');
    stream.onopen = () => setStreamConnected(true);
    stream.onerror = () => setStreamConnected(false);
    stream.addEventListener('cluster-event', () => {
      if (!refreshTimer.current)
        refreshTimer.current = setTimeout(() => {
          refreshTimer.current = null;
          refresh();
        }, 500);
    });
    return () => {
      active.current = false;
      clearInterval(timer);
      stream.close();
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [refresh]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  async function run<T>(action: () => Promise<T>, message?: string) {
    setBusy(true);
    try {
      const result = await action();
      await refresh();
      if (message) notify(message);
      return result;
    } catch (e) {
      notify((e as Error).message, true);
      await refresh();
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return (
    <ClusterContext.Provider
      value={{
        overview,
        objects,
        events,
        ring,
        maintenance,
        loading,
        error,
        streamConnected,
        refresh,
        run,
        notify,
        busy,
        session,
      }}
    >
      {children}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </ClusterContext.Provider>
  );
}
