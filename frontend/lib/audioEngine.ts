/**
 * audioEngine.ts — Expo SDK 54 `expo-audio` compatibility adapter (P2-02).
 *
 * Replaces legacy `expo-av` Audio APIs with native `expo-audio@~1.1.1` players &
 * recorders while preserving existing playback/recording lifecycles, millisecond
 * status contracts, pitch-corrected playback rates, background playback, and
 * strict resource cleanup (`remove()` / `listener.remove()`).
 */
import {
  AudioModule,
  AudioQuality,
  IOSOutputFormat,
  RecordingPresets,
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync as expoSetAudioModeAsync,
  type AudioMode,
  type AudioPlayer,
  type AudioRecorder,
  type AudioSource,
  type AudioStatus,
  type RecorderState,
  type RecordingOptions,
} from 'expo-audio';

export type LegacyAudioMode = {
  allowsRecordingIOS?: boolean;
  playsInSilentModeIOS?: boolean;
  staysActiveInBackground?: boolean;
  shouldDuckAndroid?: boolean;
  playThroughEarpieceAndroid?: boolean;
  interruptionModeIOS?: number;
  interruptionModeAndroid?: number;
};

export type AVPlaybackStatusLoaded = {
  isLoaded: true;
  isPlaying: boolean;
  isBuffering: boolean;
  isLooping: boolean;
  didJustFinish: boolean;
  positionMillis: number;
  durationMillis: number;
  rate: number;
  shouldCorrectPitch: boolean;
  volume: number;
  uri?: string;
};

export type AVPlaybackStatusError = {
  isLoaded: false;
  error?: string;
};

export type AVPlaybackStatus = AVPlaybackStatusLoaded | AVPlaybackStatusError;

export type AudioPlaybackInitStatus = {
  shouldPlay?: boolean;
  positionMillis?: number;
  rate?: number;
  shouldCorrectPitch?: boolean;
  isLooping?: boolean;
  volume?: number;
  isMuted?: boolean;
  progressUpdateIntervalMillis?: number;
};

type StatusCallback = ((status: AVPlaybackStatus) => void) | null | undefined;
type EventSubscription = { remove?: () => void } | null;

function mapAudioStatus(status: AudioStatus): AVPlaybackStatusLoaded {
  return {
    isLoaded: true,
    isPlaying: Boolean(status.playing),
    isBuffering: Boolean(status.isBuffering),
    isLooping: Boolean(status.loop),
    didJustFinish: Boolean(status.didJustFinish),
    positionMillis: Math.max(0, Math.round((status.currentTime || 0) * 1000)),
    durationMillis: Math.max(0, Math.round((status.duration || 0) * 1000)),
    rate: typeof status.playbackRate === 'number' ? status.playbackRate : 1.0,
    shouldCorrectPitch: status.shouldCorrectPitch !== false,
    volume: 1.0,
  };
}

function normalizeAudioSource(source: AudioSource | string | number): AudioSource {
  if (typeof source === 'string' || typeof source === 'number') {
    return source;
  }
  return source;
}

export class SoundHandle {
  private player: AudioPlayer;
  private subscription: EventSubscription = null;
  private callback: StatusCallback = null;
  private removed = false;

  constructor(player: AudioPlayer) {
    this.player = player;
  }

  private attachListener() {
    this.detachListener();
    if (!this.callback || this.removed) return;
    const cb = this.callback;
    const sub = this.player.addListener('playbackStatusUpdate', (status: AudioStatus) => {
      if (this.removed) return;
      if (!status?.isLoaded) {
        cb({ isLoaded: false });
        return;
      }
      cb(mapAudioStatus(status));
    });
    this.subscription = sub || null;
  }

  private detachListener() {
    if (this.subscription?.remove) {
      try {
        this.subscription.remove();
      } catch {
        // Ignore teardown race
      }
    }
    this.subscription = null;
  }

  setOnPlaybackStatusUpdate(callback: StatusCallback): void {
    this.callback = callback || null;
    if (this.callback) {
      this.attachListener();
    } else {
      this.detachListener();
    }
  }

  async playAsync(): Promise<void> {
    if (this.removed) return;
    this.player.play();
  }

  async pauseAsync(): Promise<void> {
    if (this.removed) return;
    this.player.pause();
  }

