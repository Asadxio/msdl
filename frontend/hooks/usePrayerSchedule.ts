import { useEffect, useMemo, useRef, useState } from 'react';
import {
  calculatePrayerTimes,
  getPrayerCalculationSettings,
  getPrayerWindow,
  type PrayerTime,
} from '@/lib/prayerTimes';
import {
  loadPrayerSettings,
  type PrayerSettings,
  subscribeToPrayerSettings,
} from '@/lib/prayerStorage';
import { scheduleOfflinePrayerAlarms } from '@/lib/prayerAlarmService';
import { formatNextPrayerCountdownUrdu } from '@/lib/hijriFormat';

export interface PrayerScheduleState {
  prayerSettings: PrayerSettings | null;
  now: Date;
  prayersList: PrayerTime[];
  currentPrayer: PrayerTime | null;
  nextPrayer: PrayerTime | null;
  progressRatio: number;
  nextPrayerCountdownUrdu: string;
  isLocationUnavailable: boolean;
}

/**
 * Isolated prayer schedule hook.
 * Call inside leaf widgets (e.g. LivePrayerSection) so 1s/10s countdown ticks
 * never trigger re-renders across the entire Home screen tree.
 */
export function usePrayerSchedule(options?: { liveTick?: boolean }): PrayerScheduleState {
  const liveTick = options?.liveTick ?? true;
  const [prayerSettings, setPrayerSettings] = useState<PrayerSettings | null>(null);
  const [now, setNow] = useState(() => new Date());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let active = true;
    loadPrayerSettings().then((st) => {
      if (!active) return;
      setPrayerSettings(st);
      void scheduleOfflinePrayerAlarms(st).catch(() => {});
    });
    const unsub = subscribeToPrayerSettings((st) => {
      if (!active) return;
      setPrayerSettings(st);
      void scheduleOfflinePrayerAlarms(st).catch(() => {});
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const prayerCalculationData = useMemo(() => {
    if (!prayerSettings) {
      return { prayers: [] as PrayerTime[], current: null, next: null, progress: 0 };
    }
    const calcSettings = getPrayerCalculationSettings(
      prayerSettings.method === 'auto' ? prayerSettings.country : prayerSettings.method
    );
    const prayers = calculatePrayerTimes(
      now,
      prayerSettings.latitude,
      prayerSettings.longitude,
      calcSettings,
      prayerSettings.altitude
    );
    const window = getPrayerWindow(
      prayers,
      now,
      prayerSettings.latitude,
      prayerSettings.longitude,
      calcSettings,
      prayerSettings.altitude
    );
    return {
      prayers,
      current: window.current,
      next: window.next,
      progress: window.progress,
    };
  }, [prayerSettings, now]);

  const nextPrayerTimestamp = prayerCalculationData.next?.time?.getTime() ?? null;

  useEffect(() => {
    const getIntervalMs = () => {
      if (!liveTick) return 60000;
      if (!nextPrayerTimestamp) return 10000;
      const diff = nextPrayerTimestamp - Date.now();
      return diff > 0 && diff < 5 * 60 * 1000 ? 1000 : 10000;
    };

    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => setNow(new Date()), getIntervalMs());
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [nextPrayerTimestamp, liveTick]);

  const nextPrayerCountdownUrdu = useMemo(
    () =>
      formatNextPrayerCountdownUrdu(
        prayerCalculationData.next?.name,
        prayerCalculationData.next?.time,
        now
      ),
    [prayerCalculationData.next, now]
  );

  const isLocationUnavailable =
    !prayerSettings ||
    !prayerSettings.city ||
    prayerSettings.city === 'Location unavailable' ||
    prayerSettings.state === 'Permission needed';

  return {
    prayerSettings,
    now,
    prayersList: prayerCalculationData.prayers,
    currentPrayer: prayerCalculationData.current,
    nextPrayer: prayerCalculationData.next,
    progressRatio: prayerCalculationData.progress,
    nextPrayerCountdownUrdu,
    isLocationUnavailable,
  };
}
