type AudioSourceKey = 'global' | 'quran_reader' | 'dars_recording' | 'azaan' | 'voice_note';

const activeStoppers = new Map<AudioSourceKey, () => Promise<void> | void>();

export async function claimAudioFocus(
  source: AudioSourceKey,
  onRevoke: () => Promise<void> | void,
): Promise<void> {
  const entries = Array.from(activeStoppers.entries());
  activeStoppers.set(source, onRevoke);
  await Promise.all(
    entries
      .filter(([key]) => key !== source)
      .map(async ([key, stopFn]) => {
        activeStoppers.delete(key);
        try {
          await stopFn();
        } catch {
          // ignore cleanup failure from inactive audio source
        }
      })
  );
}

export function releaseAudioFocus(source: AudioSourceKey): void {
  activeStoppers.delete(source);
}