  async stopAsync(): Promise<void> {
    if (this.removed) return;
    this.player.pause();
    await this.player.seekTo(0).catch(() => {});
  }

  async replayAsync(): Promise<void> {
    if (this.removed) return;
    await this.player.seekTo(0).catch(() => {});
    this.player.play();
  }

  async setPositionAsync(positionMillis: number): Promise<void> {
    if (this.removed) return;
    const seconds = Math.max(0, positionMillis / 1000);
    await this.player.seekTo(seconds);
  }

  async setRateAsync(rate: number, shouldCorrectPitch = true): Promise<void> {
    if (this.removed) return;
    this.player.shouldCorrectPitch = shouldCorrectPitch;
    this.player.setPlaybackRate(rate, shouldCorrectPitch ? 'high' : undefined);
  }

  async setIsLoopingAsync(isLooping: boolean): Promise<void> {
    if (this.removed) return;
    this.player.loop = isLooping;
  }

  async setVolumeAsync(volume: number): Promise<void> {
    if (this.removed) return;
    this.player.volume = Math.max(0, Math.min(1, volume));
  }

  async getStatusAsync(): Promise<AVPlaybackStatus> {
    if (this.removed) return { isLoaded: false };
    const status = this.player.currentStatus;
    if (!status?.isLoaded) return { isLoaded: false };
    return mapAudioStatus(status);
  }

  setActiveForLockScreen(
    active: boolean,
    metadata?: { title?: string; artist?: string; albumTitle?: string; artworkUrl?: string },
  ): void {
    if (this.removed) return;
    try {
      this.player.setActiveForLockScreen(active, metadata, {
        showSeekForward: true,
        showSeekBackward: true,
      });
    } catch {
      // Optional lock screen metadata on unsupported devices
    }
  }

  clearLockScreenControls(): void {
    try {
      this.player.clearLockScreenControls();
    } catch {
      // Ignore if inactive
    }
  }

  async unloadAsync(): Promise<void> {
    if (this.removed) return;
    this.removed = true;
    this.callback = null;
    this.detachListener();
    try {
      this.player.pause();
    } catch {
      // Ignore teardown race
    }
    try {
      this.player.clearLockScreenControls();
    } catch {
      // Ignore teardown race
    }
    try {
      this.player.remove();
    } catch {
      // Ignore teardown race
    }
  }
}

export class RecorderHandle {
  private recorder: AudioRecorder;
  private stopped = false;
  private statusIntervalMs = 250;
  private statusTimer: ReturnType<typeof setInterval> | null = null;
  private statusCallback: ((status: RecorderState) => void) | null = null;

  constructor(recorder: AudioRecorder) {
    this.recorder = recorder;
  }

  private clearStatusTimer() {
    if (this.statusTimer) {
      clearInterval(this.statusTimer);
      this.statusTimer = null;
    }
  }

  private restartStatusTimer() {
    this.clearStatusTimer();
    if (!this.statusCallback || this.stopped) return;
    const cb = this.statusCallback;
    this.statusTimer = setInterval(() => {
      if (this.stopped) {
        this.clearStatusTimer();
        return;
      }
      try {
        cb(this.recorder.getStatus());
      } catch {
        // Ignore transient status poll error
      }
    }, this.statusIntervalMs);
  }

  async setProgressUpdateInterval(intervalMillis: number): Promise<void> {
    this.statusIntervalMs = Math.max(50, intervalMillis || 250);
    if (this.statusCallback && !this.stopped) {
      this.restartStatusTimer();
    }
  }

  setOnRecordingStatusUpdate(callback: ((status: RecorderState) => void) | null | undefined): void {
    this.statusCallback = callback || null;
    if (this.statusCallback && !this.stopped) {
      this.restartStatusTimer();
    } else {
      this.clearStatusTimer();
    }
  }

  async startAsync(): Promise<void> {
    if (this.stopped) return;
    this.recorder.record();
  }

  async pauseAsync(): Promise<void> {
    if (this.stopped) return;
    this.recorder.pause();
  }

  async stopAndUnloadAsync(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.clearStatusTimer();
    this.statusCallback = null;
    await this.recorder.stop();
  }

  getURI(): string | null {
    return this.recorder.uri ?? null;
  }

  async getStatusAsync(): Promise<RecorderState> {
    return this.recorder.getStatus();
  }
}

