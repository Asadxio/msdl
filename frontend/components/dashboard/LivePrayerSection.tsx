import React, { useCallback, useEffect } from 'react';
import { PrayerTimesHeroCard } from '@/components/dashboard/PrayerTimesHeroCard';
import { usePrayerSchedule } from '@/hooks/usePrayerSchedule';
import { formatClock, resolveCityTimeZone } from '@/lib/prayerTimes';
import { savePrayerHeroTheme, type PrayerHeroThemeId } from '@/lib/prayerStorage';

interface LivePrayerSectionProps {
  /** Called only when schedule readiness flips between false <-> true */
  onScheduleReadyChange?: (ready: boolean) => void;
  noHorizontalMargin?: boolean;
}

/**
 * Self-contained Prayer Times section.
 * Owns the live 1s/10s countdown timer so ticks ONLY re-render this card
 * instead of the entire Home screen.
 */
export const LivePrayerSection = React.memo(function LivePrayerSection({
  onScheduleReadyChange,
  noHorizontalMargin,
}: LivePrayerSectionProps) {
  const {
    prayerSettings,
    now,
    prayersList,
    currentPrayer,
    nextPrayer,
    progressRatio,
    nextPrayerCountdownUrdu,
    isLocationUnavailable,
  } = usePrayerSchedule({ liveTick: true });

  const isReady = Boolean(currentPrayer && nextPrayer);

  useEffect(() => {
    onScheduleReadyChange?.(isReady);
  }, [isReady, onScheduleReadyChange]);

  const handleSelectTheme = useCallback((themeId: PrayerHeroThemeId) => {
    void savePrayerHeroTheme(themeId);
  }, []);

  const activeTimeZone = resolveCityTimeZone(prayerSettings || undefined);
  const formatCityTime = useCallback(
    (d: Date) => formatClock(d, activeTimeZone),
    [activeTimeZone]
  );

  return (
    <PrayerTimesHeroCard
      city={prayerSettings?.city}
      state={prayerSettings?.state}
      isLocationUnavailable={isLocationUnavailable}
      currentPrayer={currentPrayer}
      nextPrayer={nextPrayer}
      progressRatio={progressRatio}
      urduCountdown={nextPrayerCountdownUrdu}
      prayers={prayersList}
      now={now}
      formatTime={formatCityTime}
      themeId={prayerSettings?.heroTheme}
      onSelectTheme={handleSelectTheme}
      noHorizontalMargin={noHorizontalMargin}
    />
  );
});
