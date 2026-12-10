import { useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';

/**
 * Hidden multi-tap trigger for the platform owner console.
 * Normal users see nothing and triggering it when `!allowed` is a silent no-op.
 */
export function useHiddenOwnerTrigger(options: {
  allowed: boolean;
  requiredTaps?: number;
  windowMs?: number;
  onUnlock: () => void;
}) {
  const { allowed, requiredTaps = 5, windowMs = 2500, onUnlock } = options;
  const tapStateRef = useRef<{ count: number; startedAt: number }>({ count: 0, startedAt: 0 });

  return useCallback(() => {
    if (!allowed) return;
    const now = Date.now();
    if (now - tapStateRef.current.startedAt > windowMs) {
      tapStateRef.current = { count: 1, startedAt: now };
      return;
    }
    const nextCount = tapStateRef.current.count + 1;
    tapStateRef.current.count = nextCount;
    if (nextCount >= requiredTaps) {
      tapStateRef.current = { count: 0, startedAt: 0 };
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}
      onUnlock();
    }
  }, [allowed, requiredTaps, windowMs, onUnlock]);
}