export const Audio = {
  Sound: {
    async createAsync(
      source: AudioSource | string | number,
      initialStatus: AudioPlaybackInitStatus = {},
      onPlaybackStatusUpdate?: StatusCallback,
    ): Promise<{ sound: SoundHandle; status: AVPlaybackStatus }> {
      const updateInterval = initialStatus.progressUpdateIntervalMillis ?? 250;
      const player = createAudioPlayer(normalizeAudioSource(source), {
        updateInterval,
        keepAudioSessionActive: true,
      });
      const handle = new SoundHandle(player);

      if (typeof initialStatus.volume === 'number') {
        player.volume = Math.max(0, Math.min(1, initialStatus.volume));
      }
      if (typeof initialStatus.isMuted === 'boolean') {
        player.muted = initialStatus.isMuted;
      }
      if (typeof initialStatus.isLooping === 'boolean') {
        player.loop = initialStatus.isLooping;
      }
      if (typeof initialStatus.shouldCorrectPitch === 'boolean') {
        player.shouldCorrectPitch = initialStatus.shouldCorrectPitch;
      }
      if (typeof initialStatus.rate === 'number') {
        player.setPlaybackRate(
          initialStatus.rate,
          initialStatus.shouldCorrectPitch === false ? undefined : 'high',
        );
      }

      if (onPlaybackStatusUpdate) {
        handle.setOnPlaybackStatusUpdate(onPlaybackStatusUpdate);
      }

      if (typeof initialStatus.positionMillis === 'number' && initialStatus.positionMillis > 0) {
        await player.seekTo(initialStatus.positionMillis / 1000).catch(() => {});
      }

      if (initialStatus.shouldPlay) {
        player.play();
      }

      const status = await handle.getStatusAsync();
      return { sound: handle, status };
    },
  },

  Recording: {
    async createAsync(options: Partial<RecordingOptions> = RecordingPresets.HIGH_QUALITY): Promise<{ recording: RecorderHandle }> {
      const AudioRecorderCtor = (AudioModule as unknown as {
        AudioRecorder: new (opts: Partial<RecordingOptions>) => AudioRecorder;
      }).AudioRecorder;
      const recorder = new AudioRecorderCtor(options);
      await recorder.prepareToRecordAsync(options);
      recorder.record();
      return { recording: new RecorderHandle(recorder) };
    },
  },

  async setAudioModeAsync(mode: LegacyAudioMode): Promise<void> {
    const mapped: Partial<AudioMode> = {
      playsInSilentMode: mode.playsInSilentModeIOS ?? true,
      shouldPlayInBackground: mode.staysActiveInBackground ?? false,
      interruptionMode: mode.shouldDuckAndroid === false ? 'doNotMix' : 'duckOthers',
      allowsRecording: mode.allowsRecordingIOS ?? false,
      shouldRouteThroughEarpiece: mode.playThroughEarpieceAndroid ?? false,
      allowsBackgroundRecording: Boolean(mode.allowsRecordingIOS && mode.staysActiveInBackground),
    };
    await expoSetAudioModeAsync(mapped);
  },

  async requestPermissionsAsync() {
    return requestRecordingPermissionsAsync();
  },

  RecordingOptionsPresets: RecordingPresets,

  AndroidOutputFormat: {
    MPEG_4: 'mpeg4' as const,
    DEFAULT: 'default' as const,
    THREE_GPP: '3gp' as const,
    AMR_NB: 'amrnb' as const,
    AMR_WB: 'amrwb' as const,
    AAC_ADTS: 'aac_adts' as const,
    MPEG_2_TS: 'mpeg2ts' as const,
    WEBM: 'webm' as const,
  },

  AndroidAudioEncoder: {
    AAC: 'aac' as const,
    DEFAULT: 'default' as const,
    AMR_NB: 'amr_nb' as const,
    AMR_WB: 'amr_wb' as const,
    HE_AAC: 'he_aac' as const,
    AAC_ELD: 'aac_eld' as const,
  },

  IOSOutputFormat,
  AudioQuality,
};

export namespace AudioTypes {
  export type Sound = SoundHandle;
  export type Recording = RecorderHandle;
}

export type AudioSound = SoundHandle;
export type AudioRecording = RecorderHandle;
