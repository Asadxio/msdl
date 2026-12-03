import { Query, onSnapshot, QuerySnapshot, DocumentData } from 'firebase/firestore';

type Unsub = () => void;

type ListenerEntry = {
  count: number;
  unsub: Unsub;
  listeners: Set<(snap: QuerySnapshot<DocumentData>) => void>;
  errorCallbacks: Set<(err: unknown) => void>;
  latestSnap?: QuerySnapshot<DocumentData>;
};

const registry = new Map<string, ListenerEntry>();

export function stableQueryKey(parts: (string | number | boolean | undefined | null)[]): string {
  return parts.map((p) => String(p ?? '')).join('|');
}

export function subscribeDeduped(
  key: string,
  queryRef: Query<DocumentData>,
  cb: (snap: QuerySnapshot<DocumentData>) => void,
  onError?: (err: unknown) => void,
): Unsub {
  const existing = registry.get(key);
  if (existing) {
    existing.count += 1;
    existing.listeners.add(cb);
    if (onError) existing.errorCallbacks.add(onError);
    if (existing.latestSnap) {
      try {
        cb(existing.latestSnap);
      } catch {
        // ignore subscriber callback exception
      }
    }
    return () => releaseListener(key, cb, onError);
  }

  const listeners = new Set<(snap: QuerySnapshot<DocumentData>) => void>([cb]);
  const errorCallbacks = new Set<(err: unknown) => void>(onError ? [onError] : []);
  const unsub = onSnapshot(queryRef, (snap) => {
    const current = registry.get(key);
    if (!current) return;
    current.latestSnap = snap;
    current.listeners.forEach((fn) => fn(snap));
  }, (err) => {
    const current = registry.get(key);
    if (current) {
      current.errorCallbacks.forEach((errFn) => errFn(err));
    } else {
      onError?.(err);
    }
  });

  registry.set(key, { count: 1, unsub, listeners, errorCallbacks });
  return () => releaseListener(key, cb, onError);
}

function releaseListener(
  key: string,
  cb: (snap: QuerySnapshot<DocumentData>) => void,
  onError?: (err: unknown) => void,
) {
  const existing = registry.get(key);
  if (!existing) return;
  existing.listeners.delete(cb);
  if (onError) existing.errorCallbacks.delete(onError);
  existing.count = Math.max(0, existing.count - 1);
  if (existing.count === 0) {
    existing.unsub();
    registry.delete(key);
  }
}

export function getListenerMetrics() {
  return { active_keys: registry.size, active_subscriptions: Array.from(registry.values()).reduce((a, b) => a + b.count, 0) };
}
